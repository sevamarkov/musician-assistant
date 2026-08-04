import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { enrichCyanitePlaylistMatches } from "@/lib/cyanite-playlist-matching"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"
export const maxDuration = 30

export async function GET(request: NextRequest) {
  const libraryTrackId = request.nextUrl.searchParams.get("id")?.trim() || ""
  if (!libraryTrackId) {
    return NextResponse.json({ success: false, error: "Missing library track id." }, { status: 400 })
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => request.cookies.getAll(), setAll: () => undefined } }
  )
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 })
  }

  const { data: analysis } = await supabaseAdmin
    .from("track_analysis")
    .select("release_id")
    .eq("cyanite_library_track_id", libraryTrackId)
    .maybeSingle()
  if (!analysis?.release_id) {
    return NextResponse.json({ success: false, error: "Track analysis was not found." }, { status: 404 })
  }

  const { data: release } = await supabaseAdmin
    .from("releases")
    .select("id")
    .eq("id", analysis.release_id)
    .eq("user_id", user.id)
    .maybeSingle()
  if (!release) {
    return NextResponse.json({ success: false, error: "Release not found." }, { status: 404 })
  }

  try {
    const result = await enrichCyanitePlaylistMatches({
      releaseId: release.id,
      libraryTrackId,
      explicitRetry: request.nextUrl.searchParams.get("retry") === "true",
    })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Playlist matching failed." },
      { status: 500 }
    )
  }
}
