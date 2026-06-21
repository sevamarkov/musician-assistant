import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"

export const runtime = "nodejs"

const PLAYLIST_PITCHING_TASK_CODES = ["spotify_editorial_pitch", "playlist_pitching", "create_playlist_pitch", "generate_playlist_pitch", "pitch_to_spotify"]
const AUDIENCE_PROFILE_TASK_CODES = ["audience_profile", "create_audience_profile", "define_audience_profile", "generate_audience_profile"]
const RELEASE_TASK_SELECT_COLUMNS = "id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at"

type ReleaseTaskRow = {
  id: string
  release_id: string
  user_id: string
  title: string
  task_code: string | null
  ai_output: string | null
}

type ReleaseContextRow = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  release_date: string | null
}

type SpotifyEditorialPitch = {
  hometown: string
  currently_based: string
  genres: string[]
  music_cultures: string[]
  moods: string[]
  song_styles: string[]
  pitch_text: string
}

type ArtistLocationContext = {
  hometown: string
  currentlyBased: string
  sourceFields: {
    hometown_city: string
    hometown_country: string
    currently_based_city: string
    currently_based_country: string
    legacy_country: string
  }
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

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Missing taskId." },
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
      .select("id, release_id, user_id, title, task_code, ai_output")
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError) {
      console.error("Spotify editorial pitch task validation failed:", taskError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate playlist pitching task." },
        { status: 500 }
      )
    }

    const pitchTask = task as ReleaseTaskRow | null

    if (!pitchTask) {
      return NextResponse.json(
        { success: false, error: "Playlist pitching task not found." },
        { status: 404 }
      )
    }

    if (!isPlaylistPitchingTask(pitchTask)) {
      return NextResponse.json(
        { success: false, error: "This task cannot generate a Spotify editorial pitch." },
        { status: 400 }
      )
    }

    if (pitchTask.ai_output?.trim()) {
      const { data: existingTask, error: existingTaskError } = await supabase
        .from("release_tasks")
        .select(RELEASE_TASK_SELECT_COLUMNS)
        .eq("id", pitchTask.id)
        .eq("user_id", user.id)
        .single()

      if (existingTaskError || !existingTask) {
        return NextResponse.json(
          { success: false, error: existingTaskError?.message ?? "Could not load saved Spotify editorial pitch." },
          { status: 500 }
        )
      }

      return NextResponse.json({
        success: true,
        pitch: normalizeSpotifyEditorialPitch(parsePitchJson(pitchTask.ai_output)),
        task: existingTask,
      })
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", pitchTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("Spotify editorial pitch release validation failed:", releaseError.message)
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

    const [
      { data: artist, error: artistError },
      { data: branding, error: brandingError },
      { data: trackAnalysis, error: analysisError },
      { data: songDescription, error: songDescriptionError },
      { data: trackStory, error: trackStoryError },
      { data: audienceProfile, error: audienceProfileError },
    ] = await Promise.all([
      releaseContext.artist_id
        ? supabase
            .from("artists")
            .select("*")
            .eq("id", releaseContext.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      releaseContext.artist_id
        ? supabase
            .from("artist_branding")
            .select("*")
            .eq("artist_id", releaseContext.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("track_analysis")
        .select("*")
        .eq("release_id", releaseContext.id)
        .maybeSingle(),
      supabase
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseContext.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_song_description")
        .maybeSingle(),
      supabase
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseContext.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_track_story")
        .maybeSingle(),
      supabase
        .from("release_tasks")
        .select("title, task_code, ai_output")
        .eq("release_id", releaseContext.id)
        .eq("user_id", user.id)
        .or(AUDIENCE_PROFILE_TASK_CODES.map((code) => `task_code.eq.${code}`).join(","))
        .maybeSingle(),
    ])

    if (artistError) console.warn("Spotify editorial pitch artist context failed:", artistError.message)
    if (brandingError) console.warn("Spotify editorial pitch assessment context failed:", brandingError.message)
    if (analysisError) console.warn("Spotify editorial pitch track analysis context failed:", analysisError.message)
    if (songDescriptionError) console.warn("Spotify editorial pitch song description context failed:", songDescriptionError.message)
    if (trackStoryError) console.warn("Spotify editorial pitch track story context failed:", trackStoryError.message)
    if (audienceProfileError) console.warn("Spotify editorial pitch audience profile context failed:", audienceProfileError.message)

    const artistLocation = buildArtistLocationContext(artist)
    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: buildSpotifyEditorialPitchPrompt({
        release: releaseContext,
        artist,
        artistLocation,
        artistAssessment: branding,
        trackAnalysis,
        songDescription,
        trackStory,
        audienceProfile,
      }),
    })

    const rawPitch = response.output_text.trim()

    if (!rawPitch) {
      return NextResponse.json(
        { success: false, error: "OpenAI returned an empty Spotify editorial pitch." },
        { status: 500 }
      )
    }

    const pitch = {
      ...normalizeSpotifyEditorialPitch(parsePitchJson(rawPitch)),
      hometown: artistLocation.hometown,
      currently_based: artistLocation.currentlyBased,
    }

    const { data: updatedTask, error: updateError } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(pitch),
        updated_at: new Date().toISOString(),
      })
      .eq("id", pitchTask.id)
      .eq("user_id", user.id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    if (updateError || !updatedTask) {
      console.error("Spotify editorial pitch save failed:", updateError?.message)
      return NextResponse.json(
        { success: false, error: updateError?.message ?? "Could not save Spotify editorial pitch." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      pitch,
      task: updatedTask,
    })
  } catch (error) {
    console.error("Spotify editorial pitch generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate Spotify editorial pitch." },
      { status: 500 }
    )
  }
}

function isPlaylistPitchingTask(task: ReleaseTaskRow): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? PLAYLIST_PITCHING_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("spotify") && normalizedTitle.includes("editorial") && normalizedTitle.includes("pitch")) ||
    (normalizedTitle.includes("playlist") && normalizedTitle.includes("pitch"))
  )
}

function buildArtistLocationContext(artist: unknown): ArtistLocationContext {
  const artistRecord = artist && typeof artist === "object" ? artist as Record<string, unknown> : {}
  const legacyCountry = normalizeText(artistRecord.country)
  const hometownCity = normalizeText(artistRecord.hometown_city)
  const hometownCountry = normalizeText(artistRecord.hometown_country) || legacyCountry
  const currentlyBasedCity = normalizeText(artistRecord.currently_based_city)
  const currentlyBasedCountry = normalizeText(artistRecord.currently_based_country)

  return {
    hometown: formatLocation(hometownCity, hometownCountry),
    currentlyBased: formatLocation(currentlyBasedCity, currentlyBasedCountry),
    sourceFields: {
      hometown_city: hometownCity,
      hometown_country: hometownCountry,
      currently_based_city: currentlyBasedCity,
      currently_based_country: currentlyBasedCountry,
      legacy_country: legacyCountry,
    },
  }
}

function formatLocation(city: string, country: string): string {
  return [city, country].filter(Boolean).join(", ")
}

function buildSpotifyEditorialPitchPrompt({
  release,
  artist,
  artistLocation,
  artistAssessment,
  trackAnalysis,
  songDescription,
  trackStory,
  audienceProfile,
}: {
  release: ReleaseContextRow
  artist: unknown
  artistLocation: ArtistLocationContext
  artistAssessment: unknown
  trackAnalysis: unknown
  songDescription: unknown
  trackStory: unknown
  audienceProfile: unknown
}) {
  const systemPrompt = [
    "You are a Spotify editorial playlist pitching specialist.",
    "",
    "Your task is to help an artist complete Spotify's editorial pitching questionnaire.",
    "Use only the provided information.",
    "Do not invent facts.",
    "Do not invent promotional plans.",
    "Do not invent cultural influences.",
    "Do not invent achievements, press coverage, playlist placements, fan numbers, collaborators, campaign results, or statistics.",
    "",
    "Your goal is to create the strongest possible editorial pitch while remaining truthful.",
    "",
    "Spotify editors care most about:",
    "- accurate genre classification",
    "- moods",
    "- instrumentation",
    "- emotional themes",
    "- playlist fit",
    "- listening context",
    "- unique characteristics of the song",
    "- authentic artist and release story",
    "",
    "The pitch should focus on:",
    "1. What the song is.",
    "2. The emotional core of the song.",
    "3. What makes it distinctive.",
    "4. Where it naturally fits.",
    "5. Any authentic release story or creation story if available.",
    "",
    "Avoid generic statements.",
    "Avoid marketing hype.",
    "Avoid phrases like: next big hit, everyone will love this, viral, chart topping.",
    "The pitch must feel useful to a playlist editor.",
    "Maximum pitch_text length: 500 characters.",
    "Target pitch_text length: 300-450 characters.",
    "Return valid JSON only.",
  ].join("\n")

  const userPrompt = [
    "Generate answers for Spotify's editorial pitching questionnaire.",
    "",
    "Use only information relevant to Spotify editorial pitching. Ignore unrelated branding or visual identity details.",
    "",
    "Spotify allows:",
    "- up to 3 genres",
    "- up to 2 moods",
    "- up to 2 song styles",
    "",
    "Valid music cultures:",
    "African, Arabic, Asian, Buddhist, Caribbean, Celtic, Christian, Hindu, Indigenous, Islamic, Judaic, Latin, Sikh, South Asian, None of these",
    "",
    "Valid moods:",
    "Chill, Energetic, Fierce, Happy, Romantic, Sad, Sexy, Psychedelic, Meditative, None of these",
    "",
    "Valid song styles:",
    "Acoustic, Ballad, Beats, Christmas, Experimental, Holiday, Kids, Traditional, None of these",
    "",
    "Return JSON in exactly this format with strings and string arrays only:",
    JSON.stringify(emptySpotifyEditorialPitch(), null, 2),
    "",
    "Requirements:",
    "hometown: Use ARTIST LOCATION.hometown exactly.",
    "currently_based: Use ARTIST LOCATION.currently_based exactly.",
    "genres: Choose up to 3 genres that best describe the song.",
    "music_cultures: Choose only from Spotify's allowed values. Only select a culture if there is clear evidence in the provided data. Otherwise use [\"None of these\"].",
    "moods: Choose up to 2 moods from Spotify's allowed values.",
    "song_styles: Choose up to 2 styles from Spotify's allowed values. If none fit, use [\"None of these\"].",
    "pitch_text: Write a Spotify editorial pitch, 300-450 characters preferred, never above 500 characters.",
    "",
    "ARTIST",
    stringifyContext(artist),
    "",
    "ARTIST LOCATION",
    stringifyContext({
      hometown: artistLocation.hometown,
      currently_based: artistLocation.currentlyBased,
      source_fields: artistLocation.sourceFields,
    }),
    "",
    "ARTIST ASSESSMENT",
    stringifyContext(artistAssessment),
    "",
    "RELEASE",
    stringifyContext(release),
    "",
    "TRACK ANALYSIS",
    stringifyContext(trackAnalysis),
    "",
    "SONG DESCRIPTION",
    stringifyContext(songDescription),
    "",
    "RELEASE STORY",
    stringifyContext(trackStory),
    "",
    "AUDIENCE PROFILE",
    stringifyContext(audienceProfile),
  ].join("\n")

  return `${systemPrompt}\n\n${userPrompt}`
}

function parsePitchJson(value: string): unknown {
  const stripped = value
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim()

  try {
    return JSON.parse(stripped)
  } catch {
    const firstBrace = stripped.indexOf("{")
    const lastBrace = stripped.lastIndexOf("}")

    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw new Error("Spotify editorial pitch response was not valid JSON.")
    }

    return JSON.parse(stripped.slice(firstBrace, lastBrace + 1))
  }
}

function normalizeSpotifyEditorialPitch(value: unknown): SpotifyEditorialPitch {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {}

  return {
    hometown: normalizeText(source.hometown),
    currently_based: normalizeText(source.currently_based),
    genres: normalizeTextList(source.genres).slice(0, 3),
    music_cultures: normalizeAllowedList(source.music_cultures, ["None of these"]),
    moods: normalizeTextList(source.moods).slice(0, 2),
    song_styles: normalizeAllowedList(source.song_styles, ["None of these"]).slice(0, 2),
    pitch_text: normalizeText(source.pitch_text).slice(0, 500),
  }
}

function emptySpotifyEditorialPitch(): SpotifyEditorialPitch {
  return {
    hometown: "",
    currently_based: "",
    genres: [],
    music_cultures: [],
    moods: [],
    song_styles: [],
    pitch_text: "",
  }
}

function normalizeAllowedList(value: unknown, fallback: string[]): string[] {
  const normalized = normalizeTextList(value)
  return normalized.length > 0 ? normalized : fallback
}

function normalizeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function normalizeTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
}

function stringifyContext(value: unknown): string {
  if (!value) return "Not available"

  return JSON.stringify(value, null, 2)
}
