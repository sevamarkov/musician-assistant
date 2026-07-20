import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"

export const runtime = "nodejs"

const SONG_DESCRIPTION_TASK_CODE = "generate_song_description"

type SongDescriptionTaskRow = {
  id: string
  release_id: string
  user_id: string
  task_code: string | null
}

type ReleaseContextRow = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  release_date: string | null
}

type ArtistContextRow = {
  artist_name: string | null
  artist_type: string | null
}

type TrackStoryTaskRow = {
  user_input: string | null
  ai_output: string | null
}

type TrackAnalysisRow = {
  genre_tags?: unknown
  advanced_genre_tags?: unknown
  subgenre_tags?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  energy_level?: unknown
  voice_presence_profile?: unknown
  predominant_voice_gender?: unknown
  instrument_tags?: unknown
  transformer_caption?: unknown
  lyrics_raw?: unknown
  lyrics_formatted?: unknown
  lyrics_status?: unknown
  raw_analysis?: unknown
}

export async function POST(request: NextRequest) {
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
    const currentText = typeof body?.currentText === "string" ? body.currentText.trim() : ""
    const styleInstruction = typeof body?.styleInstruction === "string" ? body.styleInstruction.trim() : ""

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Missing taskId." },
        { status: 400 }
      )
    }

    if (styleInstruction && !currentText) {
      return NextResponse.json(
        { success: false, error: "Missing current description text." },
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
      console.error("Song description task validation failed:", taskError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate song description task." },
        { status: 500 }
      )
    }

    const descriptionTask = task as SongDescriptionTaskRow | null

    if (!descriptionTask) {
      return NextResponse.json(
        { success: false, error: "Song description task not found." },
        { status: 404 }
      )
    }

    if (descriptionTask.task_code !== SONG_DESCRIPTION_TASK_CODE) {
      return NextResponse.json(
        { success: false, error: "This task cannot generate a song description." },
        { status: 400 }
      )
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", descriptionTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("Song description release validation failed:", releaseError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate release ownership." },
        { status: 500 }
      )
    }

    const releaseContext = release as ReleaseContextRow | null

    if (!releaseContext) {
      return NextResponse.json(
        { success: false, error: "Release not found." },
        { status: 404 }
      )
    }

    const [{ data: artist }, { data: trackStory }, { data: trackAnalysis }] = await Promise.all([
      releaseContext.artist_id
        ? supabase
            .from("artists")
            .select("artist_name, artist_type")
            .eq("id", releaseContext.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseContext.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_track_story")
        .maybeSingle(),
      supabase
        .from("track_analysis")
        .select("genre_tags, advanced_genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level, voice_presence_profile, predominant_voice_gender, instrument_tags, transformer_caption, lyrics_raw, lyrics_formatted, lyrics_status, raw_analysis")
        .eq("release_id", releaseContext.id)
        .maybeSingle(),
    ])

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: styleInstruction
        ? buildRevisionPrompt(currentText, styleInstruction)
        : buildGenerationPrompt({
            release: releaseContext,
            artist: artist as ArtistContextRow | null,
            trackStory: trackStory as TrackStoryTaskRow | null,
            trackAnalysis: trackAnalysis as TrackAnalysisRow | null,
          }),
    })

    const description = response.output_text.trim()

    if (!description) {
      return NextResponse.json(
        { success: false, error: "OpenAI returned an empty description." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      description,
    })
  } catch (error) {
    console.error("Song description generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate song description." },
      { status: 500 }
    )
  }
}

function buildGenerationPrompt({
  release,
  artist,
  trackStory,
  trackAnalysis,
}: {
  release: ReleaseContextRow
  artist: ArtistContextRow | null
  trackStory: TrackStoryTaskRow | null
  trackAnalysis: TrackAnalysisRow | null
}): string {
  const artistType = artist?.artist_type?.toLowerCase().includes("band") ? "band" : "individual artist"
  const voicePresence = stringifyValue(trackAnalysis?.voice_presence_profile)
  const lyricsStatus = stringifyValue(trackAnalysis?.lyrics_status)
  const lyricsText = lyricsStatus === "completed"
    ? firstText(
        typeof trackAnalysis?.lyrics_formatted === "string" ? trackAnalysis.lyrics_formatted : null,
        typeof trackAnalysis?.lyrics_raw === "string" ? trackAnalysis.lyrics_raw : null
      )
    : ""
  const hasLyrics = lyricsText.length > 0
  const instrumentalHint = lyricsStatus === "skipped_no_vocals" ||
    voicePresence.toLowerCase().includes("instrumental") ||
    voicePresence.toLowerCase().includes("no voice") ||
    voicePresence.toLowerCase().includes("none")

  return [
    "Generate a concise song description, 4-6 sentences.",
    "",
    "Rules:",
    "- Use Track Story as the main source of truth.",
    "- If lyrics are provided, use them as important context for theme, emotional content, perspective, and imagery.",
    "- Do not quote lyrics verbatim unless a very short phrase is essential.",
    "- Do not claim the song says something that is not supported by the Track Story, lyrics, or audio analysis.",
    "- Do not invent facts.",
    "- Mention artist/band name naturally if available.",
    "- Mention genre/mood only if it helps.",
    "- If instrumental, do not imply lyrics or singing.",
    "- If vocal and lyrics are provided, it is okay to refer to the song's message, themes, or emotional arc.",
    "- Keep it suitable for streaming platforms, artist websites, EPKs, and press blurbs.",
    "- Make it clear, human, and not overly corporate.",
    "- Avoid hype words like “groundbreaking,” “revolutionary,” “masterpiece,” unless the user wrote something like that.",
    "- Return only the description text.",
    "",
    "Release context:",
    `Title: ${release.title}`,
    `Release date: ${release.release_date ?? "Unknown"}`,
    `Artist name: ${artist?.artist_name ?? "Unknown"}`,
    `Artist type: ${artistType}`,
    `Instrumental hint: ${instrumentalHint ? "likely instrumental" : "not clearly instrumental"}`,
    `Lyrics status: ${lyricsStatus || "Unknown"}`,
    "",
    "Track Story:",
    firstText(trackStory?.ai_output, trackStory?.user_input, "No track story available."),
    "",
    "Lyrics:",
    hasLyrics ? lyricsText : "No lyrics available or lyrics extraction was skipped.",
    "",
    "Track analysis:",
    `Genres: ${stringifyValue(trackAnalysis?.genre_tags)}`,
    `Advanced genres: ${stringifyValue(trackAnalysis?.advanced_genre_tags)}`,
    `Subgenres: ${stringifyValue(trackAnalysis?.subgenre_tags)}`,
    `Moods: ${stringifyValue(trackAnalysis?.mood_tags)}`,
    `Advanced moods: ${stringifyValue(trackAnalysis?.mood_advanced_tags)}`,
    `Energy: ${stringifyValue(trackAnalysis?.energy_level)}`,
    `Voice presence: ${voicePresence || "Unknown"}`,
    `Voice gender: ${stringifyValue(trackAnalysis?.predominant_voice_gender)}`,
    `Instruments: ${stringifyValue(trackAnalysis?.instrument_tags)}`,
    `Caption: ${stringifyValue(trackAnalysis?.transformer_caption)}`,
  ].join("\n")
}

function buildRevisionPrompt(currentText: string, styleInstruction: string): string {
  return [
    "Revise this song description using the style instruction below.",
    "",
    "Rules:",
    "- Do not invent facts.",
    "- Preserve meaning.",
    "- Keep it suitable for streaming platforms, artist websites, EPKs, and press blurbs.",
    "- Return only the revised description text.",
    "",
    `Style instruction: ${styleInstruction}`,
    "",
    "Current description:",
    currentText,
  ].join("\n")
}

function firstText(...values: Array<string | null | undefined>): string {
  return values.find((value) => value && value.trim().length > 0)?.trim() ?? ""
}

function stringifyValue(value: unknown): string {
  if (value == null) return ""
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) return value.map(stringifyValue).filter(Boolean).join(", ")

  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}
