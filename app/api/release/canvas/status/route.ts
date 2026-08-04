import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalMp4 } from "@/lib/external-video"

export const runtime = "nodejs"

const KLING_API_BASE_URL = "https://api-singapore.klingai.com"
const KLING_IMAGE_TO_VIDEO_ENDPOINT = "/v1/videos/image2video"
const KLING_TEXT_TO_VIDEO_ENDPOINT = "/v1/videos/text2video"
const RELEASE_CANVAS_BUCKET = "release-canvas"

type KlingRawResponse = Record<string, unknown> | unknown[] | string | null

export async function GET(request: NextRequest) {
  const accessKey = process.env.KLING_ACCESS_KEY
  const secretKey = process.env.KLING_SECRET_KEY

  if (!accessKey || !secretKey) {
    return NextResponse.json(
      { success: false, error: "Missing KLING_ACCESS_KEY or KLING_SECRET_KEY." },
      { status: 500 }
    )
  }

  const taskId = request.nextUrl.searchParams.get("id")?.trim() ?? ""
  const releaseId = request.nextUrl.searchParams.get("releaseId")?.trim() ?? ""
  const sourceType = request.nextUrl.searchParams.get("sourceType")?.trim() ?? ""

  if (!taskId) {
    return NextResponse.json(
      { success: false, error: "Missing Kling task id." },
      { status: 400 }
    )
  }

  if (!releaseId) {
    return NextResponse.json(
      { success: false, error: "Missing releaseId." },
      { status: 400 }
    )
  }

  try {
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
      console.error("[Kling canvas status] Release validation failed:", releaseError.message)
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

    const token = await createKlingJwt(accessKey, secretKey)
    const endpoint = sourceType === "text_prompt" ? KLING_TEXT_TO_VIDEO_ENDPOINT : KLING_IMAGE_TO_VIDEO_ENDPOINT
    const response = await fetch(`${KLING_API_BASE_URL}${endpoint}/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })
    const rawResponse = await parseResponseBody(response)
    const status = extractStatus(rawResponse)
    const progress = extractProgress(rawResponse)
    const videoUrl = extractVideoUrl(rawResponse)
    console.log("[Kling canvas status] Raw response summary.", {
      taskId,
      httpStatus: response.status,
      klingStatus: status,
      progress,
      videoUrlFound: Boolean(videoUrl),
      rawResponse,
    })
    let storedCanvas: { storagePath: string; signedUrl: string | null } | null = null
    let storageError: string | null = null

    if (response.ok && videoUrl && isKlingCompletedStatus(status)) {
      try {
        storedCanvas = await ensureCanvasTempStored({
          userId: user.id,
          releaseId,
          taskId,
          videoUrl,
        })
      } catch (error) {
        storageError = error instanceof Error ? error.message : "Could not store Canvas video."
        console.error("[Kling canvas status] Canvas temp storage failed.", {
          taskId,
          videoUrl,
          error: storageError,
          rawResponse,
        })
      }
    }

    if (!response.ok) {
      console.error("[Kling canvas status] Kling status request failed.", {
        taskId,
        status: response.status,
        rawResponse,
      })
    }

    if (response.ok && isKlingCompletedStatus(status) && !videoUrl) {
      console.error("[Kling canvas status] Kling completed but no video URL was found.", {
        taskId,
        rawResponse,
      })
    }

    return NextResponse.json(
      {
        success: response.ok,
        taskId,
        status,
        progress,
        videoUrl,
        storagePath: storedCanvas?.storagePath ?? null,
        signedUrl: storedCanvas?.signedUrl ?? null,
        storageError,
        rawResponse,
      },
      { status: response.ok ? 200 : response.status }
    )
  } catch (error) {
    console.error("[Kling canvas status] Unexpected error.", error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Could not load Kling task status.",
      },
      { status: 500 }
    )
  }
}

async function ensureCanvasTempStored({
  userId,
  releaseId,
  taskId,
  videoUrl,
}: {
  userId: string
  releaseId: string
  taskId: string
  videoUrl: string
}): Promise<{ storagePath: string; signedUrl: string | null }> {
  const storagePath = `${userId}/${releaseId}/canvas/temp/${taskId}.mp4`
  const exists = await canvasTempObjectExists({
    userId,
    releaseId,
    taskId,
  })

  if (exists) {
    return {
      storagePath,
      signedUrl: await createCanvasSignedUrl(storagePath),
    }
  }

  const videoBytes = await downloadExternalMp4(videoUrl)
  const { error: uploadError } = await supabaseAdmin.storage
    .from(RELEASE_CANVAS_BUCKET)
    .upload(storagePath, videoBytes, {
      contentType: "video/mp4",
      upsert: false,
    })

  if (uploadError && !uploadError.message.toLowerCase().includes("already exists")) {
    throw new Error(`Could not upload Canvas video: ${uploadError.message}`)
  }

  return {
    storagePath,
    signedUrl: await createCanvasSignedUrl(storagePath),
  }
}

async function canvasTempObjectExists({
  userId,
  releaseId,
  taskId,
}: {
  userId: string
  releaseId: string
  taskId: string
}): Promise<boolean> {
  const folder = `${userId}/${releaseId}/canvas/temp`
  const { data, error } = await supabaseAdmin.storage
    .from(RELEASE_CANVAS_BUCKET)
    .list(folder, {
      search: `${taskId}.mp4`,
      limit: 1,
    })

  if (error) {
    return false
  }

  return (data ?? []).some((item) => item.name === `${taskId}.mp4`)
}

async function createCanvasSignedUrl(storagePath: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from(RELEASE_CANVAS_BUCKET)
    .createSignedUrl(storagePath, 60 * 60)

  if (error) {
    return null
  }

  return data.signedUrl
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

function extractStatus(rawResponse: KlingRawResponse): string | null {
  const data = getDataRecord(rawResponse)
  const explicitStatus = readString(data, ["task_status", "status", "state"]) ??
    readString(rawResponse, ["task_status", "status", "state"])

  if (explicitStatus) return explicitStatus

  const message = readString(data, ["message", "msg"]) ??
    readString(rawResponse, ["message", "msg"])

  return isKlingCompletedStatus(message) || isKlingFailureStatus(message)
    ? message
    : null
}

function extractProgress(rawResponse: KlingRawResponse): number | null {
  const data = getDataRecord(rawResponse)
  const value = readNumber(data, ["progress", "task_progress"]) ??
    readNumber(rawResponse, ["progress", "task_progress"])

  return value
}

function extractVideoUrl(rawResponse: KlingRawResponse): string | null {
  const data = getDataRecord(rawResponse)
  const directUrl = readString(data, ["video_url", "url", "result_url"]) ??
    readString(rawResponse, ["video_url", "url", "result_url"])

  if (directUrl) return directUrl

  const taskResult = getRecord(data?.task_result)
  const taskResultDirectUrl = readString(taskResult, ["video_url", "url", "result_url"])

  if (taskResultDirectUrl) return taskResultDirectUrl

  const videos = taskResult?.videos ?? data?.videos ?? data?.works ?? data?.result

  if (Array.isArray(videos)) {
    for (const item of videos) {
      const url = readString(item, ["url", "video_url", "resource_url", "result_url"])
      if (url) return url
    }
  }

  if (videos && typeof videos === "object" && !Array.isArray(videos)) {
    return readString(videos, ["url", "video_url", "resource_url", "result_url"])
  }

  return null
}

function getRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function isKlingCompletedStatus(value: string | null): boolean {
  if (!value) return false

  return ["completed", "complete", "succeeded", "succeed", "success", "finished", "finish"].includes(value.toLowerCase())
}

function isKlingFailureStatus(value: string | null): boolean {
  if (!value) return false

  return ["failed", "fail", "failure", "error", "rejected"].includes(value.toLowerCase())
}

function getDataRecord(rawResponse: KlingRawResponse): Record<string, unknown> | null {
  if (!rawResponse || typeof rawResponse !== "object" || Array.isArray(rawResponse)) {
    return null
  }

  const data = rawResponse.data

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return null
  }

  return data as Record<string, unknown>
}

function readString(value: unknown, keys: string[]): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>

  for (const key of keys) {
    if (typeof record[key] === "string" && record[key]) {
      return record[key]
    }
  }

  return null
}

function readNumber(value: unknown, keys: string[]): number | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>

  for (const key of keys) {
    const item = record[key]

    if (typeof item === "number") return item
    if (typeof item === "string") {
      const parsed = Number(item)
      if (Number.isFinite(parsed)) return parsed
    }
  }

  return null
}
