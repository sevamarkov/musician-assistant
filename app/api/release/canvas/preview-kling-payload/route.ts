import { NextRequest, NextResponse } from "next/server"
import {
  buildKlingCanvasPayload,
  KlingCanvasSourceType,
} from "@/lib/kling/canvasPayload"

export const runtime = "nodejs"

// Browser console test:
// fetch("/api/release/canvas/preview-kling-payload", {
//   method: "POST",
//   headers: { "Content-Type": "application/json" },
//   body: JSON.stringify({
//     releaseId: "release-id",
//     imageUrl: "https://example.com/image.webp",
//     sourceType: "album_art",
//     motionDirection: "Add a slow push-in with soft light movement while preserving the original composition."
//   })
// }).then((res) => res.json()).then(console.log)

const VALID_SOURCE_TYPES = ["album_art", "artist_photo", "release_banner"] as const

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
    const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl.trim() : ""
    const motionDirection = typeof body?.motionDirection === "string" ? body.motionDirection.trim() : ""
    const sourceType = isKlingCanvasSourceType(body?.sourceType) ? body.sourceType : null

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
        { status: 400 }
      )
    }

    if (!imageUrl) {
      return NextResponse.json(
        { success: false, error: "Missing imageUrl." },
        { status: 400 }
      )
    }

    if (!sourceType) {
      return NextResponse.json(
        { success: false, error: "Missing or invalid sourceType." },
        { status: 400 }
      )
    }

    if (!motionDirection) {
      return NextResponse.json(
        { success: false, error: "Missing motionDirection." },
        { status: 400 }
      )
    }

    const payload = buildKlingCanvasPayload({
      imageUrl,
      motionDirection,
      sourceType,
    })
    const debugContext = {
      releaseId,
      sourceType,
      hasImageUrl: Boolean(imageUrl),
    }

    console.log("[Kling canvas preview] Built dry-run payload.", debugContext)

    return NextResponse.json({
      success: true,
      payload,
      debugContext,
    })
  } catch (error) {
    console.error("[Kling canvas preview] Failed to build payload.", error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Could not preview Kling payload.",
      },
      { status: 500 }
    )
  }
}

function isKlingCanvasSourceType(value: unknown): value is KlingCanvasSourceType {
  return typeof value === "string" && VALID_SOURCE_TYPES.includes(value as KlingCanvasSourceType)
}
