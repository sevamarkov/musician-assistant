import "server-only"

import crypto from "node:crypto"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { mapCyaniteAnalysisToTrackAnalysis } from "@/lib/track-analysis"
import {
  TRACK_ANALYSIS_NORMALIZATION_VERSION,
  getNormalizationAction,
} from "@/lib/track-analysis-normalization"
import { selectTrackAnalysisHighlights } from "@/lib/track-analysis-semantic"
import { enrichCyanitePlaylistMatches } from "@/lib/cyanite-playlist-matching"
import { CyaniteAudioAnalysisV7Result, Json, TrackAnalysisUpsert } from "@/types/track-analysis"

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
    .select("id, release_id, task_id, user_id, status, result_hash, updated_at")
    .eq("cyanite_library_track_id", libraryTrackId)
    .maybeSingle()

  if (jobResult.error || !jobResult.data) {
    throw new Error(jobResult.error?.message ?? "Cyanite analysis job was not found.")
  }

  const action = getNormalizationAction(jobResult.data.status, jobResult.data.updated_at)
  if (action === "done") return { status: "completed" }
  if (action === "finalize") {
    return completeNormalizedAnalysis(jobResult.data)
  }
  if (action === "normalize" || action === "wait") {
    return processStoredCyanitePayload(jobResult.data)
  }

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

  const rawResult = analysis.result as CyaniteAudioAnalysisV7Result
  const payloadHash = hashPayload(rawResult)
  await storeRestrictedPayload({
    jobId: jobResult.data.id,
    releaseId: jobResult.data.release_id,
    userId: jobResult.data.user_id,
    libraryTrackId,
    payloadHash,
    rawResult,
  })

  const receivedAt = new Date().toISOString()
  const received = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({
      status: "cyanite_received",
      result_hash: payloadHash,
      error_message: null,
      updated_at: receivedAt,
    })
    .eq("id", jobResult.data.id)
    .in("status", ["processing", "failed", "cyanite_received"])
    .select("id, release_id, task_id, user_id, status, result_hash, updated_at")
    .maybeSingle()

  if (received.error) throw new Error(received.error.message)
  return processStoredCyanitePayload(received.data ?? { ...jobResult.data, status: "cyanite_received", result_hash: payloadHash })
}

export async function markCyaniteAnalysisFailed(libraryTrackId: string, message: string) {
  const job = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .select("id, task_id, status")
    .eq("cyanite_library_track_id", libraryTrackId)
    .maybeSingle()

  if (job.error || !job.data) return
  if (job.data.status !== "uploading" && job.data.status !== "processing") return
  await markFailed(job.data.id, job.data.task_id, sanitizeProviderError(message))
}

async function markFailed(jobId: string, taskId: string, error: string): Promise<AnalysisRefreshResult> {
  const now = new Date().toISOString()
  const failedJob = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({ status: "failed", error_message: error, finished_at: now, updated_at: now })
    .eq("id", jobId)
    .in("status", ["uploading", "processing"])
    .select("id")
    .maybeSingle()

  if (failedJob.data) {
    await supabaseAdmin
      .from("release_tasks")
      .update({ status: "pending", completed_at: null, updated_at: now })
      .eq("id", taskId)
      .eq("task_code", "retrieve_track_data")
  }
  return { status: "failed", error }
}

function sanitizeProviderError(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim()
  return normalized ? normalized.slice(0, 300) : "Cyanite analysis failed."
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

type NormalizationJob = {
  id: string
  release_id: string
  task_id: string
  user_id: string
  status: string
  result_hash?: string | null
  updated_at?: string | null
}

async function processStoredCyanitePayload(job: NormalizationJob): Promise<AnalysisRefreshResult> {
  if (job.status === "normalizing" && getNormalizationAction(job.status, job.updated_at) === "wait") {
    return { status: "processing" }
  }

  if (job.status === "normalizing") {
    await supabaseAdmin
      .from("cyanite_analysis_jobs")
      .update({ status: "cyanite_received", updated_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("status", "normalizing")
  }

  const claimedAt = new Date().toISOString()
  const claim = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({ status: "normalizing", error_message: null, updated_at: claimedAt })
    .eq("id", job.id)
    .eq("status", "cyanite_received")
    .select("id")
    .maybeSingle()

  if (claim.error) throw new Error(claim.error.message)
  if (!claim.data) return { status: "processing" }

  try {
    const stored = await supabaseAdmin
      .from("cyanite_analysis_payloads")
      .select("raw_payload, payload_hash")
      .eq("job_id", job.id)
      .maybeSingle()

    if (stored.error || !stored.data || !isRecord(stored.data.raw_payload)) {
      throw new Error(stored.error?.message ?? "Restricted Cyanite payload is unavailable.")
    }

    await supabaseAdmin
      .from("cyanite_analysis_payloads")
      .update({ processing_status: "normalizing", processing_error: null, updated_at: claimedAt })
      .eq("job_id", job.id)

    const mapped = mapCyaniteAnalysisToTrackAnalysis(
      job.release_id,
      stored.data.raw_payload as CyaniteAudioAnalysisV7Result,
      undefined
    )
    const semantic = await selectTrackAnalysisHighlights({
      genres: mapped.genre_tags ?? [],
      moods: [...(mapped.mood_tags ?? []), ...(mapped.mood_advanced_tags ?? [])],
      characters: mapped.character_tags ?? [],
    })
    const normalized: TrackAnalysisUpsert = {
      ...mapped,
      cyanite_library_track_id: await getLibraryTrackId(job.id),
      semantic_highlights: semantic.highlights as Json | null,
      normalization_source: semantic.source,
      normalization_version: TRACK_ANALYSIS_NORMALIZATION_VERSION,
    }

    const saved = await supabaseAdmin
      .from("track_analysis")
      .upsert(normalized, { onConflict: "release_id" })
      .select("id")
      .single()
    if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Could not persist normalized track analysis.")

    const normalizedAt = new Date().toISOString()
    const [payloadUpdate, jobUpdate] = await Promise.all([
      supabaseAdmin
        .from("cyanite_analysis_payloads")
        .update({
          processing_status: "normalized",
          processing_error: semantic.error,
          updated_at: normalizedAt,
        })
        .eq("job_id", job.id),
      supabaseAdmin
        .from("cyanite_analysis_jobs")
        .update({
          status: "normalized",
          normalization_version: TRACK_ANALYSIS_NORMALIZATION_VERSION,
          normalization_source: semantic.source,
          error_message: semantic.error,
          updated_at: normalizedAt,
        })
        .eq("id", job.id)
        .eq("status", "normalizing"),
    ])
    if (payloadUpdate.error || jobUpdate.error) {
      throw new Error(payloadUpdate.error?.message ?? jobUpdate.error?.message ?? "Could not save normalization state.")
    }

    return completeNormalizedAnalysis(job)
  } catch (error) {
    const message = sanitizeProviderError(error instanceof Error ? error.message : "Track analysis normalization failed.")
    const failedAt = new Date().toISOString()
    await Promise.all([
      supabaseAdmin
        .from("cyanite_analysis_payloads")
        .update({ processing_status: "failed", processing_error: message, updated_at: failedAt })
        .eq("job_id", job.id),
      supabaseAdmin
        .from("cyanite_analysis_jobs")
        .update({ status: "cyanite_received", error_message: message, updated_at: failedAt })
        .eq("id", job.id)
        .eq("status", "normalizing"),
    ])
    return { status: "processing", error: message }
  }
}

async function completeNormalizedAnalysis(job: NormalizationJob): Promise<AnalysisRefreshResult> {
  const now = new Date().toISOString()
  const taskUpdate = await supabaseAdmin
    .from("release_tasks")
    .update({ status: "completed", completed_at: now, updated_at: now })
    .eq("id", job.task_id)
    .eq("release_id", job.release_id)
    .eq("user_id", job.user_id)
    .eq("task_code", "retrieve_track_data")

  if (taskUpdate.error) throw new Error(taskUpdate.error.message)

  const jobUpdate = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .update({ status: "completed", error_message: null, finished_at: now, updated_at: now })
    .eq("id", job.id)
    .eq("status", "normalized")

  if (jobUpdate.error) throw new Error(jobUpdate.error.message)

  try {
    await enrichCyanitePlaylistMatches({
      releaseId: job.release_id,
      libraryTrackId: await getLibraryTrackId(job.id),
    })
  } catch (error) {
    console.error("Playlist Matching enrichment failed after Track Data completion", {
      releaseId: job.release_id,
      error: error instanceof Error ? error.message : "Unknown error",
    })
  }

  return { status: "completed" }
}

async function storeRestrictedPayload(input: {
  jobId: string
  releaseId: string
  userId: string
  libraryTrackId: string
  payloadHash: string
  rawResult: CyaniteAudioAnalysisV7Result
}) {
  const existing = await supabaseAdmin
    .from("cyanite_analysis_payloads")
    .select("payload_hash")
    .eq("release_id", input.releaseId)
    .maybeSingle()
  if (existing.error) throw new Error(existing.error.message)
  if (existing.data?.payload_hash === input.payloadHash) return

  const saved = await supabaseAdmin
    .from("cyanite_analysis_payloads")
    .upsert({
      job_id: input.jobId,
      release_id: input.releaseId,
      user_id: input.userId,
      cyanite_library_track_id: input.libraryTrackId,
      payload_hash: input.payloadHash,
      raw_payload: input.rawResult as Json,
      processing_status: "received",
      processing_error: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "release_id" })
  if (saved.error) throw new Error(saved.error.message)
}

async function getLibraryTrackId(jobId: string): Promise<string | null> {
  const result = await supabaseAdmin
    .from("cyanite_analysis_jobs")
    .select("cyanite_library_track_id")
    .eq("id", jobId)
    .maybeSingle()
  if (result.error) throw new Error(result.error.message)
  return typeof result.data?.cyanite_library_track_id === "string"
    ? result.data.cyanite_library_track_id
    : null
}

function hashPayload(value: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")
}
