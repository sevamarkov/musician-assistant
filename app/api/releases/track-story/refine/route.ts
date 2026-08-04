import { createServerClient } from "@supabase/ssr"
import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import {
  buildTrackStoryUserContext,
  normalizeSelectedChips,
  TRACK_STORY_SYSTEM_PROMPT,
} from "@/lib/track-story-prompt"

export const runtime = "nodejs"

const TRACK_STORY_TASK_CODE = "generate_track_story"

type TrackStoryTaskRow = {
  id: string
  release_id: string
  user_id: string
  task_code: string | null
}

type ReleaseRow = {
  id: string
  artist_id: string | null
  title: string
}

type ArtistRow = {
  artist_name: string | null
  short_bio: string | null
}

type TrackAnalysisRow = {
  predominant_voice_gender?: unknown
  musical_era_tag?: unknown
  movement_tags?: unknown
  transformer_caption?: unknown
  character_tags?: unknown
  energy_level?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  genre_tags?: unknown
  subgenre_tags?: unknown
  instrument_presence?: unknown
  lyrics_formatted?: unknown
  lyrics_raw?: unknown
  lyrics_status?: unknown
}

const activeRefinements = new Set<string>()

export async function POST(request: NextRequest) {
  let refinementKey = ""
  let ownsRefinement = false

  try {
    const apiKey = process.env.OPENAI_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Missing OpenAI API key." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
    const rawText = typeof body?.rawText === "string" ? body.rawText.trim() : ""
    const selectedChips = normalizeSelectedChips(body?.selectedChips)

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Missing taskId." },
        { status: 400 }
      )
    }

    if (!rawText) {
      return NextResponse.json(
        { success: false, error: "Add track story notes before refining." },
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

    const { data: task, error: taskError } = await supabase
      .from("release_tasks")
      .select("id, release_id, user_id, task_code")
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError) {
      console.error("Track story task validation failed:", taskError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate track story task." },
        { status: 500 }
      )
    }

    const storyTask = task as TrackStoryTaskRow | null

    if (!storyTask) {
      return NextResponse.json(
        { success: false, error: "Track story task not found." },
        { status: 404 }
      )
    }

    if (storyTask.task_code !== TRACK_STORY_TASK_CODE) {
      return NextResponse.json(
        { success: false, error: "This task cannot refine a track story." },
        { status: 400 }
      )
    }

    refinementKey = `${user.id}:${storyTask.id}`
    if (activeRefinements.has(refinementKey)) {
      return NextResponse.json(
        { success: false, error: "Track Story refinement is already running." },
        { status: 409 }
      )
    }
    activeRefinements.add(refinementKey)
    ownsRefinement = true

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, artist_id, title")
      .eq("id", storyTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError || !release) {
      console.error("Track Story release context failed:", releaseError?.message)
      return NextResponse.json(
        { success: false, error: releaseError ? "Could not load Track Story context." : "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    const releaseRow = release as ReleaseRow
    const [artistResult, analysisResult] = await Promise.all([
      releaseRow.artist_id
        ? supabase
            .from("artists")
            .select("artist_name, short_bio")
            .eq("id", releaseRow.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("track_analysis")
        .select("predominant_voice_gender, musical_era_tag, movement_tags, transformer_caption, character_tags, energy_level, mood_tags, mood_advanced_tags, genre_tags, subgenre_tags, instrument_presence, lyrics_formatted, lyrics_raw, lyrics_status")
        .eq("release_id", releaseRow.id)
        .maybeSingle(),
    ])

    if (artistResult.error || analysisResult.error) {
      console.error("Track Story supporting context failed:", artistResult.error?.message ?? analysisResult.error?.message)
      return NextResponse.json(
        { success: false, error: "Could not load Track Story context." },
        { status: 500 }
      )
    }

    const userContext = buildTrackStoryUserContext({
      trackTitle: releaseRow.title,
      artistName: (artistResult.data as ArtistRow | null)?.artist_name,
      shortBio: (artistResult.data as ArtistRow | null)?.short_bio,
      selectedChips,
      rawText,
      trackAnalysis: analysisResult.data as TrackAnalysisRow | null,
    })

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      instructions: TRACK_STORY_SYSTEM_PROMPT,
      input: userContext,
    }, {
      idempotencyKey: `track-story-${storyTask.id}-${createHash("sha256").update(userContext).digest("hex")}`,
    })

    const refinedStory = response.output_text.trim()

    if (!refinedStory) {
      return NextResponse.json(
        { success: false, error: "OpenAI returned an empty story." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      refinedStory,
    })
  } catch (error) {
    console.error("Track story refinement failed:", error)
    return NextResponse.json(
      { success: false, error: "Could not refine Track Story. Please try again." },
      { status: 500 }
    )
  } finally {
    if (ownsRefinement) activeRefinements.delete(refinementKey)
  }
}
