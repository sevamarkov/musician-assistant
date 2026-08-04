import assert from "node:assert/strict"
import test from "node:test"
import {
  canClaimPlaylistMatching,
  parsePlaylistMatchingResponse,
} from "../lib/cyanite-playlist-matching-core.ts"

const matchesPayload = {
  data: {
    playlistMatching: {
      __typename: "PlaylistMatchingConnection",
      edges: [
        {
          cursor: "cursor-1",
          node: {
            id: "playlist-1",
            name: "Night Drive",
            description: "Electronic tracks for late-night driving.",
            url: "https://open.spotify.com/playlist/playlist-1",
          },
        },
      ],
    },
  },
}

test("parses and preserves useful playlist match fields", () => {
  assert.deepEqual(parsePlaylistMatchingResponse(matchesPayload), {
    status: "completed",
    matches: [{
      id: "playlist-1",
      name: "Night Drive",
      description: "Electronic tracks for late-night driving.",
      url: "https://open.spotify.com/playlist/playlist-1",
      cursor: "cursor-1",
    }],
    errorCode: null,
    errorMessage: null,
  })
})

test("distinguishes a successful zero-match response", () => {
  assert.equal(parsePlaylistMatchingResponse({
    data: {
      playlistMatching: {
        __typename: "PlaylistMatchingConnection",
        edges: [],
      },
    },
  }).status, "no_matches")
})

test("treats notEligible and invalidArgument as unavailable", () => {
  for (const code of ["notEligible", "invalidArgument"]) {
    const parsed = parsePlaylistMatchingResponse({
      data: {
        playlistMatching: {
          __typename: "PlaylistMatchingError",
          code,
          message: "Provider detail",
        },
      },
    })
    assert.equal(parsed.status, "unavailable")
    assert.equal(parsed.errorCode, code)
  }
})

test("treats matchingFailed and transport errors as retryable", () => {
  assert.equal(parsePlaylistMatchingResponse({
    data: {
      playlistMatching: {
        __typename: "PlaylistMatchingError",
        code: "matchingFailed",
        message: "Try later",
      },
    },
  }).status, "retryable_failure")
  assert.equal(parsePlaylistMatchingResponse(null, false).status, "retryable_failure")
})

test("duplicate delivery does not reclaim a definitive result", () => {
  assert.equal(canClaimPlaylistMatching({ status: "completed", attemptCount: 1 }), false)
  assert.equal(canClaimPlaylistMatching({ status: "no_matches", attemptCount: 1 }), false)
  assert.equal(canClaimPlaylistMatching({ status: "unavailable", attemptCount: 1 }), false)
})

test("simultaneous recovery requests permit only the first fresh claim", () => {
  const now = Date.parse("2026-07-24T10:00:00.000Z")
  assert.equal(canClaimPlaylistMatching({
    status: "not_requested",
    attemptCount: 0,
    now,
  }), true)
  assert.equal(canClaimPlaylistMatching({
    status: "processing",
    attemptCount: 1,
    requestedAt: "2026-07-24T09:59:59.000Z",
    now,
  }), false)
})

test("a completed legacy track with unrequested matches is recoverable without audio analysis", () => {
  assert.equal(canClaimPlaylistMatching({
    status: "not_requested",
    attemptCount: 0,
  }), true)
})

test("transient failures retry within bounds and stale processing can recover", () => {
  const now = Date.parse("2026-07-24T10:00:00.000Z")
  assert.equal(canClaimPlaylistMatching({
    status: "retryable_failure",
    attemptCount: 1,
    nextRetryAt: "2026-07-24T09:59:00.000Z",
    now,
  }), true)
  assert.equal(canClaimPlaylistMatching({
    status: "processing",
    attemptCount: 1,
    requestedAt: "2026-07-24T09:55:00.000Z",
    now,
  }), true)
  assert.equal(canClaimPlaylistMatching({
    status: "retryable_failure",
    attemptCount: 3,
    explicitRetry: true,
    now,
  }), false)
})
