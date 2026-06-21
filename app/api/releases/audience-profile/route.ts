import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"

export const runtime = "nodejs"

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

type AudienceProfile = {
  audience_summary: string
  age_range: string
  listener_personality: string[]
  listener_interests: string[]
  listener_values: string[]
  listener_emotions: string[]
  listening_situations: string[]
  activities: string[]
  similar_artists: string[]
  playlist_categories: string[]
  playlist_keywords: string[]
  social_content_angles: string[]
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
      console.error("Audience profile task validation failed:", taskError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate audience profile task." },
        { status: 500 }
      )
    }

    const audienceTask = task as ReleaseTaskRow | null

    if (!audienceTask) {
      return NextResponse.json(
        { success: false, error: "Audience profile task not found." },
        { status: 404 }
      )
    }

    if (!isAudienceProfileTask(audienceTask)) {
      return NextResponse.json(
        { success: false, error: "This task cannot generate an audience profile." },
        { status: 400 }
      )
    }

    if (audienceTask.ai_output?.trim()) {
      const { data: existingTask, error: existingTaskError } = await supabase
        .from("release_tasks")
        .select(RELEASE_TASK_SELECT_COLUMNS)
        .eq("id", audienceTask.id)
        .eq("user_id", user.id)
        .single()

      if (existingTaskError || !existingTask) {
        return NextResponse.json(
          { success: false, error: existingTaskError?.message ?? "Could not load saved audience profile." },
          { status: 500 }
        )
      }

      return NextResponse.json({
        success: true,
        profile: normalizeAudienceProfile(parseAudienceJson(audienceTask.ai_output)),
        task: existingTask,
      })
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", audienceTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("Audience profile release validation failed:", releaseError.message)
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
    ])

    if (artistError) console.warn("Audience profile artist context failed:", artistError.message)
    if (brandingError) console.warn("Audience profile branding context failed:", brandingError.message)
    if (analysisError) console.warn("Audience profile track analysis context failed:", analysisError.message)
    if (songDescriptionError) console.warn("Audience profile song description context failed:", songDescriptionError.message)
    if (trackStoryError) console.warn("Audience profile track story context failed:", trackStoryError.message)

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: buildAudienceProfilePrompt({
        release: releaseContext,
        artist,
        branding,
        trackAnalysis,
        songDescription,
        trackStory,
      }),
    })

    const rawProfile = response.output_text.trim()

    if (!rawProfile) {
      return NextResponse.json(
        { success: false, error: "OpenAI returned an empty audience profile." },
        { status: 500 }
      )
    }

    const profile = normalizeAudienceProfile(parseAudienceJson(rawProfile))

    const { data: updatedTask, error: updateError } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(profile),
        updated_at: new Date().toISOString(),
      })
      .eq("id", audienceTask.id)
      .eq("user_id", user.id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    if (updateError || !updatedTask) {
      console.error("Audience profile save failed:", updateError?.message)
      return NextResponse.json(
        { success: false, error: updateError?.message ?? "Could not save audience profile." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      profile,
      task: updatedTask,
    })
  } catch (error) {
    console.error("Audience profile generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate audience profile." },
      { status: 500 }
    )
  }
}

function isAudienceProfileTask(task: ReleaseTaskRow): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? AUDIENCE_PROFILE_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("audience") && normalizedTitle.includes("profile"))
  )
}

function buildAudienceProfilePrompt({
  release,
  artist,
  branding,
  trackAnalysis,
  songDescription,
  trackStory,
}: {
  release: ReleaseContextRow
  artist: unknown
  branding: unknown
  trackAnalysis: unknown
  songDescription: unknown
  trackStory: unknown
}) {
  const systemPrompt = [
    "You are a professional music marketing strategist.",
    "",
    "Your task is to identify the most likely audience for a music release.",
    "",
    "Use:",
    "1. Artist branding information",
    "2. Artist assessment responses",
    "3. Track analysis data",
    "4. Cyanite analysis results",
    "5. User-edited release information",
    "",
    "Do not describe the music itself.",
    "Instead identify the people most likely to connect with this release.",
    "",
    "Focus on realistic marketing insights that can later be used for:",
    "- playlist pitching",
    "- social media campaigns",
    "- advertising",
    "- influencer outreach",
    "- fan engagement",
    "",
    "Avoid generic answers.",
    "Be specific and actionable.",
    "The audience_summary must synthesize the full audience profile into 3-5 clear sentences.",
    "Base the audience_summary on the attributes you provide, including personality, interests, values, emotions, listening situations, activities, playlist fit, and social content angles.",
    "The audience_summary should explain who these listeners are, what they care about, when they are likely to connect with the release, and how an artist could realistically reach them.",
    "Return valid JSON only.",
  ].join("\n")

  const userPrompt = [
    "Create an audience profile for this release using the context below.",
    "Prioritize user-edited values over raw analysis values when both exist.",
    "Write audience_summary as 3-5 sentences that elaborate on and connect the other fields, rather than a short tagline.",
    "",
    "Return exactly this JSON shape with strings and string arrays only:",
    JSON.stringify(emptyAudienceProfile(), null, 2),
    "",
    "Release context:",
    stringifyContext(release),
    "",
    "Artist and assessment context:",
    stringifyContext(artist),
    "",
    "Artist branding context:",
    stringifyContext(branding),
    "",
    "Track analysis and Cyanite context:",
    stringifyContext(trackAnalysis),
    "",
    "Generated or user-edited song description task:",
    stringifyContext(songDescription),
    "",
    "Track story task:",
    stringifyContext(trackStory),
  ].join("\n")

  return `${systemPrompt}\n\n${userPrompt}`
}

function parseAudienceJson(value: string): unknown {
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
      throw new Error("Audience profile response was not valid JSON.")
    }

    return JSON.parse(stripped.slice(firstBrace, lastBrace + 1))
  }
}

function normalizeAudienceProfile(value: unknown): AudienceProfile {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {}

  return {
    audience_summary: normalizeText(source.audience_summary),
    age_range: normalizeText(source.age_range),
    listener_personality: normalizeTextList(source.listener_personality),
    listener_interests: normalizeTextList(source.listener_interests),
    listener_values: normalizeTextList(source.listener_values),
    listener_emotions: normalizeTextList(source.listener_emotions),
    listening_situations: normalizeTextList(source.listening_situations),
    activities: normalizeTextList(source.activities),
    similar_artists: normalizeTextList(source.similar_artists),
    playlist_categories: normalizeTextList(source.playlist_categories),
    playlist_keywords: normalizeTextList(source.playlist_keywords),
    social_content_angles: normalizeTextList(source.social_content_angles),
  }
}

function emptyAudienceProfile(): AudienceProfile {
  return {
    audience_summary: "",
    age_range: "",
    listener_personality: [],
    listener_interests: [],
    listener_values: [],
    listener_emotions: [],
    listening_situations: [],
    activities: [],
    similar_artists: [],
    playlist_categories: [],
    playlist_keywords: [],
    social_content_angles: [],
  }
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
