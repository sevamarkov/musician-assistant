import { createServerClient } from "@supabase/ssr"
import { parseBuffer } from "music-metadata"
import { NextRequest, NextResponse } from "next/server"
import { refreshAndPersistCyaniteAnalysis } from "@/lib/cyanite-analysis"
import { RELEASE_AUDIO_BUCKET } from "@/lib/releases"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"
export const maxDuration = 60

const DEFAULT_CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"
const REQUEST_TIMEOUT_MS = 20_000

const FILE_UPLOAD_REQUEST_MUTATION = /* GraphQL */ `
  mutation ReleaseBudFileUploadRequest {
    fileUploadRequest { id uploadUrl }
  }
`

const LIBRARY_TRACK_CREATE_MUTATION = /* GraphQL */ `
  mutation ReleaseBudLibraryTrackCreate($input: LibraryTrackCreateInput!) {
    libraryTrackCreate(input: $input) {
      __typename
      ... on LibraryTrackCreateSuccess {
        createdLibraryTrack { id }
        enqueueResult {
          __typename
          ... on LibraryTrackEnqueueSuccess { enqueuedLibraryTrack { id } }
          ... on LibraryTrackEnqueueError { code message }
        }
      }
      ... on LibraryTrackCreateError { code message }
    }
  }
`

type JobRow = {
  id: string
  release_id: string
  task_id: string
  status: "uploading" | "processing" | "cyanite_received" | "normalizing" | "normalized" | "completed" | "failed"
  error_message: string | null
  cyanite_library_track_id: string | null
  attempt_count: number
  started_at: string
  finished_at: string | null
  updated_at: string
}

export async function GET(request: NextRequest) {
  const auth = await authenticate(request)
  if ("response" in auth) return auth.response

  const releaseId = request.nextUrl.searchParams.get("releaseId")?.trim() || ""
  if (!releaseId) return NextResponse.json({ success: false, error: "Missing releaseId." }, { status: 400 })

  let job = await loadOwnedJob(releaseId, auth.userId)
  if (job && ["processing", "cyanite_received", "normalizing", "normalized"].includes(job.status) && job.cyanite_library_track_id) {
    try {
      await refreshAndPersistCyaniteAnalysis(job.cyanite_library_track_id)
      job = await loadOwnedJob(releaseId, auth.userId)
    } catch (error) {
      console.error("Cyanite status refresh failed", {
        releaseId,
        error: error instanceof Error ? error.message : "Unknown error",
      })
    }
  }

  return NextResponse.json({ success: true, job: toPublicJob(job) })
}

export async function POST(request: NextRequest) {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN
  if (!accessToken) {
    return NextResponse.json({ success: false, error: "Track analysis is not configured." }, { status: 503 })
  }

  const auth = await authenticate(request)
  if ("response" in auth) return auth.response

  const body = await request.json().catch(() => null)
  const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
  const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
  if (!releaseId || !taskId) {
    return NextResponse.json({ success: false, error: "Missing releaseId or taskId." }, { status: 400 })
  }

  const [{ data: release, error: releaseError }, { data: task, error: taskError }] = await Promise.all([
    supabaseAdmin
      .from("releases")
      .select("id, user_id, title, audio_storage_path, audio_original_filename, audio_file_size")
      .eq("id", releaseId)
      .eq("user_id", auth.userId)
      .maybeSingle(),
    supabaseAdmin
      .from("release_tasks")
      .select("id, release_id, user_id, task_code, status")
      .eq("id", taskId)
      .eq("release_id", releaseId)
      .eq("user_id", auth.userId)
      .maybeSingle(),
  ])

  if (releaseError || taskError) {
    return NextResponse.json({ success: false, error: "Could not load the Track Data task." }, { status: 500 })
  }
  if (!release || !task || task.task_code !== "retrieve_track_data") {
    return NextResponse.json({ success: false, error: "Track Data task not found." }, { status: 404 })
  }
  if (!release.audio_storage_path || !release.audio_original_filename?.toLowerCase().endsWith(".mp3")) {
    return NextResponse.json({ success: false, error: "Upload an MP3 before starting analysis." }, { status: 400 })
  }

  const existingAnalysis = await supabaseAdmin
    .from("track_analysis")
    .select("id, cyanite_library_track_id, normalization_version")
    .eq("release_id", releaseId)
    .maybeSingle()
  if (existingAnalysis.data?.cyanite_library_track_id && existingAnalysis.data.normalization_version) {
    const now = new Date().toISOString()
    const { data: completedTask } = await supabaseAdmin
      .from("release_tasks")
      .update({ status: "completed", completed_at: now, updated_at: now })
      .eq("id", taskId)
      .select("*")
      .single()
    return NextResponse.json({ success: true, job: null, task: completedTask, alreadyComplete: true })
  }

  const claim = await claimJob({
    releaseId,
    taskId,
    userId: auth.userId,
    audioStoragePath: release.audio_storage_path,
  })
  if (!claim.claimed) {
    return NextResponse.json(
      { success: false, error: claim.error, job: toPublicJob(claim.job) },
      { status: 409 }
    )
  }

  const job = claim.job
  try {
    const { data: audioBlob, error: audioError } = await supabaseAdmin.storage
      .from(RELEASE_AUDIO_BUCKET)
      .download(release.audio_storage_path)
    if (audioError || !audioBlob) throw new Error("Uploaded audio could not be read.")

    const audioBytes = new Uint8Array(await audioBlob.arrayBuffer())
    if (audioBytes.byteLength === 0) throw new Error("Uploaded audio is empty.")
    const metadata = await parseBuffer(
      audioBytes,
      { mimeType: "audio/mpeg", path: release.audio_storage_path, size: audioBytes.byteLength },
      { duration: true }
    )
    const duration = metadata.format.duration
    if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) {
      throw new Error("The uploaded file is not a readable MP3.")
    }
    if (duration > 15 * 60) {
      throw new Error("Cyanite accepts MP3 files up to 15 minutes long.")
    }

    const uploadRequest = await cyaniteGraphQL(accessToken, FILE_UPLOAD_REQUEST_MUTATION)
    const uploadId = uploadRequest?.fileUploadRequest?.id
    const uploadUrl = uploadRequest?.fileUploadRequest?.uploadUrl
    if (typeof uploadId !== "string" || typeof uploadUrl !== "string") {
      throw new Error("Cyanite did not provide an audio upload target.")
    }

    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "audio/mpeg" },
      body: audioBytes,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!uploadResponse.ok) throw new Error("Cyanite could not receive the uploaded audio.")

    const createData = await cyaniteGraphQL(accessToken, LIBRARY_TRACK_CREATE_MUTATION, {
      input: {
        uploadId,
        title: release.title.slice(0, 150),
        externalId: release.id,
      },
    })
    const createResult = createData?.libraryTrackCreate
    const libraryTrackId = createResult?.createdLibraryTrack?.id
    if (createResult?.__typename !== "LibraryTrackCreateSuccess" || typeof libraryTrackId !== "string") {
      throw new Error(safeProviderMessage(createResult?.message, "Cyanite could not create the analysis track."))
    }
    if (createResult.enqueueResult?.__typename !== "LibraryTrackEnqueueSuccess") {
      throw new Error(safeProviderMessage(createResult.enqueueResult?.message, "Cyanite could not start analysis."))
    }

    const now = new Date().toISOString()
    const updatedJob = await supabaseAdmin
      .from("cyanite_analysis_jobs")
      .update({
        cyanite_library_track_id: libraryTrackId,
        status: "processing",
        error_message: null,
        updated_at: now,
      })
      .eq("id", job.id)
      .select("*")
      .single()
    if (updatedJob.error || !updatedJob.data) throw new Error("Could not save Cyanite job state.")

    await supabaseAdmin
      .from("release_tasks")
      .update({ status: "pending", completed_at: null, updated_at: now })
      .eq("id", taskId)

    return NextResponse.json({ success: true, job: toPublicJob(updatedJob.data as JobRow) }, { status: 202 })
  } catch (error) {
    const message = safeProviderMessage(error instanceof Error ? error.message : null, "Could not start Cyanite analysis.")
    await markJobFailed(job.id, taskId, message)
    return NextResponse.json({ success: false, error: message }, { status: 502 })
  }
}

async function authenticate(request: NextRequest) {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => request.cookies.getAll(), setAll: () => undefined } }
  )
  const { data: { user }, error } = await supabase.auth.getUser()
  return user
    ? { userId: user.id }
    : { response: NextResponse.json({ success: false, error: error?.message ?? "Unauthorized." }, { status: 401 }) }
}

async function loadOwnedJob(releaseId: string, userId: string): Promise<JobRow | null> {
  const { data, error } = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .select("*")
    .eq("release_id", releaseId)
    .eq("user_id", userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data as JobRow | null
}

async function claimJob(input: {
  releaseId: string
  taskId: string
  userId: string
  audioStoragePath: string
}): Promise<{ claimed: boolean; job: JobRow; error?: string }> {
  const existing = await loadOwnedJob(input.releaseId, input.userId)
  const now = new Date()

  if (!existing) {
    const inserted = await supabaseAdmin
      .from("cyanite_analysis_jobs")
      .insert({
        release_id: input.releaseId,
        task_id: input.taskId,
        user_id: input.userId,
        audio_storage_path: input.audioStoragePath,
        status: "uploading",
      })
      .select("*")
      .single()
    if (!inserted.error && inserted.data) return { claimed: true, job: inserted.data as JobRow }

    const racedJob = await loadOwnedJob(input.releaseId, input.userId)
    if (racedJob) return { claimed: false, job: racedJob, error: "Analysis is already running." }
    throw new Error(inserted.error?.message ?? "Could not reserve an analysis job.")
  }

  if (existing.status === "completed") {
    return { claimed: false, job: existing, error: "Analysis is already complete." }
  }
  if (existing.status !== "failed") {
    return { claimed: false, job: existing, error: "Analysis is already running." }
  }

  const updated = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({
      task_id: input.taskId,
      audio_storage_path: input.audioStoragePath,
      cyanite_library_track_id: null,
      status: "uploading",
      error_message: null,
      attempt_count: existing.attempt_count + 1,
      started_at: now.toISOString(),
      finished_at: null,
      updated_at: now.toISOString(),
    })
    .eq("id", existing.id)
    .eq("status", existing.status)
    .select("*")
    .single()
  if (updated.error || !updated.data) {
    return { claimed: false, job: existing, error: "Analysis is already running." }
  }
  return { claimed: true, job: updated.data as JobRow }
}

async function markJobFailed(jobId: string, taskId: string, message: string) {
  const now = new Date().toISOString()
  await Promise.all([
    supabaseAdmin.from("cyanite_analysis_jobs").update({
      status: "failed", error_message: message, finished_at: now, updated_at: now,
    }).eq("id", jobId),
    supabaseAdmin.from("release_tasks").update({
      status: "pending", completed_at: null, updated_at: now,
    }).eq("id", taskId).eq("task_code", "retrieve_track_data"),
  ])
}

async function cyaniteGraphQL(
  accessToken: string,
  query: string,
  variables?: Record<string, unknown>
) {
  const response = await fetch(process.env.CYANITE_GRAPHQL_URL || DEFAULT_CYANITE_GRAPHQL_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const result = await response.json().catch(() => null)
  const message = Array.isArray(result?.errors)
    ? result.errors.map((error: { message?: unknown }) => typeof error.message === "string" ? error.message : null).find(Boolean)
    : null
  if (!response.ok || message) throw new Error(safeProviderMessage(message, "Cyanite request failed."))
  return result?.data
}

function safeProviderMessage(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim()
    ? value.replace(/\s+/g, " ").trim().slice(0, 300)
    : fallback
}

function toPublicJob(job: JobRow | null) {
  if (!job) return null
  return {
    id: job.id,
    release_id: job.release_id,
    task_id: job.task_id,
    status: job.status,
    error_message: job.error_message,
    started_at: job.started_at,
    finished_at: job.finished_at,
    updated_at: job.updated_at,
  }
}
