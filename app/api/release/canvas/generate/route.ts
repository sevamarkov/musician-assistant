import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import sharp from "sharp"
import {
  buildKlingCanvasPayload,
  KlingCanvasSourceType,
} from "@/lib/kling/canvasPayload"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const KLING_API_BASE_URL = "https://api-singapore.klingai.com"
const KLING_IMAGE_TO_VIDEO_ENDPOINT = "/v1/videos/image2video"
const RELEASE_ARTWORK_BUCKET = "release-artwork"
const RELEASE_CANVAS_BUCKET = "release-canvas"
const VALID_SOURCE_TYPES = ["album_art", "artist_photo", "release_banner"] as const
const CANVAS_SOURCE_WIDTH = 1080
const CANVAS_SOURCE_HEIGHT = 1920

type SelectedAsset = {
  type: KlingCanvasSourceType | "none"
  id: string | null
  url: string | null
  storagePath: string | null
}

type KlingRawResponse = Record<string, unknown> | unknown[] | string | null

type CanvasCropPlan = {
  focusX: number
  focusY: number
  reason: string
  preserve: string[]
}

type ImageDimensions = {
  width: number
  height: number
}

export async function POST(request: NextRequest) {
  try {
    const accessKey = process.env.KLING_ACCESS_KEY
    const secretKey = process.env.KLING_SECRET_KEY

    if (!accessKey || !secretKey) {
      return NextResponse.json(
        { success: false, error: "Missing KLING_ACCESS_KEY or KLING_SECRET_KEY." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
    const sourceType = isKlingCanvasSourceType(body?.sourceType) ? body.sourceType : null
    const selectedAsset = parseSelectedAsset(body?.selectedAsset)
    const motionDirection = typeof body?.motionDirection === "string" ? body.motionDirection.trim() : ""
    const canvasCropPlan = parseCanvasCropPlan(body?.canvasCropPlan)

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
        { status: 400 }
      )
    }

    if (!sourceType) {
      return NextResponse.json(
        { success: false, error: "Missing or invalid sourceType." },
        { status: 400 }
      )
    }

    if (selectedAsset.type !== sourceType) {
      return NextResponse.json(
        { success: false, error: "Selected asset does not match sourceType." },
        { status: 400 }
      )
    }

    if (!motionDirection) {
      return NextResponse.json(
        { success: false, error: "Missing motionDirection." },
        { status: 400 }
      )
    }

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll() {
            return
          },
        },
      }
    )

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: authError?.message ?? "Unauthorized." },
        { status: 401 }
      )
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("[Kling canvas generate] Release validation failed:", releaseError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate release ownership." },
        { status: 500 }
      )
    }

    if (!release) {
      return NextResponse.json(
        { success: false, error: "Release not found." },
        { status: 404 }
      )
    }

    const resolvedSource = await resolveImageSource(selectedAsset, user.id, releaseId)

    if (!resolvedSource) {
      return NextResponse.json(
        { success: false, error: "Could not resolve selected image URL." },
        { status: 400 }
      )
    }

    const preparedSource = await prepareCanvasSourceImage({
      sourceUrl: resolvedSource.url,
      userId: user.id,
      releaseId,
      cropPlan: canvasCropPlan,
    })

    const payload = buildKlingCanvasPayload({
      imageUrl: preparedSource.signedUrl,
      motionDirection,
      sourceType,
    })
    const token = await createKlingJwt(accessKey, secretKey)
    const endpointUrl = `${KLING_API_BASE_URL}${KLING_IMAGE_TO_VIDEO_ENDPOINT}`
    const payloadKeys = Object.keys(payload)

    console.log("[Kling canvas generate] Submitting image-to-video job.", {
      endpointUrl,
      releaseId,
      sourceType,
      modelName: payload.model_name,
      payloadKeys,
      payload,
      sourcePreparedPath: preparedSource.storagePath,
      originalImageDimensions: preparedSource.originalImageDimensions,
    })

    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })
    const rawResponse = await parseResponseBody(response)
    const taskId = extractKlingTaskId(rawResponse)
    const klingRequestDebug = {
      endpointUrl,
      modelName: payload.model_name,
      payloadKeys,
      payload,
      httpStatus: response.status,
      responseBody: rawResponse,
    }

    if (!response.ok || !taskId) {
      console.error("[Kling canvas generate] Kling rejected image-to-video job.", {
        endpointUrl,
        status: response.status,
        taskId,
        payloadKeys,
        payload,
        rawResponse,
        klingRequestDebug,
      })

      return NextResponse.json(
        {
          success: false,
          error: "Kling did not accept the Canvas generation job.",
          taskId,
          klingRequestDebug,
          rawResponse,
        },
        { status: response.ok ? 502 : response.status }
      )
    }

    console.log("[Kling canvas generate] Kling job accepted.", {
      taskId,
      status: response.status,
      klingRequestDebug,
    })

    return NextResponse.json({
      success: true,
      taskId,
      sourcePreparedPath: preparedSource.storagePath,
      sourcePreparedSignedUrl: preparedSource.signedUrl,
      originalImageDimensions: preparedSource.originalImageDimensions,
      preparedSourceDimensions: preparedSource.preparedSourceDimensions,
      cropPlanUsed: preparedSource.cropPlanUsed,
      klingRequestDebug,
      rawResponse,
    })
  } catch (error) {
    console.error("[Kling canvas generate] Unexpected error.", error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Could not generate Canvas.",
      },
      { status: 500 }
    )
  }
}

function isKlingCanvasSourceType(value: unknown): value is KlingCanvasSourceType {
  return typeof value === "string" && VALID_SOURCE_TYPES.includes(value as KlingCanvasSourceType)
}

function parseSelectedAsset(value: unknown): SelectedAsset {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      type: "none",
      id: null,
      url: null,
      storagePath: null,
    }
  }

  const record = value as Record<string, unknown>

  return {
    type: isKlingCanvasSourceType(record.type) ? record.type : "none",
    id: typeof record.id === "string" ? record.id : null,
    url: typeof record.url === "string" ? record.url : null,
    storagePath: typeof record.storagePath === "string" ? record.storagePath : null,
  }
}

function parseCanvasCropPlan(value: unknown): CanvasCropPlan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const focusX = clampUnitNumber(record.focusX)
  const focusY = clampUnitNumber(record.focusY)
  const reason = typeof record.reason === "string" ? record.reason.trim() : ""
  const preserve = Array.isArray(record.preserve)
    ? record.preserve.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : []

  if (focusX === null || focusY === null) return null

  return {
    focusX,
    focusY,
    reason,
    preserve,
  }
}

function clampUnitNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value)
      : Number.NaN

  if (!Number.isFinite(parsed)) return null
  return Math.min(1, Math.max(0, parsed))
}

async function resolveImageSource(asset: SelectedAsset, userId: string, releaseId: string): Promise<{ url: string } | null> {
  if (asset.storagePath) {
    const expectedPrefix = `${userId}/${releaseId}/`

    if (!asset.storagePath.startsWith(expectedPrefix)) {
      console.error("[Kling canvas generate] Rejected storage path outside release folder.", {
        releaseId,
        assetType: asset.type,
      })
      return null
    }

    const { data, error } = await supabaseAdmin.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(asset.storagePath, 10 * 60)

    if (error) {
      console.error("[Kling canvas generate] Signed URL creation failed:", error.message)
      return null
    }

    return { url: data.signedUrl }
  }

  if (asset.url && /^https?:\/\//i.test(asset.url)) {
    return { url: asset.url }
  }

  return null
}

async function prepareCanvasSourceImage({
  sourceUrl,
  userId,
  releaseId,
  cropPlan,
}: {
  sourceUrl: string
  userId: string
  releaseId: string
  cropPlan: CanvasCropPlan | null
}): Promise<{
  storagePath: string
  signedUrl: string
  originalImageDimensions: ImageDimensions
  preparedSourceDimensions: ImageDimensions
  cropPlanUsed: CanvasCropPlan
}> {
  const sourceResponse = await fetch(sourceUrl)

  if (!sourceResponse.ok) {
    throw new Error(`Could not download Canvas source image: ${sourceResponse.status}`)
  }

  const sourceBuffer = Buffer.from(await sourceResponse.arrayBuffer())
  const image = sharp(sourceBuffer, { failOn: "none" }).rotate()
  const metadata = await image.metadata()
  const originalWidth = metadata.width
  const originalHeight = metadata.height

  if (!originalWidth || !originalHeight) {
    throw new Error("Could not read Canvas source image dimensions.")
  }

  const cropPlanUsed = cropPlan ?? {
    focusX: 0.5,
    focusY: 0.5,
    reason: "No saved crop plan was available, so the source image was centered.",
    preserve: [],
  }
  const extractRegion = calculateCropRegion({
    width: originalWidth,
    height: originalHeight,
    focusX: cropPlanUsed.focusX,
    focusY: cropPlanUsed.focusY,
  })
  const preparedBuffer = await sharp(sourceBuffer, { failOn: "none" })
    .rotate()
    .extract(extractRegion)
    .resize(CANVAS_SOURCE_WIDTH, CANVAS_SOURCE_HEIGHT, {
      fit: "fill",
    })
    .webp({ quality: 92 })
    .toBuffer()
  const storagePath = `${userId}/${releaseId}/canvas/source/${crypto.randomUUID()}.webp`
  const { error: uploadError } = await supabaseAdmin.storage
    .from(RELEASE_CANVAS_BUCKET)
    .upload(storagePath, preparedBuffer, {
      contentType: "image/webp",
      upsert: false,
    })

  if (uploadError) {
    throw new Error(`Could not upload prepared Canvas source: ${uploadError.message}`)
  }

  const { data: signedUrlData, error: signedUrlError } = await supabaseAdmin.storage
    .from(RELEASE_CANVAS_BUCKET)
    .createSignedUrl(storagePath, 10 * 60)

  if (signedUrlError || !signedUrlData?.signedUrl) {
    throw new Error(`Could not sign prepared Canvas source: ${signedUrlError?.message ?? "No signed URL returned."}`)
  }

  return {
    storagePath,
    signedUrl: signedUrlData.signedUrl,
    originalImageDimensions: {
      width: originalWidth,
      height: originalHeight,
    },
    preparedSourceDimensions: {
      width: CANVAS_SOURCE_WIDTH,
      height: CANVAS_SOURCE_HEIGHT,
    },
    cropPlanUsed,
  }
}

function calculateCropRegion({
  width,
  height,
  focusX,
  focusY,
}: {
  width: number
  height: number
  focusX: number
  focusY: number
}): { left: number; top: number; width: number; height: number } {
  const targetAspect = CANVAS_SOURCE_WIDTH / CANVAS_SOURCE_HEIGHT
  const sourceAspect = width / height

  if (sourceAspect > targetAspect) {
    const cropHeight = height
    const cropWidth = Math.max(1, Math.round(cropHeight * targetAspect))
    const left = Math.round((width - cropWidth) * Math.min(1, Math.max(0, focusX)))

    return {
      left: Math.min(width - cropWidth, Math.max(0, left)),
      top: 0,
      width: cropWidth,
      height: cropHeight,
    }
  }

  const cropWidth = width
  const cropHeight = Math.max(1, Math.round(cropWidth / targetAspect))
  const top = Math.round((height - cropHeight) * Math.min(1, Math.max(0, focusY)))

  return {
    left: 0,
    top: Math.min(height - cropHeight, Math.max(0, top)),
    width: cropWidth,
    height: cropHeight,
  }
}

function base64UrlEncode(value: string | ArrayBuffer): string {
  const bytes = typeof value === "string"
    ? new TextEncoder().encode(value)
    : new Uint8Array(value)

  return Buffer.from(bytes)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
}

async function createKlingJwt(accessKey: string, secretKey: string): Promise<string> {
  const nowInSeconds = Math.floor(Date.now() / 1000)
  const encodedHeader = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const encodedPayload = base64UrlEncode(JSON.stringify({
    iss: accessKey,
    exp: nowInSeconds + 1800,
    nbf: nowInSeconds - 5,
  }))
  const signingInput = `${encodedHeader}.${encodedPayload}`
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  )
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  )

  return `${signingInput}.${base64UrlEncode(signature)}`
}

async function parseResponseBody(response: Response): Promise<KlingRawResponse> {
  const text = await response.text()

  if (!text) return null

  try {
    return JSON.parse(text) as KlingRawResponse
  } catch {
    return text
  }
}

function extractKlingTaskId(rawResponse: KlingRawResponse): string | null {
  if (!rawResponse || typeof rawResponse !== "object" || Array.isArray(rawResponse)) {
    return null
  }

  const data = rawResponse.data

  if (data && typeof data === "object" && !Array.isArray(data) && "task_id" in data && typeof data.task_id === "string") {
    return data.task_id
  }

  if ("task_id" in rawResponse && typeof rawResponse.task_id === "string") {
    return rawResponse.task_id
  }

  return null
}
