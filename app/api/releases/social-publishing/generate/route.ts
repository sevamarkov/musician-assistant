import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"

export const runtime = "nodejs"

const RELEASE_TASK_SELECT_COLUMNS = "id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at"
const SOCIAL_PUBLISHING_TASK_CODES = ["content_1", "content_2", "content_3", "content_4", "content_5", "content_6", "release_content", "post_release_1", "post_release_2", "post_release_3"]
const SOCIAL_CONTENT_IDEAS_TASK_CODES = ["social_content_ideas", "plan_social_content", "social_content_planning", "choose_social_content_ideas"]

type ReleaseTaskRow = {
  id: string
  release_id: string
  user_id: string
  title: string
  description: string | null
  task_code: string | null
  status: string | null
  user_input: string | null
  ai_output: string | null
}

type SocialSelectedIdea = {
  title: string
  description: string
  contentType: string
  goal: string
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ success: false, error: "Missing OpenAI API key." }, { status: 500 })
    }

    const body = await request.json().catch(() => null)
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
    const userNotes = typeof body?.userNotes === "string" ? body.userNotes.trim() : ""
    const preferredFormat = typeof body?.preferredFormat === "string" ? body.preferredFormat.trim() : "auto"

    if (!taskId) {
      return NextResponse.json({ success: false, error: "Missing taskId." }, { status: 400 })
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
      return NextResponse.json({ success: false, error: authError?.message ?? "Unauthorized." }, { status: 401 })
    }

    const { data: task, error: taskError } = await supabase
      .from("release_tasks")
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError || !task) {
      return NextResponse.json({ success: false, error: taskError?.message ?? "Social publishing task not found." }, { status: taskError ? 500 : 404 })
    }

    const publishingTask = task as ReleaseTaskRow
    if (!publishingTask.task_code || !SOCIAL_PUBLISHING_TASK_CODES.includes(publishingTask.task_code)) {
      return NextResponse.json({ success: false, error: "This task cannot generate social publishing content." }, { status: 400 })
    }

    const { data: release } = await supabase
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", publishingTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (!release) {
      return NextResponse.json({ success: false, error: "Release not found." }, { status: 404 })
    }

    const [
      { data: allTasks },
      { data: artist },
      { data: trackAnalysis },
      { data: branding },
    ] = await Promise.all([
      supabase
        .from("release_tasks")
        .select(RELEASE_TASK_SELECT_COLUMNS)
        .eq("release_id", publishingTask.release_id)
        .eq("user_id", user.id),
      typeof release.artist_id === "string"
        ? supabase
            .from("artists")
            .select("artist_name, artist_type")
            .eq("id", release.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("track_analysis")
        .select("*")
        .eq("release_id", publishingTask.release_id)
        .maybeSingle(),
      typeof release.artist_id === "string"
        ? supabase
            .from("artist_branding")
            .select("color_scheme_name, color_scheme_mood, color_scheme_colors, short_bio, long_bio")
            .eq("artist_id", release.artist_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ])

    const tasks = (allTasks ?? []) as ReleaseTaskRow[]
    const selectedIdea = findSelectedSocialIdea(tasks, publishingTask)
    const trackStory = findTaskText(tasks, "generate_track_story")
    const songDescription = findTaskText(tasks, "generate_song_description")

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: buildPrompt({
        task: publishingTask,
        release,
        artist,
        branding,
        trackAnalysis,
        selectedIdea,
        trackStory,
        songDescription,
        userNotes,
        preferredFormat,
      }),
    })

    const parsed = parseGeneratedJson(response.output_text)
    if (!parsed) {
      return NextResponse.json({ success: false, error: "OpenAI returned invalid social publishing JSON." }, { status: 500 })
    }

    const userInput = {
      source: "social_publishing_modal",
      selectedIdea: selectedIdea ?? {
        title: publishingTask.title,
        description: publishingTask.description ?? "",
        contentType: "",
        goal: "",
      },
      userNotes,
      preferredFormat,
    }

    return NextResponse.json({
      success: true,
      userInput,
      aiOutput: parsed,
    })
  } catch (error) {
    console.error("Social publishing generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate social publishing content." },
      { status: 500 }
    )
  }
}

function buildPrompt({
  task,
  release,
  artist,
  branding,
  trackAnalysis,
  selectedIdea,
  trackStory,
  songDescription,
  userNotes,
  preferredFormat,
}: {
  task: ReleaseTaskRow
  release: unknown
  artist: unknown
  branding: unknown
  trackAnalysis: unknown
  selectedIdea: SocialSelectedIdea | null
  trackStory: string
  songDescription: string
  userNotes: string
  preferredFormat: string
}) {
  return [
    "Create ready-to-use Instagram social publishing content for an indie musician.",
    "Return strict JSON only. No markdown. Match this exact shape:",
    JSON.stringify({
      creativeBrief: {
        goal: "",
        format: "",
        hook: "",
        audienceAngle: "",
        emotion: "",
        cta: "",
      },
      script: {
        sceneSuggestions: "",
        caption: "",
        onScreenText: "",
        voiceover: "",
        hashtags: [],
        postingNotes: "",
      },
      visualDirection: {
        assetRecommendation: "",
        composition: "",
        textPlacement: "",
        style: "",
        colors: "",
        ideogramPromptDraft: "",
      },
    }),
    "",
    "Rules:",
    "- Keep everything concise, specific, executable, and realistic.",
    "- Prefer Instagram Reels unless the selected idea strongly suggests a static post or story.",
    "- script.sceneSuggestions must be newline-separated timed beats, one beat per line.",
    "- Start each sceneSuggestions line with an approximate time range like 0-3s:, 3-6s:, or 0:00-0:03:.",
    "- Do not use Scene 1:, Shot 1:, numbered bullets, markdown bullets, or paragraph format for sceneSuggestions.",
    "- Use lyrics, song description, track story, mood, branding, and available assets as context.",
    "- Do not invent private biographical facts.",
    "- Hashtags should be practical, 5-10 items.",
    "- visualDirection.ideogramPromptDraft must be a future 9:16 social media mockup/reel cover prompt, not a provider command.",
    "",
    `Preferred format: ${preferredFormat || "auto"}`,
    `User notes: ${userNotes || "None"}`,
    "",
    "Task:",
    JSON.stringify({ title: task.title, description: task.description, taskCode: task.task_code }),
    "",
    "Selected social content idea:",
    JSON.stringify(selectedIdea),
    "",
    "Release:",
    JSON.stringify(release),
    "",
    "Artist:",
    JSON.stringify(artist),
    "",
    "Branding:",
    JSON.stringify(branding),
    "",
    "Track story:",
    trackStory || "Not available",
    "",
    "Song description:",
    songDescription || "Not available",
    "",
    "Track analysis:",
    JSON.stringify(trackAnalysis),
  ].join("\n")
}

function findSelectedSocialIdea(tasks: ReleaseTaskRow[], publishingTask: ReleaseTaskRow): SocialSelectedIdea | null {
  const ideasTask = tasks.find((task) => task.task_code && SOCIAL_CONTENT_IDEAS_TASK_CODES.includes(task.task_code) && task.status === "completed")
  if (!ideasTask?.ai_output) return null

  try {
    const parsed = JSON.parse(ideasTask.ai_output)
    if (!isRecord(parsed) || !Array.isArray(parsed.items)) return null
    const item = parsed.items.find((candidate) => isRecord(candidate) && candidate.timeline_task_id === publishingTask.id)
    if (!isRecord(item)) return null

    if (item.selectedType === "generated" && typeof item.selectedOptionIndex === "number" && Array.isArray(item.options)) {
      const option = item.options[item.selectedOptionIndex]
      if (!isRecord(option)) return null
      return {
        title: firstString(option.title),
        description: firstString(option.description, option.proposedScript),
        contentType: firstString(option.type),
        goal: firstString(item.purpose),
      }
    }

    if (item.selectedType === "custom") {
      const customText = firstString(item.customText)
      if (!customText) return null
      return {
        title: customText,
        description: "Custom social content idea selected.",
        contentType: "",
        goal: firstString(item.purpose),
      }
    }
  } catch {
    return null
  }

  return null
}

function parseGeneratedJson(value: string) {
  try {
    const parsed = JSON.parse(value)
    if (!isRecord(parsed) || !isRecord(parsed.creativeBrief) || !isRecord(parsed.script) || !isRecord(parsed.visualDirection)) return null
    return parsed
  } catch {
    return null
  }
}

function findTaskText(tasks: ReleaseTaskRow[], taskCode: string): string {
  const task = tasks.find((item) => item.task_code === taskCode)
  return firstString(task?.ai_output, task?.user_input)
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}
