import "server-only"

import { supabaseAdmin } from "@/lib/supabase-admin"
import {
  MAX_PLAYLIST_MATCHING_ATTEMPTS,
  PlaylistMatchingStatus,
  canClaimPlaylistMatching,
  parsePlaylistMatchingResponse,
  playlistRetryDelayMs,
} from "@/lib/cyanite-playlist-matching-core"
import { Json } from "@/types/track-analysis"

const DEFAULT_CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"
const REQUEST_TIMEOUT_MS = 15_000

export const PLAYLIST_MATCHING_QUERY = /* GraphQL */ `
  query ReleaseBudPlaylistMatching($trackId: ID!, $first: Int!) {
    playlistMatching(
      reference: { library: { trackId: $trackId } }
      first: $first
    ) {
      __typename
      ... on PlaylistMatchingError {
        code
        message
      }
      ... on PlaylistMatchingConnection {
        edges {
          cursor
          node {
            id
            name
            description
            url
          }
        }
      }
    }
  }
`

type PlaylistMatchingRow = {
  id: string
  release_id: string
  cyanite_library_track_id: string | null
  playlist_matches: Json | null
  playlist_matching_status: PlaylistMatchingStatus
  playlist_matching_attempt_count: number
  playlist_matching_requested_at: string | null
  playlist_matching_completed_at: string | null
  playlist_matching_next_retry_at: string | null
  playlist_matching_error_code: string | null
  playlist_matching_error_message: string | null
}

export type PlaylistMatchingRunResult = {
  status: PlaylistMatchingStatus
  playlistMatches: Json | null
  claimed: boolean
  attemptCount: number
  errorCode: string | null
  errorMessage: string | null
}

export async function enrichCyanitePlaylistMatches(input: {
  releaseId: string
  libraryTrackId?: string | null
  explicitRetry?: boolean
  fetcher?: typeof fetch
}): Promise<PlaylistMatchingRunResult> {
  const row = await loadPlaylistMatchingRow(input.releaseId)
  if (!row) throw new Error("Track analysis was not found.")

  const libraryTrackId = input.libraryTrackId ?? row.cyanite_library_track_id
  if (!libraryTrackId || (row.cyanite_library_track_id && row.cyanite_library_track_id !== libraryTrackId)) {
    return persistUnavailable(row, "missing_track_id", "Playlist matching is unavailable for this track.")
  }

  if (!canClaimPlaylistMatching({
    status: row.playlist_matching_status,
    attemptCount: row.playlist_matching_attempt_count,
    requestedAt: row.playlist_matching_requested_at,
    nextRetryAt: row.playlist_matching_next_retry_at,
    explicitRetry: input.explicitRetry,
  })) {
    return toRunResult(row, false)
  }

  const requestedAt = new Date().toISOString()
  const nextAttempt = row.playlist_matching_attempt_count + 1
  const claim = await supabaseAdmin
    .from("track_analysis")
    .update({
      playlist_matching_status: "processing",
      playlist_matching_attempt_count: nextAttempt,
      playlist_matching_requested_at: requestedAt,
      playlist_matching_next_retry_at: null,
      playlist_matching_error_code: null,
      playlist_matching_error_message: null,
      updated_at: requestedAt,
    })
    .eq("id", row.id)
    .eq("playlist_matching_status", row.playlist_matching_status)
    .eq("playlist_matching_attempt_count", row.playlist_matching_attempt_count)
    .select("*")
    .maybeSingle()

  if (claim.error) throw new Error(claim.error.message)
  if (!claim.data) {
    const current = await loadPlaylistMatchingRow(input.releaseId)
    if (!current) throw new Error("Track analysis was not found after claim.")
    return toRunResult(current, false)
  }

  const accessToken = process.env.CYANITE_ACCESS_TOKEN
  if (!accessToken) {
    return persistRetryableFailure(
      claim.data as PlaylistMatchingRow,
      "not_configured",
      "Playlist matching is temporarily unavailable."
    )
  }

  const fetcher = input.fetcher ?? fetch
  let parsed
  try {
    const response = await fetcher(process.env.CYANITE_GRAPHQL_URL || DEFAULT_CYANITE_GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: PLAYLIST_MATCHING_QUERY,
        variables: { trackId: libraryTrackId, first: 10 },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const payload = await response.json().catch(() => null)
    parsed = parsePlaylistMatchingResponse(payload, response.ok)
  } catch {
    parsed = parsePlaylistMatchingResponse(null, false)
  }

  const completedAt = new Date().toISOString()
  const playlistMatches = parsed.status === "completed" || parsed.status === "no_matches"
    ? {
        version: 1,
        resultType: parsed.status,
        playlists: parsed.matches,
      } satisfies Json
    : null
  const nextRetryAt = parsed.status === "retryable_failure" && nextAttempt < MAX_PLAYLIST_MATCHING_ATTEMPTS
    ? new Date(Date.now() + playlistRetryDelayMs(nextAttempt)).toISOString()
    : null

  const saved = await supabaseAdmin
    .from("track_analysis")
    .update({
      playlist_matches: playlistMatches,
      playlist_matching_status: parsed.status,
      playlist_matching_completed_at: parsed.status === "retryable_failure" ? null : completedAt,
      playlist_matching_next_retry_at: nextRetryAt,
      playlist_matching_error_code: parsed.errorCode,
      playlist_matching_error_message: parsed.errorMessage,
      updated_at: completedAt,
    })
    .eq("id", row.id)
    .eq("playlist_matching_status", "processing")
    .eq("playlist_matching_attempt_count", nextAttempt)
    .select("*")
    .single()

  if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Could not save Playlist Matching result.")
  return toRunResult(saved.data as PlaylistMatchingRow, true)
}

async function loadPlaylistMatchingRow(releaseId: string): Promise<PlaylistMatchingRow | null> {
  const result = await supabaseAdmin
    .from("track_analysis")
    .select("id, release_id, cyanite_library_track_id, playlist_matches, playlist_matching_status, playlist_matching_attempt_count, playlist_matching_requested_at, playlist_matching_completed_at, playlist_matching_next_retry_at, playlist_matching_error_code, playlist_matching_error_message")
    .eq("release_id", releaseId)
    .maybeSingle()
  if (result.error) throw new Error(result.error.message)
  return result.data as PlaylistMatchingRow | null
}

async function persistUnavailable(
  row: PlaylistMatchingRow,
  code: string,
  message: string
): Promise<PlaylistMatchingRunResult> {
  const now = new Date().toISOString()
  const saved = await supabaseAdmin
    .from("track_analysis")
    .update({
      playlist_matching_status: "unavailable",
      playlist_matching_completed_at: now,
      playlist_matching_error_code: code,
      playlist_matching_error_message: message,
      updated_at: now,
    })
    .eq("id", row.id)
    .select("*")
    .single()
  if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Could not save Playlist Matching state.")
  return toRunResult(saved.data as PlaylistMatchingRow, false)
}

async function persistRetryableFailure(
  row: PlaylistMatchingRow,
  code: string,
  message: string
): Promise<PlaylistMatchingRunResult> {
  const now = new Date().toISOString()
  const attemptCount = row.playlist_matching_attempt_count
  const nextRetryAt = attemptCount < MAX_PLAYLIST_MATCHING_ATTEMPTS
    ? new Date(Date.now() + playlistRetryDelayMs(attemptCount)).toISOString()
    : null
  const saved = await supabaseAdmin
    .from("track_analysis")
    .update({
      playlist_matching_status: "retryable_failure",
      playlist_matching_next_retry_at: nextRetryAt,
      playlist_matching_error_code: code,
      playlist_matching_error_message: message,
      updated_at: now,
    })
    .eq("id", row.id)
    .eq("playlist_matching_status", "processing")
    .select("*")
    .single()
  if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Could not save Playlist Matching failure.")
  return toRunResult(saved.data as PlaylistMatchingRow, true)
}

function toRunResult(row: PlaylistMatchingRow, claimed: boolean): PlaylistMatchingRunResult {
  return {
    status: row.playlist_matching_status,
    playlistMatches: row.playlist_matches,
    claimed,
    attemptCount: row.playlist_matching_attempt_count,
    errorCode: row.playlist_matching_error_code,
    errorMessage: row.playlist_matching_error_message,
  }
}
