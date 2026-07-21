import "server-only"

import { supabaseAdmin } from "@/lib/supabase-admin"
import { mapCyaniteAnalysisToTrackAnalysis } from "@/lib/track-analysis"
import { CyaniteAudioAnalysisV7Result } from "@/types/track-analysis"

const DEFAULT_CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"
const CYANITE_REQUEST_TIMEOUT_MS = 20_000

const ANALYSIS_QUERY = /* GraphQL */ `
  query ReleaseBudCyaniteAnalysis($id: ID!) {
    libraryTrack(id: $id) {
      __typename
      ... on LibraryTrack {
        id
        externalId
        audioAnalysisV7 {
          __typename
          ... on AudioAnalysisV7Finished {
            result {
              bpmPrediction { value confidence }
              bpmRangeAdjusted
              keyPrediction { value confidence }
              transformerCaption
              genreTags
              advancedGenreTags
              subgenreTags
              advancedSubgenreTags
              moodTags
              moodAdvancedTags
              energyLevel
              valence
              arousal
              characterTags
              movementTags
              musicalEraTag
              voicePresenceProfile
              predominantVoiceGender
              advancedInstrumentTagsExtended
              advancedInstrumentPresenceExtended {
                acousticGuitar bass bassGuitar electricGuitar percussion piano synth strings
                brass woodwinds tuba frenchHorn oboe mandolin cello marimba vibraphone
                electricPiano electricOrgan harp ukulele harpsichord churchOrgan doubleBass
                xylophone glockenspiel electronicDrums drumKit accordion violin flute sax trumpet
                celeste pizzicato banjo clarinet bells steelDrums bongoConga africanPercussion
                tabla sitar taiko asianFlute asianStrings luteOud
              }
              segments {
                representativeSegmentIndex timestamps valence arousal
                advancedInstruments {
                  percussion synth piano acousticGuitar electricGuitar strings bass bassGuitar
                  woodwinds brass
                }
              }
            }
          }
          ... on AudioAnalysisV7Failed { error { message } }
          ... on AudioAnalysisV7NotAuthorized { message }
          ... on AudioAnalysisV7NotStarted { _ }
          ... on AudioAnalysisV7Enqueued { _ }
          ... on AudioAnalysisV7Processing { _ }
        }
      }
      ... on LibraryTrackNotFoundError { message }
    }
  }
`

type AnalysisRefreshResult = {
  status: "processing" | "completed" | "failed"
  error?: string
}

export async function refreshAndPersistCyaniteAnalysis(
  libraryTrackId: string
): Promise<AnalysisRefreshResult> {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN
  if (!accessToken) throw new Error("Cyanite is not configured.")

  const jobResult = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .select("id, release_id, task_id, user_id, status")
    .eq("cyanite_library_track_id", libraryTrackId)
    .maybeSingle()

  if (jobResult.error || !jobResult.data) {
    throw new Error(jobResult.error?.message ?? "Cyanite analysis job was not found.")
  }

  if (jobResult.data.status === "completed") return { status: "completed" }

  const response = await fetch(process.env.CYANITE_GRAPHQL_URL || DEFAULT_CYANITE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: ANALYSIS_QUERY, variables: { id: libraryTrackId } }),
    signal: AbortSignal.timeout(CYANITE_REQUEST_TIMEOUT_MS),
  })
  const payload = await response.json().catch(() => null)
  const graphQLError = Array.isArray(payload?.errors)
    ? payload.errors.find((error: unknown) => isRecord(error) && typeof error.message === "string")?.message
    : null

  if (!response.ok || graphQLError) {
    throw new Error(typeof graphQLError === "string" ? graphQLError : "Cyanite result request failed.")
  }

  const track = payload?.data?.libraryTrack
  const analysis = track?.audioAnalysisV7
  if (!isRecord(track) || track.__typename !== "LibraryTrack") {
    return markFailed(jobResult.data.id, jobResult.data.task_id, "Cyanite track could not be found.")
  }
  if (track.externalId !== jobResult.data.release_id) {
    return markFailed(jobResult.data.id, jobResult.data.task_id, "Cyanite returned an unexpected track mapping.")
  }

  if (isRecord(analysis) && analysis.__typename === "AudioAnalysisV7Failed") {
    const providerMessage = isRecord(analysis.error) && typeof analysis.error.message === "string"
      ? analysis.error.message
      : "Cyanite analysis failed."
    return markFailed(jobResult.data.id, jobResult.data.task_id, sanitizeProviderError(providerMessage))
  }

  if (!isRecord(analysis) || analysis.__typename !== "AudioAnalysisV7Finished") {
    return { status: "processing" }
  }
  if (!isRecord(analysis.result)) {
    return markFailed(jobResult.data.id, jobResult.data.task_id, "Cyanite returned an empty analysis result.")
  }

  const mappedAnalysis = mapCyaniteAnalysisToTrackAnalysis(
    jobResult.data.release_id,
    analysis.result as CyaniteAudioAnalysisV7Result,
    libraryTrackId
  )
  const saved = await supabaseAdmin
    .from("track_analysis")
    .upsert(mappedAnalysis, { onConflict: "release_id" })
    .select("id")
    .single()

  if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Could not persist Cyanite analysis.")

  const now = new Date().toISOString()
  const taskUpdate = await supabaseAdmin
    .from("release_tasks")
    .update({ status: "completed", completed_at: now, updated_at: now })
    .eq("id", jobResult.data.task_id)
    .eq("release_id", jobResult.data.release_id)
    .eq("user_id", jobResult.data.user_id)
    .eq("task_code", "retrieve_track_data")

  if (taskUpdate.error) throw new Error(taskUpdate.error.message)

  const jobUpdate = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({ status: "completed", error_message: null, finished_at: now, updated_at: now })
    .eq("id", jobResult.data.id)

  if (jobUpdate.error) throw new Error(jobUpdate.error.message)
  return { status: "completed" }
}

export async function markCyaniteAnalysisFailed(libraryTrackId: string, message: string) {
  const job = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .select("id, task_id")
    .eq("cyanite_library_track_id", libraryTrackId)
    .maybeSingle()

  if (job.error || !job.data) return
  await markFailed(job.data.id, job.data.task_id, sanitizeProviderError(message))
}

async function markFailed(jobId: string, taskId: string, error: string): Promise<AnalysisRefreshResult> {
  const now = new Date().toISOString()
  await Promise.all([
    supabaseAdmin
      .from("cyanite_analysis_jobs")
      .update({ status: "failed", error_message: error, finished_at: now, updated_at: now })
      .eq("id", jobId)
      .neq("status", "completed"),
    supabaseAdmin
      .from("release_tasks")
      .update({ status: "pending", completed_at: null, updated_at: now })
      .eq("id", taskId)
      .eq("task_code", "retrieve_track_data"),
  ])
  return { status: "failed", error }
}

function sanitizeProviderError(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim()
  return normalized ? normalized.slice(0, 300) : "Cyanite analysis failed."
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
