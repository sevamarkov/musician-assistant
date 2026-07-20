import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { runLyricsExtraction } from "@/lib/lyrics-extraction"
import { saveTrackAnalysisWithClient } from "@/lib/track-analysis"
import { CyaniteAudioAnalysisV7Result, Json, TrackAnalysis } from "@/types/track-analysis"

export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

const SAVE_ANALYSIS_QUERY = /* GraphQL */ `
  query CyaniteAnalysisForPersistence($id: ID!) {
    libraryTrack(id: $id) {
      __typename
      ... on LibraryTrack {
        id
        externalId
        audioAnalysisV7 {
          __typename
          ... on AudioAnalysisV7Finished {
            result {
              bpmPrediction {
                value
                confidence
              }
              bpmRangeAdjusted
              keyPrediction {
                value
                confidence
              }
              timeSignature
              transformerCaption
              genreTags
              advancedGenreTags
              subgenreTags
              advancedSubgenreTags
              freeGenreTags
              moodTags
              moodAdvancedTags
              emotionalProfile
              emotionalDynamics
              energyLevel
              energyDynamics
              valence
              arousal
              characterTags
              movementTags
              musicalEraTag
              voiceTags
              voicePresenceProfile
              predominantVoiceGender
              voiceoverExists
              voiceoverDegree
              instrumentTags
              advancedInstrumentTags
              advancedInstrumentTagsExtended
              instrumentPresence {
                percussion
                synth
                piano
                acousticGuitar
                electricGuitar
                strings
                bass
                bassGuitar
                brassWoodwinds
              }
              advancedInstrumentPresence {
                percussion
                synth
                piano
                acousticGuitar
                electricGuitar
                strings
                bass
                bassGuitar
                brass
                woodwinds
              }
              advancedInstrumentPresenceExtended {
                acousticGuitar
                bass
                bassGuitar
                electricGuitar
                percussion
                piano
                synth
                strings
                brass
                woodwinds
                tuba
                frenchHorn
                oboe
                mandolin
                cello
                marimba
                vibraphone
                electricPiano
                electricOrgan
                harp
                ukulele
                harpsichord
                churchOrgan
                doubleBass
                xylophone
                glockenspiel
                electronicDrums
                drumKit
                accordion
                violin
                flute
                sax
                trumpet
                celeste
                pizzicato
                banjo
                clarinet
                bells
                steelDrums
                bongoConga
                africanPercussion
                tabla
                sitar
                taiko
                asianFlute
                asianStrings
                luteOud
              }
              segments {
                representativeSegmentIndex
                timestamps
                valence
                arousal
                advancedInstruments {
                  percussion
                  synth
                  piano
                  acousticGuitar
                  electricGuitar
                  strings
                  bass
                  bassGuitar
                  woodwinds
                  brass
                }
              }
            }
          }
          ... on AudioAnalysisV7Failed {
            error {
              message
            }
          }
          ... on AudioAnalysisV7NotStarted {
            _
          }
          ... on AudioAnalysisV7Enqueued {
            _
          }
          ... on AudioAnalysisV7Processing {
            _
          }
          ... on AudioAnalysisV7NotAuthorized {
            message
          }
        }
      }
      ... on LibraryTrackNotFoundError {
        message
      }
    }
  }
`

const PLAYLIST_MATCHING_QUERY = /* GraphQL */ `
  query CyanitePlaylistMatchingForPersistence($trackId: ID!, $first: Int!) {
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

type CyaniteGraphQLError = {
  message?: unknown
}

export async function POST(request: NextRequest) {
  try {
    return await saveAnalysis(request)
  } catch (error) {
    console.error("Cyanite save analysis: unhandled server error", {
      error: error instanceof Error ? error.message : "Unknown error",
      stack: error instanceof Error ? error.stack : null,
    })

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to save Cyanite analysis.",
      },
      { status: 500 }
    )
  }
}

async function saveAnalysis(request: NextRequest) {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN

  if (!accessToken) {
    return NextResponse.json(
      { success: false, error: "Missing CYANITE_ACCESS_TOKEN environment variable." },
      { status: 500 }
    )
  }

  const body = await request.json().catch(() => null)
  const libraryTrackId = typeof body?.libraryTrackId === "string" ? body.libraryTrackId : ""

  console.log("Cyanite save analysis: libraryTrackId received", {
    libraryTrackId: libraryTrackId || null,
  })

  if (!libraryTrackId) {
    return NextResponse.json(
      { success: false, error: "Missing libraryTrackId." },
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

  console.log("Cyanite save analysis: auth check complete", {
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

  console.log("Cyanite save analysis: fetching library track", {
    libraryTrackId,
    userId: user.id,
  })

  const cyaniteResponse = await fetch(CYANITE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: SAVE_ANALYSIS_QUERY,
      variables: {
        id: libraryTrackId,
      },
    }),
  })

  const cyaniteResult = await cyaniteResponse.json().catch(() => null)
  const graphQLErrors = Array.isArray(cyaniteResult?.errors)
    ? cyaniteResult.errors as CyaniteGraphQLError[]
    : []

  console.log("Cyanite save analysis: raw GraphQL response", {
    libraryTrackId,
    response: cyaniteResult,
  })

  if (!cyaniteResponse.ok || graphQLErrors.length > 0) {
    const errorMessage = graphQLErrors
      .map((error) => typeof error.message === "string" ? error.message : null)
      .filter(Boolean)
      .join("; ") || `Cyanite GraphQL request failed with status ${cyaniteResponse.status}.`

    console.error("Cyanite save analysis: Cyanite request failed", {
      libraryTrackId,
      httpStatus: cyaniteResponse.status,
      error: errorMessage,
    })

    return NextResponse.json(
      { success: false, error: errorMessage, cyanite: cyaniteResult },
      { status: cyaniteResponse.ok ? 502 : cyaniteResponse.status }
    )
  }

  const libraryTrack = cyaniteResult?.data?.libraryTrack
  const libraryTrackTypename = isRecord(libraryTrack) && typeof libraryTrack.__typename === "string"
    ? libraryTrack.__typename
    : null

  console.log("Cyanite save analysis: library track response typename", {
    requestedLibraryTrackId: libraryTrackId,
    typename: libraryTrackTypename,
  })

  if (!isRecord(libraryTrack) || libraryTrack.__typename !== "LibraryTrack") {
    const message = typeof libraryTrack?.message === "string"
      ? libraryTrack.message
      : "Cyanite library track was not found."

    return NextResponse.json(
      {
        success: false,
        error: message,
        resultType: isRecord(libraryTrack) && typeof libraryTrack.__typename === "string"
          ? libraryTrack.__typename
          : null,
      },
      { status: 404 }
    )
  }

  const cyaniteLibraryTrackId = typeof libraryTrack.id === "string" ? libraryTrack.id : libraryTrackId
  const releaseId = typeof libraryTrack.externalId === "string" ? libraryTrack.externalId : ""

  console.log("Cyanite save analysis: release externalId resolved", {
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId: releaseId || null,
  })

  if (!releaseId) {
    return NextResponse.json(
      {
        success: false,
        error: "Cyanite Library Track does not have an externalId release id.",
        libraryTrackId: cyaniteLibraryTrackId,
      },
      { status: 400 }
    )
  }

  const analysis = libraryTrack.audioAnalysisV7
  const analysisStatus = isRecord(analysis) && typeof analysis.__typename === "string"
    ? analysis.__typename
    : null

  console.log("Cyanite save analysis: analysis typename resolved", {
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    analysisStatus,
  })

  if (!isRecord(analysis) || analysis.__typename !== "AudioAnalysisV7Finished") {
    console.log("Cyanite save analysis: analysis is not finished", {
      libraryTrackId: cyaniteLibraryTrackId,
      releaseId,
      analysisStatus,
    })

    return NextResponse.json(
      {
        success: false,
        error: "Cyanite AudioAnalysisV7 is not finished yet.",
        libraryTrackId: cyaniteLibraryTrackId,
        releaseId,
        analysisStatus,
      },
      { status: 409 }
    )
  }

  if (!isRecord(analysis.result)) {
    return NextResponse.json(
      {
        success: false,
        error: "Cyanite AudioAnalysisV7Finished did not include a result.",
        libraryTrackId: cyaniteLibraryTrackId,
        releaseId,
      },
      { status: 502 }
    )
  }

  console.log("Cyanite save analysis: validating release ownership", {
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    userId: user.id,
  })

  const { data: release, error: releaseError } = await supabase
    .from("releases")
    .select("id")
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  console.log("Cyanite save analysis: release ownership validation result", {
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    userId: user.id,
    releaseFound: Boolean(release),
    error: releaseError?.message ?? null,
  })

  if (releaseError) {
    console.error("Cyanite save analysis: release ownership validation failed", {
      libraryTrackId: cyaniteLibraryTrackId,
      releaseId,
      userId: user.id,
      error: releaseError.message,
    })

    return NextResponse.json(
      { success: false, error: releaseError.message },
      { status: 500 }
    )
  }

  if (!release) {
    return NextResponse.json(
      {
        success: false,
        error: "Release not found for the authenticated user.",
        libraryTrackId: cyaniteLibraryTrackId,
        releaseId,
      },
      { status: 404 }
    )
  }

  const savedTrackAnalysis = await saveTrackAnalysisWithClient(
    supabase,
    releaseId,
    analysis.result as CyaniteAudioAnalysisV7Result,
    cyaniteLibraryTrackId
  )

  console.log("Cyanite save analysis: saved track analysis", {
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    trackAnalysisId: savedTrackAnalysis.id,
  })

  const playlistSave = await fetchAndSavePlaylistMatches({
    accessToken,
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    supabase,
  })
  const lyricsSave = await runLyricsExtraction(playlistSave.trackAnalysis ?? savedTrackAnalysis)

  return NextResponse.json({
    success: true,
    libraryTrackId: cyaniteLibraryTrackId,
    releaseId,
    trackAnalysis: lyricsSave.trackAnalysis ?? playlistSave.trackAnalysis ?? savedTrackAnalysis,
    playlistMatches: playlistSave.playlistMatches,
    playlistMatchesError: playlistSave.error,
    lyricsError: lyricsSave.error,
  })
}

async function fetchAndSavePlaylistMatches({
  accessToken,
  libraryTrackId,
  releaseId,
  supabase,
}: {
  accessToken: string
  libraryTrackId: string
  releaseId: string
  supabase: ReturnType<typeof createServerClient>
}): Promise<{
  trackAnalysis: TrackAnalysis | null
  playlistMatches: Json | null
  error: string | null
}> {
  console.log("Cyanite save analysis: fetching playlist matches", {
    libraryTrackId,
    releaseId,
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
  const graphQLErrors = Array.isArray(result?.errors)
    ? result.errors as CyaniteGraphQLError[]
    : []
  const playlistMatching = result?.data?.playlistMatching
  const playlistResultType = typeof playlistMatching?.__typename === "string"
    ? playlistMatching.__typename
    : null
  const playlistErrorCode = typeof playlistMatching?.code === "string"
    ? playlistMatching.code
    : null
  const playlists = extractPlaylists(playlistMatching)
  const playlistMatches = toJsonOrNull({
    libraryTrackId,
    resultType: playlistResultType,
    errorCode: playlistErrorCode,
    message: typeof playlistMatching?.message === "string" ? playlistMatching.message : null,
    playlists,
  })

  console.log("Cyanite save analysis: playlist matching response summary", {
    libraryTrackId,
    releaseId,
    httpStatus: response.status,
    resultType: playlistResultType,
    errorCode: playlistErrorCode,
    playlistCount: playlists.length,
    graphQLErrorCount: graphQLErrors.length,
  })

  if (!response.ok || graphQLErrors.length > 0) {
    const errorMessage = graphQLErrors
      .map((error) => typeof error.message === "string" ? error.message : null)
      .filter(Boolean)
      .join("; ") || `Cyanite playlist matching failed with status ${response.status}.`

    console.error("Cyanite save analysis: playlist matching request failed", {
      libraryTrackId,
      releaseId,
      error: errorMessage,
    })

    return {
      trackAnalysis: null,
      playlistMatches,
      error: errorMessage,
    }
  }

  const { data, error } = await supabase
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

  console.log("Cyanite save analysis: playlist matches save completed", {
    libraryTrackId,
    releaseId,
    playlistCount: playlists.length,
    success: Boolean(data) && !error,
    trackAnalysisId: data && typeof (data as TrackAnalysis).id === "string" ? (data as TrackAnalysis).id : null,
    error: error?.message ?? null,
  })

  if (error) {
    return {
      trackAnalysis: null,
      playlistMatches,
      error: error.message,
    }
  }

  return {
    trackAnalysis: data as TrackAnalysis,
    playlistMatches,
    error: null,
  }
}

function extractPlaylists(playlistMatching: unknown) {
  if (!isRecord(playlistMatching) || !Array.isArray(playlistMatching.edges)) {
    return []
  }

  return playlistMatching.edges.flatMap((edge) => {
    if (!isRecord(edge) || !isRecord(edge.node)) {
      return []
    }

    return [{
      id: typeof edge.node.id === "string" ? edge.node.id : null,
      name: typeof edge.node.name === "string" ? edge.node.name : null,
      description: typeof edge.node.description === "string" ? edge.node.description : null,
      url: typeof edge.node.url === "string" ? edge.node.url : null,
    }]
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
