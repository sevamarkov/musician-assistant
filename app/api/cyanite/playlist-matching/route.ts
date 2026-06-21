import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { Json, TrackAnalysis } from "@/types/track-analysis"

export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

const PLAYLIST_MATCHING_QUERY = /* GraphQL */ `
  query CyanitePlaylistMatching($trackId: ID!, $first: Int!) {
    libraryTrack(id: $trackId) {
      __typename
      ... on LibraryTrack {
        id
        externalId
      }
      ... on LibraryTrackNotFoundError {
        message
      }
    }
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

export async function GET(request: NextRequest) {
  try {
    return await fetchAndSavePlaylistMatches(request)
  } catch (error) {
    console.error("Cyanite playlist matching: unhandled server error", {
      error: error instanceof Error ? error.message : "Unknown error",
      stack: error instanceof Error ? error.stack : null,
    })

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to fetch and save Cyanite playlist matches.",
      },
      { status: 500 }
    )
  }
}

async function fetchAndSavePlaylistMatches(request: NextRequest) {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN
  const libraryTrackId = request.nextUrl.searchParams.get("id")

  if (!libraryTrackId) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Missing library track id. Use /api/cyanite/playlist-matching?id=<libraryTrackId>.",
          },
        ],
      },
      { status: 400 }
    )
  }

  if (!accessToken) {
    return NextResponse.json(
      {
        success: false,
        error: "Missing CYANITE_ACCESS_TOKEN environment variable.",
      },
      { status: 500 }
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

  console.log("Cyanite playlist matching: auth check complete", {
    libraryTrackId,
    userFound: Boolean(user),
    userId: user?.id ?? null,
    authError: authError?.message ?? null,
  })

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: authError?.message ?? "Unauthorized" },
      { status: 401 }
    )
  }

  console.log("Cyanite playlist matching: requesting matches", {
    libraryTrackId,
    userId: user.id,
    first: 10,
  })

  const response = await fetch(CYANITE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: PLAYLIST_MATCHING_QUERY,
      variables: {
        trackId: libraryTrackId,
        first: 10,
      },
    }),
  })

  const result = await response.json().catch(() => null)
  const libraryTrack = result?.data?.libraryTrack
  const playlistMatching = result?.data?.playlistMatching
  const libraryTrackType = typeof libraryTrack?.__typename === "string"
    ? libraryTrack.__typename
    : null
  const resultType = typeof playlistMatching?.__typename === "string"
    ? playlistMatching.__typename
    : null
  const errorCode = typeof playlistMatching?.code === "string"
    ? playlistMatching.code
    : null
  const matchCount = Array.isArray(playlistMatching?.edges)
    ? playlistMatching.edges.length
    : null

  console.log("Cyanite playlist matching: raw GraphQL response", {
    libraryTrackId,
    response: result,
  })

  console.log("Cyanite playlist matching: response summary", {
    libraryTrackId,
    httpStatus: response.status,
    libraryTrackType,
    resultType,
    errorCode,
    notEligible: errorCode === "notEligible",
    matchCount,
    graphQLErrorCount: Array.isArray(result?.errors) ? result.errors.length : 0,
  })

  if (!response.ok || Array.isArray(result?.errors)) {
    return NextResponse.json(result, { status: response.status })
  }

  if (!isRecord(libraryTrack) || libraryTrack.__typename !== "LibraryTrack") {
    return NextResponse.json(
      {
        success: false,
        error: typeof libraryTrack?.message === "string"
          ? libraryTrack.message
          : "Cyanite library track was not found.",
        cyanite: result,
      },
      { status: 404 }
    )
  }

  const releaseId = typeof libraryTrack.externalId === "string" ? libraryTrack.externalId : ""

  console.log("Cyanite playlist matching: release externalId resolved", {
    libraryTrackId,
    releaseId: releaseId || null,
  })

  if (!releaseId) {
    return NextResponse.json(
      {
        success: false,
        error: "Cyanite Library Track does not have an externalId release id.",
        libraryTrackId,
        cyanite: result,
      },
      { status: 400 }
    )
  }

  const { data: release, error: releaseError } = await supabase
    .from("releases")
    .select("id")
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  console.log("Cyanite playlist matching: release ownership validation result", {
    libraryTrackId,
    releaseId,
    userId: user.id,
    releaseFound: Boolean(release),
    error: releaseError?.message ?? null,
  })

  if (releaseError) {
    return NextResponse.json(
      { success: false, error: releaseError.message, cyanite: result },
      { status: 500 }
    )
  }

  if (!release) {
    return NextResponse.json(
      {
        success: false,
        error: "Release not found for the authenticated user.",
        libraryTrackId,
        releaseId,
        cyanite: result,
      },
      { status: 404 }
    )
  }

  const playlistMatches = toJsonOrNull(result)

  if (!playlistMatches) {
    return NextResponse.json(
      {
        success: false,
        error: "Cyanite playlist matching response could not be stored as JSON.",
        cyanite: result,
      },
      { status: 502 }
    )
  }

  const { data: trackAnalysis, error: upsertError } = await supabase
    .from("track_analysis")
    .upsert(
      {
        release_id: releaseId,
        playlist_matches: playlistMatches,
      },
      { onConflict: "release_id" }
    )
    .select("*")
    .single()

  console.log("Cyanite playlist matching: Supabase upsert completed", {
    libraryTrackId,
    releaseId,
    success: Boolean(trackAnalysis) && !upsertError,
    trackAnalysisId: trackAnalysis && typeof (trackAnalysis as TrackAnalysis).id === "string"
      ? (trackAnalysis as TrackAnalysis).id
      : null,
    error: upsertError?.message ?? null,
  })

  if (upsertError) {
    return NextResponse.json(
      { success: false, error: upsertError.message, cyanite: result },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    libraryTrackId,
    releaseId,
    trackAnalysis: trackAnalysis as TrackAnalysis,
    cyanite: result,
  })
}

function toJsonOrNull(value: unknown): Json | null {
  if (value === null || value === undefined) {
    return null
  }

  if (isJson(value)) {
    return value
  }

  return null
}

function isJson(value: unknown): value is Json {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return true
  }

  if (Array.isArray(value)) {
    return value.every(isJson)
  }

  if (typeof value === "object") {
    return Object.values(value).every(isJson)
  }

  return false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
