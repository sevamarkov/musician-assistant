import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { enrichCyanitePlaylistMatches } from "@/lib/cyanite-playlist-matching"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"
export const maxDuration = 30

export async function POST(request: NextRequest) {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => request.cookies.getAll(), setAll: () => undefined } }
  )
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
  const explicitRetry = body?.retry === true
  if (!releaseId) {
    return NextResponse.json({ success: false, error: "Missing releaseId." }, { status: 400 })
  }

  const [{ data: release }, { data: task }, { data: analysis }] = await Promise.all([
    supabaseAdmin
      .from("releases")
      .select("id")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabaseAdmin
      .from("release_tasks")
      .select("status")
      .eq("release_id", releaseId)
      .eq("user_id", user.id)
      .eq("task_code", "retrieve_track_data")
      .maybeSingle(),
    supabaseAdmin
      .from("track_analysis")
      .select("cyanite_library_track_id")
      .eq("release_id", releaseId)
      .maybeSingle(),
  ])

  if (!release || task?.status !== "completed" || !analysis?.cyanite_library_track_id) {
    return NextResponse.json(
      { success: false, error: "Completed Track Data is required before finding playlist matches." },
      { status: 409 }
    )
  }

  try {
    const result = await enrichCyanitePlaylistMatches({
      releaseId,
      libraryTrackId: analysis.cyanite_library_track_id,
      explicitRetry,
    })

    return NextResponse.json({
      success: true,
      status: result.status,
      playlistMatches: result.playlistMatches,
      attemptCount: result.attemptCount,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Playlist matching could not be completed.",
      },
      { status: 500 }
    )
  }
}
