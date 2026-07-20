import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { runLyricsExtractionForRelease } from "@/lib/lyrics-extraction"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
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
      .select("id")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError || !release) {
      return NextResponse.json(
        { success: false, error: releaseError?.message ?? "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    const result = await runLyricsExtractionForRelease(releaseId, { force: true })

    if (!result.trackAnalysis) {
      return NextResponse.json(
        { success: false, error: result.error ?? "Could not retry lyrics extraction." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      trackAnalysis: result.trackAnalysis,
      lyricsError: result.error,
    })
  } catch (error) {
    console.error("Lyrics retry failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not retry lyrics extraction." },
      { status: 500 }
    )
  }
}
