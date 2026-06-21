import { createServerClient } from "@supabase/ssr"
import { parseBuffer } from "music-metadata"
import { NextRequest, NextResponse } from "next/server"
import { RELEASE_AUDIO_BUCKET } from "@/lib/releases"

const RELEASE_SELECT_COLUMNS = [
  "id",
  "user_id",
  "audio_storage_path",
  "duration_seconds",
  "bpm",
  "musical_key",
  "energy",
  "danceability",
  "mood",
  "genre_guess",
].join(", ")

const TASK_SELECT_COLUMNS = [
  "id",
  "release_id",
  "user_id",
  "title",
  "task_type",
  "status",
].join(", ")

type AnalysisTaskRow = {
  id: string
  release_id: string
  user_id: string
  title: string
  task_type: string
  status: string
}

type AnalysisReleaseRow = {
  id: string
  user_id: string
  audio_storage_path: string | null
}

export async function POST(request: NextRequest) {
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
      { error: authError?.message ?? "Unauthorized" },
      { status: 401 }
    )
  }

  const body = await request.json().catch(() => null)
  const releaseId = typeof body?.releaseId === "string" ? body.releaseId : ""
  const taskId = typeof body?.taskId === "string" ? body.taskId : ""

  if (!releaseId || !taskId) {
    return NextResponse.json(
      { error: "Missing releaseId or taskId." },
      { status: 400 }
    )
  }

  const { data: release, error: releaseError } = await supabase
    .from("releases")
    .select(RELEASE_SELECT_COLUMNS)
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (releaseError) {
    return NextResponse.json(
      { error: releaseError.message },
      { status: 500 }
    )
  }

  const analysisRelease = release as unknown as AnalysisReleaseRow | null

  if (!analysisRelease) {
    return NextResponse.json(
      { error: "Release not found." },
      { status: 404 }
    )
  }

  const { data: task, error: taskError } = await supabase
    .from("release_tasks")
    .select(TASK_SELECT_COLUMNS)
    .eq("id", taskId)
    .eq("release_id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (taskError) {
    return NextResponse.json(
      { error: taskError.message },
      { status: 500 }
    )
  }

  const analysisTask = task as unknown as AnalysisTaskRow | null

  if (!analysisTask) {
    return NextResponse.json(
      { error: "Analysis task not found." },
      { status: 404 }
    )
  }

  if (analysisTask.task_type !== "triggered" || analysisTask.title !== "Retrieve track data") {
    return NextResponse.json(
      { error: "This task cannot run track analysis." },
      { status: 400 }
    )
  }

  const audioResult = await downloadReleaseAudio(supabase, analysisRelease.audio_storage_path)

  if (audioResult.error) {
    return NextResponse.json(
      { error: audioResult.error },
      { status: 500 }
    )
  }

  const durationSeconds = audioResult.audio
    ? await getMp3DurationSeconds(audioResult.audio.bytes, audioResult.audio.path, audioResult.audio.size)
    : null
  console.log("Track analysis duration extracted:", durationSeconds)

  const now = new Date().toISOString()
  const { data: updatedRelease, error: updateReleaseError } = await supabase
    .from("releases")
    .update({
      duration_seconds: durationSeconds,
      bpm: 124,
      musical_key: "A Minor",
      energy: 78,
      danceability: 71,
      mood: "Uplifting",
      genre_guess: "Pop",
      updated_at: now,
    })
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .select("*")
    .single()

  if (updateReleaseError || !updatedRelease) {
    return NextResponse.json(
      { error: updateReleaseError?.message ?? "Unable to update release metadata." },
      { status: 500 }
    )
  }

  const { data: updatedTask, error: updateTaskError } = await supabase
    .from("release_tasks")
    .update({
      status: "completed",
      completed_at: now,
      updated_at: now,
    })
    .eq("id", taskId)
    .eq("release_id", releaseId)
    .eq("user_id", user.id)
    .select("id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, created_at, updated_at")
    .single()

  if (updateTaskError || !updatedTask) {
    return NextResponse.json(
      { error: updateTaskError?.message ?? "Unable to complete analysis task." },
      { status: 500 }
    )
  }

  return NextResponse.json({
    ok: true,
    release: updatedRelease,
    task: updatedTask,
  })
}

async function downloadReleaseAudio(
  supabase: ReturnType<typeof createServerClient>,
  audioStoragePath: string | null
): Promise<{ audio: { bytes: Uint8Array; path: string; size: number } | null; error?: string }> {
  if (!audioStoragePath) {
    return { audio: null }
  }

  const { data: audioBlob, error: downloadError } = await supabase.storage
    .from(RELEASE_AUDIO_BUCKET)
    .download(audioStoragePath)

  if (downloadError) {
    return { audio: null, error: `Could not download release audio: ${downloadError.message}` }
  }

  const arrayBuffer = await audioBlob.arrayBuffer()

  return {
    audio: {
      bytes: new Uint8Array(arrayBuffer),
      path: audioStoragePath,
      size: audioBlob.size,
    },
  }
}

async function getMp3DurationSeconds(
  audioBytes: Uint8Array,
  audioStoragePath: string,
  audioSize: number
): Promise<number | null> {
  try {
    const metadata = await parseBuffer(
      audioBytes,
      {
        mimeType: "audio/mpeg",
        path: audioStoragePath,
        size: audioSize,
      },
      {
        duration: true,
      }
    )
    const duration = metadata.format.duration

    if (typeof duration !== "number" || !Number.isFinite(duration)) {
      return null
    }

    return Math.round(duration)
  } catch (error) {
    console.warn("Could not detect MP3 duration:", error)
    return null
  }
}
