import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

const TRACK_STATUS_QUERY = /* GraphQL */ `
  query CyaniteTrackStatus($id: ID!) {
    libraryTrack(id: $id) {
      __typename
      ... on LibraryTrack {
        id
        title
        externalId
        customTags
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
              moodTags
              genreTags
              advancedGenreTags
              advancedInstrumentTags
              energyLevel
              valence
              arousal
              timeSignature
              transformerCaption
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

export async function GET(request: NextRequest) {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN
  const libraryTrackId = request.nextUrl.searchParams.get("id")

  if (!accessToken) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Missing CYANITE_ACCESS_TOKEN environment variable.",
          },
        ],
      },
      { status: 500 }
    )
  }

  if (!libraryTrackId) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Missing library track id. Use /api/cyanite/track-status?id=<libraryTrackId>.",
          },
        ],
      },
      { status: 400 }
    )
  }

  console.log("Cyanite track status: requesting library track", {
    libraryTrackId,
  })

  try {
    const response = await fetch(CYANITE_GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: TRACK_STATUS_QUERY,
        variables: {
          id: libraryTrackId,
        },
      }),
    })

    const result = await response.json().catch(() => null)
    const trackResult = result?.data?.libraryTrack
    const analysisResult = trackResult?.audioAnalysisV7

    console.log("Cyanite track status: raw GraphQL response", {
      libraryTrackId,
      response: result,
    })

    console.log("Cyanite track status: response received", {
      libraryTrackId,
      httpStatus: response.status,
      resultType: typeof trackResult?.__typename === "string" ? trackResult.__typename : null,
      analysisStatus: typeof analysisResult?.__typename === "string" ? analysisResult.__typename : null,
      graphQLErrorCount: Array.isArray(result?.errors) ? result.errors.length : 0,
    })

    return NextResponse.json(result, { status: response.status })
  } catch (error) {
    console.error("Cyanite track status: request failed", {
      libraryTrackId,
      error: error instanceof Error ? error.message : "Unknown error",
    })

    return NextResponse.json(
      {
        errors: [
          {
            message: error instanceof Error ? error.message : "Unable to fetch Cyanite track status.",
          },
        ],
      },
      { status: 500 }
    )
  }
}
