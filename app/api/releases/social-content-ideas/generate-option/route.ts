import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const RELEASE_TASK_SELECT_COLUMNS = "id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at"
const SOCIAL_CONTENT_IDEAS_TASK_CODES = ["social_content_ideas", "plan_social_content", "social_content_planning", "choose_social_content_ideas"]

type ReleaseRow = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  release_date: string | null
  genre_guess?: string | null
  mood?: string | null
  bpm?: number | null
  energy?: number | null
  danceability?: number | null
}

type ReleaseTaskRow = {
  id: string
  release_id: string
  user_id: string
  title: string
  description: string | null
  due_date: string
  sort_order: number
  task_code: string | null
  content_pool_type: string | null
  ai_output: string | null
  user_input: string | null
}

type ArtistRow = {
  artist_name: string | null
  artist_type: string | null
}

type SocialOption = {
  sourceIdeaId: string | null
  sourceIdeaTitle: string
  type: string
  title: string
  description: string
  proposedScript: string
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
    const timelineTaskId = typeof body?.timelineTaskId === "string" ? body.timelineTaskId.trim() : ""
    const slot = typeof body?.slot === "number" ? body.slot : 1
    const purpose = typeof body?.purpose === "string" ? body.purpose.trim() : ""
    const optionCount = Math.min(3, Math.max(1, typeof body?.optionCount === "number" ? Math.floor(body.optionCount) : 1))
    const displayedIdeaTitles = Array.isArray(body?.displayedIdeaTitles)
      ? (body.displayedIdeaTitles as unknown[])
          .filter((title): title is string => typeof title === "string")
          .map((title: string) => title.toLowerCase())
      : []

    if (!taskId || !timelineTaskId) {
      return NextResponse.json(
        { success: false, error: "Missing taskId or timelineTaskId." },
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

    const { data: planningTask, error: taskError } = await supabaseAdmin
      .from("release_tasks")
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError || !planningTask) {
      return NextResponse.json(
        { success: false, error: taskError?.message ?? "Social Content Ideas task not found." },
        { status: taskError ? 500 : 404 }
      )
    }

    const planning = planningTask as ReleaseTaskRow
    if (!isSocialContentIdeasTask(planning)) {
      return NextResponse.json(
        { success: false, error: "This is not a Social Content Ideas task." },
        { status: 400 }
      )
    }

    const [
      { data: release, error: releaseError },
      { data: timelineTask, error: timelineTaskError },
      { data: allTasks },
      { data: trackAnalysis },
      { data: ideas, error: ideasError },
    ] = await Promise.all([
      supabaseAdmin
        .from("releases")
        .select("*")
        .eq("id", planning.release_id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("release_tasks")
        .select(RELEASE_TASK_SELECT_COLUMNS)
        .eq("id", timelineTaskId)
        .eq("release_id", planning.release_id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("release_tasks")
        .select(RELEASE_TASK_SELECT_COLUMNS)
        .eq("release_id", planning.release_id)
        .eq("user_id", user.id),
      supabaseAdmin
        .from("track_analysis")
        .select("*")
        .eq("release_id", planning.release_id)
        .maybeSingle(),
      supabaseAdmin
        .from("release_content_ideas")
        .select("*"),
    ])

    if (releaseError || !release) {
      return NextResponse.json(
        { success: false, error: releaseError?.message ?? "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    if (timelineTaskError || !timelineTask) {
      return NextResponse.json(
        { success: false, error: timelineTaskError?.message ?? "Future social content task not found." },
        { status: timelineTaskError ? 500 : 404 }
      )
    }

    if (ideasError) {
      return NextResponse.json(
        { success: false, error: `Could not load curated content ideas: ${ideasError.message}` },
        { status: 500 }
      )
    }

    const releaseRow = release as ReleaseRow
    const timeline = timelineTask as ReleaseTaskRow
    const tasks = (allTasks ?? []) as ReleaseTaskRow[]
    const [{ data: artist }, trackStory, songDescription, albumArt, releaseBanner] = await Promise.all([
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artists")
            .select("artist_name, artist_type")
            .eq("id", releaseRow.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      findTaskText(tasks, "generate_track_story"),
      findTaskText(tasks, "generate_song_description"),
      findTaskText(tasks, "create_album_art"),
      findTaskText(tasks, "create_banners"),
    ])

    const normalizedIdeas = (ideas ?? []).map(normalizeContentIdea)
    const selectedIdeas = chooseIdeaCandidates({
      ideas: normalizedIdeas,
      displayedIdeaTitles,
      purpose,
      timeline,
      release: releaseRow,
      trackAnalysis,
      count: optionCount,
    })

    if (selectedIdeas.length === 0) {
      return NextResponse.json(
        { success: false, error: "No curated content ideas are available." },
        { status: 500 }
      )
    }

    const prompt = buildAdaptationPrompt({
      release: releaseRow,
      artist: artist as ArtistRow | null,
      timeline,
      slot,
      purpose,
      selectedIdeas,
      trackAnalysis,
      trackStory,
      songDescription,
      albumArt,
      releaseBanner,
    })

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: prompt,
    })
    const rawText = response.output_text.trim()
    const parsedOptions = parseOptionsJson(rawText)

    const options = selectedIdeas.map((selectedIdea, index): SocialOption => {
      const parsed = parsedOptions[index] ?? {}

      return {
        sourceIdeaId: selectedIdea.id,
        sourceIdeaTitle: selectedIdea.title,
        type: parsed.type || selectedIdea.type || "Social content",
        title: parsed.title || selectedIdea.title || `Social Content #${slot}`,
        description: parsed.description || selectedIdea.description || "A practical social content idea adapted to this release.",
        proposedScript: parsed.proposedScript || selectedIdea.script || selectedIdea.hook || "Use this concept as a short-form execution idea for the release campaign.",
      }
    })

    return NextResponse.json({
      success: true,
      option: options[0] ?? null,
      options,
    })
  } catch (error) {
    console.error("Social content idea generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate social content idea." },
      { status: 500 }
    )
  }
}

type NormalizedIdea = {
  id: string | null
  title: string
  type: string
  description: string
  hook: string
  script: string
  timing: string
  mood: string
  genre: string
  raw: Record<string, unknown>
}

function normalizeContentIdea(row: unknown): NormalizedIdea {
  const record = isRecord(row) ? row : {}
  return {
    id: firstString(record.id, record.idea_id),
    title: firstString(record.title, record.name, record.idea_title) || "Curated content idea",
    type: firstString(record.type, record.format, record.platform, record.content_type),
    description: firstString(record.description, record.summary, record.idea_description),
    hook: firstString(record.hook, record.opening, record.angle),
    script: firstString(record.script, record.execution, record.caption, record.prompt),
    timing: firstString(record.timing, record.phase, record.campaign_phase, record.release_timing),
    mood: firstString(record.mood, record.vibe, record.energy),
    genre: firstString(record.genre, record.genres, record.music_genre),
    raw: record,
  }
}

function chooseIdeaCandidates({
  ideas,
  displayedIdeaTitles,
  purpose,
  timeline,
  release,
  trackAnalysis,
  count,
}: {
  ideas: NormalizedIdea[]
  displayedIdeaTitles: string[]
  purpose: string
  timeline: ReleaseTaskRow
  release: ReleaseRow
  trackAnalysis: unknown
  count: number
}): NormalizedIdea[] {
  if (ideas.length === 0) return []

  const nonDuplicateIdeas = ideas.filter((idea) => !displayedIdeaTitles.includes(idea.title.toLowerCase()))
  const candidatePool = nonDuplicateIdeas.length > 0 ? nonDuplicateIdeas : ideas
  const context = [
    purpose,
    timeline.title,
    timeline.description,
    timeline.content_pool_type,
    release.genre_guess,
    release.mood,
    stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.genre_tags : null),
    stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.mood_tags : null),
  ].filter(Boolean).join(" ").toLowerCase()

  const rankedIdeas = [...candidatePool].sort((a, b) => scoreIdea(b, context) - scoreIdea(a, context))
  const selectedIdeas = rankedIdeas.slice(0, count)

  if (selectedIdeas.length >= count || candidatePool.length === 0) return selectedIdeas

  return [
    ...selectedIdeas,
    ...ideas
      .filter((idea) => !selectedIdeas.some((selectedIdea) => selectedIdea.id === idea.id && selectedIdea.title === idea.title))
      .slice(0, count - selectedIdeas.length),
  ]
}

function scoreIdea(idea: NormalizedIdea, context: string): number {
  const ideaText = [idea.title, idea.type, idea.description, idea.hook, idea.script, idea.timing, idea.mood, idea.genre].join(" ").toLowerCase()
  return context.split(/\W+/).filter((word) => word.length > 3 && ideaText.includes(word)).length
}

function buildAdaptationPrompt({
  release,
  artist,
  timeline,
  slot,
  purpose,
  selectedIdeas,
  trackAnalysis,
  trackStory,
  songDescription,
  albumArt,
  releaseBanner,
}: {
  release: ReleaseRow
  artist: ArtistRow | null
  timeline: ReleaseTaskRow
  slot: number
  purpose: string
  selectedIdeas: NormalizedIdea[]
  trackAnalysis: unknown
  trackStory: string
  songDescription: string
  albumArt: string
  releaseBanner: string
}): string {
  return [
    `Adapt the curated social content ideas below into ${selectedIdeas.length} distinct practical campaign idea${selectedIdeas.length === 1 ? "" : "s"} for this specific music release.`,
    "Return only valid JSON with one key: options.",
    "options must be an array. Each item must have keys: type, title, description, proposedScript.",
    `Return exactly ${selectedIdeas.length} option${selectedIdeas.length === 1 ? "" : "s"}, in the same order as the curated source ideas.`,
    "Do not include markdown or commentary.",
    "Do not write final captions yet. This is only an idea selection task.",
    "Keep each field concise and actionable.",
    "",
    "RELEASE CONTEXT:",
    `Artist: ${artist?.artist_name ?? "Unknown artist"}`,
    `Artist type: ${artist?.artist_type ?? "Unknown"}`,
    `Release title: ${release.title}`,
    `Release date: ${release.release_date ?? "Not set"}`,
    `Genre: ${release.genre_guess ?? stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.genre_tags : null)}`,
    `Mood: ${release.mood ?? stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.mood_tags : null)}`,
    `BPM: ${stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.bpm : null)}`,
    `Energy: ${stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.energy_level ?? trackAnalysis.energy : null)}`,
    `Danceability: ${stringifyValue(isRecord(trackAnalysis) ? trackAnalysis.danceability : null)}`,
    `Cyanite tags: ${stringifyValue(trackAnalysis)}`,
    `Track story: ${trackStory}`,
    `Song description: ${songDescription}`,
    `Album art context: ${albumArt}`,
    `Release banner context: ${releaseBanner}`,
    "",
    "SOCIAL CONTENT SLOT:",
    `Slot: ${slot}`,
    `Timeline task: ${timeline.title}`,
    `Task description: ${timeline.description ?? ""}`,
    `Campaign purpose: ${purpose}`,
    "",
    "CURATED SOURCE IDEAS:",
    JSON.stringify(selectedIdeas.map((idea) => idea.raw)),
  ].join("\n")
}

function parseOptionsJson(value: string): Partial<SocialOption>[] {
  try {
    const parsed = JSON.parse(value)
    const rawOptions = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.options)
        ? parsed.options
        : isRecord(parsed)
          ? [parsed]
          : []

    return rawOptions.flatMap((option): Partial<SocialOption>[] => {
      if (!isRecord(option)) return []
      return [{
        type: firstString(option.type),
        title: firstString(option.title),
        description: firstString(option.description),
        proposedScript: firstString(option.proposedScript, option.proposed_script, option.script),
      }]
    })
  } catch {
    return []
  }
}

async function findTaskText(tasks: ReleaseTaskRow[], taskCode: string): Promise<string> {
  const task = tasks.find((item) => item.task_code === taskCode)
  return firstString(task?.ai_output, task?.user_input)
}

function isSocialContentIdeasTask(task: ReleaseTaskRow): boolean {
  const normalizedTitle = task.title.toLowerCase()
  return (
    (task.task_code ? SOCIAL_CONTENT_IDEAS_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("social") && normalizedTitle.includes("content") && normalizedTitle.includes("idea"))
  )
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
    if (Array.isArray(value)) {
      const joined = value.filter((item): item is string => typeof item === "string").join(", ")
      if (joined.trim()) return joined.trim()
    }
  }
  return ""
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}
