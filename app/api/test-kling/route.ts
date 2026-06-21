import { NextResponse } from "next/server"

export const runtime = "nodejs"

const KLING_API_BASE_URL = "https://api-singapore.klingai.com"
const KLING_TEXT_TO_VIDEO_ENDPOINT = "/v1/videos/text2video"
const TEST_PROMPT = "A cinematic night sky filled with slowly drifting stars"

type KlingRawResponse = Record<string, unknown> | unknown[] | string | null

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
  const header = {
    alg: "HS256",
    typ: "JWT",
  }
  const payload = {
    iss: accessKey,
    exp: nowInSeconds + 1800,
    nbf: nowInSeconds - 5,
  }

  const encodedHeader = base64UrlEncode(JSON.stringify(header))
  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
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

async function parseResponseBody(response: Response): Promise<KlingRawResponse> {
  const text = await response.text()

  if (!text) {
    return null
  }

  try {
    return JSON.parse(text) as KlingRawResponse
  } catch {
    return text
  }
}

export async function POST() {
  const accessKey = process.env.KLING_ACCESS_KEY
  const secretKey = process.env.KLING_SECRET_KEY

  if (!accessKey || !secretKey) {
    console.error("[Kling test] Missing Kling credentials.", {
      hasAccessKey: Boolean(accessKey),
      hasSecretKey: Boolean(secretKey),
    })

    return NextResponse.json(
      {
        success: false,
        error: "Missing KLING_ACCESS_KEY or KLING_SECRET_KEY.",
      },
      { status: 500 }
    )
  }

  try {
    console.log("[Kling test] Creating authentication token.")
    const token = await createKlingJwt(accessKey, secretKey)
    console.log("[Kling test] Authentication token created.")

    const requestBody = {
      model_name: "kling-v1",
      prompt: TEST_PROMPT,
      mode: "std",
      duration: "5",
      aspect_ratio: "16:9",
      cfg_scale: 0.5,
    }

    console.log("[Kling test] Submitting text-to-video request.", {
      endpoint: KLING_TEXT_TO_VIDEO_ENDPOINT,
      prompt: TEST_PROMPT,
    })

    const response = await fetch(`${KLING_API_BASE_URL}${KLING_TEXT_TO_VIDEO_ENDPOINT}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    })

    const rawResponse = await parseResponseBody(response)
    const taskId = extractKlingTaskId(rawResponse)

    if (response.ok) {
      console.log("[Kling test] Request accepted by Kling.", {
        status: response.status,
        taskId,
      })
    } else {
      console.error("[Kling test] Kling request failed.", {
        status: response.status,
        taskId,
        rawResponse,
      })
    }

    return NextResponse.json(
      {
        success: response.ok,
        taskId,
        status: response.status,
        rawResponse,
      },
      { status: response.ok ? 200 : response.status }
    )
  } catch (error) {
    console.error("[Kling test] Unexpected error while submitting request.", error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unexpected Kling test error.",
      },
      { status: 500 }
    )
  }
}
