import crypto from "node:crypto"
import { after } from "next/server"
import { markCyaniteAnalysisFailed, refreshAndPersistCyaniteAnalysis } from "@/lib/cyanite-analysis"

export const runtime = "nodejs"
export const maxDuration = 60

const isDevelopment = process.env.NODE_ENV === "development"

export async function POST(request: Request) {
  const rawBody = await request.text()
  const body = parseJson(rawBody)
  const signature = request.headers.get("signature")
  const webhookSecret = process.env.CYANITE_WEBHOOK_SECRET

  if (!webhookSecret) {
    console.warn("Cyanite webhook received but CYANITE_WEBHOOK_SECRET is missing.")

    if (!isDevelopment) {
      return Response.json(
        { ok: false, error: "Webhook secret is not configured." },
        { status: 500 }
      )
    }
  }

  if (webhookSecret) {
    const validSignature = signature ? verifyCyaniteSignature(webhookSecret, signature, rawBody) : false

    if (!validSignature) {
      console.warn("Cyanite webhook rejected: invalid or missing signature.")

      if (!isDevelopment) {
        return Response.json(
          { ok: false, error: "Invalid webhook signature." },
          { status: 401 }
        )
      }
    }
  }

  if (!signature && isDevelopment) {
    console.warn("Cyanite webhook accepted without signature in development mode.")
  }

  const event = parseCyaniteEvent(body)
  console.log("Cyanite webhook received:", summarizeCyaniteEvent(body))

  if (event) {
    after(async () => {
      try {
        if (event.status === "failed") {
          await markCyaniteAnalysisFailed(event.libraryTrackId, "Cyanite reported that analysis failed.")
          return
        }

        await refreshAndPersistCyaniteAnalysis(event.libraryTrackId)
      } catch (error) {
        console.error("Cyanite webhook processing failed", {
          libraryTrackId: event.libraryTrackId,
          error: error instanceof Error ? error.message : "Unknown error",
        })
      }
    })
  }

  return Response.json({ ok: true })
}

function parseCyaniteEvent(body: unknown): { libraryTrackId: string; status: "finished" | "failed" } | null {
  if (!body || typeof body !== "object") return null
  const payload = body as {
    version?: unknown
    resource?: { type?: unknown; id?: unknown }
    event?: { type?: unknown; status?: unknown }
  }
  const supportedEvent = payload.event?.type === "AudioAnalysisV6" || payload.event?.type === "AudioAnalysisV7"
  const eventStatus = payload.event?.status
  const supportedStatus = eventStatus === "finished" || eventStatus === "failed"
  if (String(payload.version) !== "2" || payload.resource?.type !== "LibraryTrack" ||
      typeof payload.resource.id !== "string" || !supportedEvent || !supportedStatus) {
    return null
  }
  return { libraryTrackId: payload.resource.id, status: eventStatus as "finished" | "failed" }
}

function parseJson(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody)
  } catch {
    return null
  }
}

function verifyCyaniteSignature(secret: string, signature: string, rawBody: string): boolean {
  const expectedSignature = crypto
    .createHmac("sha512", secret)
    .update(rawBody)
    .digest("hex")

  return timingSafeEqual(signature, expectedSignature)
}

function timingSafeEqual(value: string, expectedValue: string): boolean {
  if (!/^[a-f0-9]+$/i.test(value)) {
    return false
  }

  const valueBuffer = Buffer.from(value, "hex")
  const expectedBuffer = Buffer.from(expectedValue, "hex")

  if (valueBuffer.length !== expectedBuffer.length) {
    return false
  }

  return crypto.timingSafeEqual(valueBuffer, expectedBuffer)
}

function summarizeCyaniteEvent(body: unknown) {
  if (!body || typeof body !== "object") {
    return {
      parseableJson: false,
    }
  }

  const eventBody = body as {
    version?: unknown
    type?: unknown
    resource?: { type?: unknown; id?: unknown }
    event?: { type?: unknown; status?: unknown }
  }

  return {
    parseableJson: true,
    version: toSafeString(eventBody.version),
    legacyType: toSafeString(eventBody.type),
    resourceType: toSafeString(eventBody.resource?.type),
    resourceId: toSafeString(eventBody.resource?.id),
    eventType: toSafeString(eventBody.event?.type),
    eventStatus: toSafeString(eventBody.event?.status),
  }
}

function toSafeString(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }

  return null
}
