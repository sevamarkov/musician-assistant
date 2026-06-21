import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"

export const runtime = "nodejs"

const TRACK_STORY_TASK_CODE = "generate_track_story"

type TrackStoryTaskRow = {
  id: string
  user_id: string
  task_code: string | null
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
    const rawText = typeof body?.rawText === "string" ? body.rawText.trim() : ""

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
      .select("id, user_id, task_code")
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

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: buildTrackStoryPrompt(rawText),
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
      { success: false, error: error instanceof Error ? error.message : "Could not refine track story." },
      { status: 500 }
    )
  }
}

function buildTrackStoryPrompt(rawText: string): string {
  return [
    "Take the artist's notes and transform them into a clear, engaging artist story.",
    "",
    "Rules:",
    "- Do not invent facts",
    "- Preserve meaning",
    "- Preserve artist voice",
    "- Improve grammar and structure",
    "- Keep authentic and human",
    "- Avoid marketing buzzwords",
    "- Target 150-250 words",
    "- Return only the refined story",
    "",
    "Artist notes:",
    rawText,
  ].join("\n")
}
