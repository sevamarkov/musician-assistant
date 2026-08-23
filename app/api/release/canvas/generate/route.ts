import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import {
  buildKlingCanvasPayload,
  buildKlingCanvasTextPayload,
  KlingCanvasSourceType,
} from "@/lib/kling/canvasPayload"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalImage } from "@/lib/external-image"
import { calculateCanvasCropRegion, CANVAS_TARGET_HEIGHT, CANVAS_TARGET_WIDTH, clampCanvasCrop } from "@/lib/canvas-crop"

export const runtime = "nodejs"

const KLING_API_BASE_URL = "https://api-singapore.klingai.com"
const KLING_IMAGE_TO_VIDEO_ENDPOINT = "/v1/videos/image2video"
const KLING_TEXT_TO_VIDEO_ENDPOINT = "/v1/videos/text2video"
const RELEASE_ARTWORK_BUCKET = "release-artwork"
const RELEASE_CANVAS_BUCKET = "release-canvas"
const VALID_SOURCE_TYPES = ["album_art", "artist_photo", "release_banner", "text_prompt"] as const
const CANVAS_SOURCE_WIDTH = CANVAS_TARGET_WIDTH
const CANVAS_SOURCE_HEIGHT = CANVAS_TARGET_HEIGHT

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
  zoom: number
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

    if (sourceType !== "text_prompt" && selectedAsset.type !== sourceType) {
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

    let preparedSource: Awaited<ReturnType<typeof prepareCanvasSourceImage>> | null = null
    let payload

    if (sourceType === "text_prompt") {
      payload = buildKlingCanvasTextPayload(motionDirection)
    } else {
      preparedSource = await resolveAndPrepareImageSource({ selectedAsset, userId: user.id, releaseId, canvasCropPlan })
      payload = buildKlingCanvasPayload({
        imageUrl: preparedSource.signedUrl,
        motionDirection,
        sourceType,
      })
    }
    const token = await createKlingJwt(accessKey, secretKey)
    const endpointUrl = `${KLING_API_BASE_URL}${sourceType === "text_prompt" ? KLING_TEXT_TO_VIDEO_ENDPOINT : KLING_IMAGE_TO_VIDEO_ENDPOINT}`
    const payloadKeys = Object.keys(payload)

    console.log("[Kling canvas generate] Submitting video generation job.", {
      endpointUrl,
      releaseId,
      sourceType,
      modelName: payload.model_name,
      payloadKeys,
      payload,
      sourcePreparedPath: preparedSource?.storagePath ?? null,
      originalImageDimensions: preparedSource?.originalImageDimensions ?? null,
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
      if (preparedSource?.storagePath) {
        const { error: cleanupError } = await supabaseAdmin.storage
          .from(RELEASE_CANVAS_BUCKET)
          .remove([preparedSource.storagePath])
        if (cleanupError) console.error("[Kling canvas generate] Could not remove rejected prepared source.", cleanupError.message)
      }
      const providerError = getKlingSubmissionError(rawResponse)
      console.error("[Kling canvas generate] Kling rejected video generation job.", {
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
          error: providerError.userMessage,
          providerErrorCode: providerError.code,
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
      sourcePreparedPath: preparedSource?.storagePath ?? null,
      sourcePreparedSignedUrl: preparedSource?.signedUrl ?? null,
      originalImageDimensions: preparedSource?.originalImageDimensions ?? null,
      preparedSourceDimensions: preparedSource?.preparedSourceDimensions ?? null,
      cropPlanUsed: preparedSource?.cropPlanUsed ?? null,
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

function getKlingSubmissionError(rawResponse: KlingRawResponse): {
  code: number | string | null
  userMessage: string
} {
  if (!rawResponse || typeof rawResponse !== "object" || Array.isArray(rawResponse)) {
    return {
      code: null,
      userMessage: "Kling did not accept the Canvas generation job.",
    }
  }

  const code = typeof rawResponse.code === "number" || typeof rawResponse.code === "string"
    ? rawResponse.code
    : null
  const message = typeof rawResponse.message === "string" ? rawResponse.message.trim() : ""

  if (String(code) === "1102" || /account balance not enough/i.test(message)) {
    return {
      code,
      userMessage: "Kling does not have enough account credits for this Canvas generation. Add credits to the connected Kling account, then try again.",
    }
  }

  return {
    code,
    userMessage: message
      ? `Kling did not accept the Canvas generation job: ${message}`
      : "Kling did not accept the Canvas generation job.",
  }
}

function isKlingCanvasSourceType(value: unknown): value is KlingCanvasSourceType | "text_prompt" {
  return typeof value === "string" && VALID_SOURCE_TYPES.includes(value as typeof VALID_SOURCE_TYPES[number])
}

function isKlingCanvasImageSourceType(value: unknown): value is KlingCanvasSourceType {
  return value === "album_art" || value === "artist_photo" || value === "release_banner"
}

async function resolveAndPrepareImageSource({
  selectedAsset,
  userId,
  releaseId,
  canvasCropPlan,
}: {
  selectedAsset: SelectedAsset
  userId: string
  releaseId: string
  canvasCropPlan: CanvasCropPlan | null
}) {
  const resolvedSource = await resolveImageSource(selectedAsset, userId, releaseId)
  if (!resolvedSource) throw new Error("Could not resolve selected image URL.")

  return prepareCanvasSourceImage({
    sourceUrl: resolvedSource.url,
    userId,
    releaseId,
    cropPlan: canvasCropPlan,
  })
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
    type: isKlingCanvasImageSourceType(record.type) ? record.type : "none",
    id: typeof record.id === "string" ? record.id : null,
    url: typeof record.url === "string" ? record.url : null,
    storagePath: typeof record.storagePath === "string" ? record.storagePath : null,
  }
}

function parseCanvasCropPlan(value: unknown): CanvasCropPlan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const crop = clampCanvasCrop({ focusX: record.focusX, focusY: record.focusY, zoom: record.zoom })
  const reason = typeof record.reason === "string" ? record.reason.trim() : ""
  const preserve = Array.isArray(record.preserve)
    ? record.preserve.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : []

  return {
    ...crop,
    reason,
    preserve,
  }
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
  const { default: sharp } = await import("sharp")
  const downloadedImage = await downloadExternalImage(sourceUrl)
  const image = sharp(downloadedImage.bytes, { failOn: "none" }).rotate()
  const metadata = await image.metadata()
  const originalWidth = metadata.width
  const originalHeight = metadata.height

  if (!originalWidth || !originalHeight) {
    throw new Error("Could not read Canvas source image dimensions.")
  }

  const cropPlanUsed = cropPlan ?? {
    focusX: 0.5,
    focusY: 0.5,
    zoom: 1,
    reason: "No saved crop plan was available, so the source image was centered.",
    preserve: [],
  }
  const extractRegion = calculateCanvasCropRegion({
    width: originalWidth,
    height: originalHeight,
    crop: cropPlanUsed,
  })
  const preparedBuffer = await sharp(downloadedImage.bytes, { failOn: "none" })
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
    await supabaseAdmin.storage.from(RELEASE_CANVAS_BUCKET).remove([storagePath])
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
