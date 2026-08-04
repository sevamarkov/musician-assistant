export type PlaylistMatchingStatus =
  | "not_requested"
  | "processing"
  | "completed"
  | "no_matches"
  | "unavailable"
  | "retryable_failure"

export type PlaylistMatchRecord = {
  id: string | null
  name: string | null
  description: string | null
  url: string | null
  cursor: string | null
}

export type ParsedPlaylistMatchingResult = {
  status: "completed" | "no_matches" | "unavailable" | "retryable_failure"
  matches: PlaylistMatchRecord[]
  errorCode: string | null
  errorMessage: string | null
}

export const MAX_PLAYLIST_MATCHING_ATTEMPTS = 3

export function parsePlaylistMatchingResponse(
  payload: unknown,
  responseOk = true
): ParsedPlaylistMatchingResult {
  if (!isRecord(payload)) {
    return retryableFailure("invalid_response", "Playlist matching returned an invalid response.")
  }

  const graphErrors = Array.isArray(payload.errors)
    ? payload.errors.flatMap((error) => isRecord(error) && typeof error.message === "string" ? [error.message] : [])
    : []

  if (!responseOk || graphErrors.length) {
    return retryableFailure("request_failed", graphErrors[0] ?? "Playlist matching is temporarily unavailable.")
  }

  const data = isRecord(payload.data) ? payload.data : null
  const matching = data && isRecord(data.playlistMatching) ? data.playlistMatching : null
  if (!matching) {
    return retryableFailure("missing_result", "Playlist matching returned no result.")
  }

  if (matching.__typename === "PlaylistMatchingConnection") {
    const matches = extractPlaylistMatches(matching.edges)
    return {
      status: matches.length ? "completed" : "no_matches",
      matches,
      errorCode: null,
      errorMessage: null,
    }
  }

  if (matching.__typename === "PlaylistMatchingError") {
    const providerCode = typeof matching.code === "string" ? matching.code : "unknown"
    const normalizedCode = providerCode.replace(/[_\s-]/g, "").toLowerCase()
    const safeMessage = typeof matching.message === "string" ? sanitizeMessage(matching.message) : null

    if (normalizedCode === "noteligible" || normalizedCode === "invalidargument") {
      return {
        status: "unavailable",
        matches: [],
        errorCode: providerCode,
        errorMessage: safeMessage,
      }
    }

    return retryableFailure(
      normalizedCode === "matchingfailed" ? "matchingFailed" : providerCode,
      safeMessage ?? "Playlist matching could not be completed."
    )
  }

  return retryableFailure("unexpected_result", "Playlist matching returned an unexpected result.")
}

export function canClaimPlaylistMatching(input: {
  status: PlaylistMatchingStatus
  attemptCount: number
  requestedAt?: string | null
  nextRetryAt?: string | null
  explicitRetry?: boolean
  now?: number
}): boolean {
  const now = input.now ?? Date.now()
  if (input.status === "completed" || input.status === "no_matches" || input.status === "unavailable") return false
  if (input.attemptCount >= MAX_PLAYLIST_MATCHING_ATTEMPTS) return false
  if (input.status === "not_requested") return true

  if (input.status === "processing") {
    const requestedAt = input.requestedAt ? new Date(input.requestedAt).getTime() : Number.NaN
    return !Number.isFinite(requestedAt) || now - requestedAt > 2 * 60 * 1000
  }

  if (input.status === "retryable_failure") {
    if (input.explicitRetry) return true
    const nextRetryAt = input.nextRetryAt ? new Date(input.nextRetryAt).getTime() : Number.NaN
    return !Number.isFinite(nextRetryAt) || nextRetryAt <= now
  }

  return false
}

export function playlistRetryDelayMs(attemptCount: number): number {
  return Math.min(15 * 60_000, Math.max(1, attemptCount) * 60_000)
}

function extractPlaylistMatches(value: unknown): PlaylistMatchRecord[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((edge) => {
    if (!isRecord(edge) || !isRecord(edge.node)) return []

    return [{
      id: stringOrNull(edge.node.id),
      name: stringOrNull(edge.node.name),
      description: stringOrNull(edge.node.description),
      url: safeExternalUrl(edge.node.url),
      cursor: stringOrNull(edge.cursor),
    }]
  })
}

function retryableFailure(errorCode: string, errorMessage: string): ParsedPlaylistMatchingResult {
  return {
    status: "retryable_failure",
    matches: [],
    errorCode,
    errorMessage: sanitizeMessage(errorMessage),
  }
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function safeExternalUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null
  } catch {
    return null
  }
}

function sanitizeMessage(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 300)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
