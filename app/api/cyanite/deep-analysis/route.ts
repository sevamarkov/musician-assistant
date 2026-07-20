import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { runLyricsExtraction } from "@/lib/lyrics-extraction"
import { saveTrackAnalysisWithClient } from "@/lib/track-analysis"
import { CyaniteAudioAnalysisV7Result } from "@/types/track-analysis"

export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

const DEEP_ANALYSIS_QUERY = /* GraphQL */ `
  query CyaniteDeepAnalysis($id: ID!) {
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
            message: "Missing library track id. Use /api/cyanite/deep-analysis?id=<libraryTrackId>.",
          },
        ],
      },
      { status: 400 }
    )
  }

  console.log("Cyanite deep analysis: requesting analysis", {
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
        query: DEEP_ANALYSIS_QUERY,
        variables: {
          id: libraryTrackId,
        },
      }),
    })

    const result = await response.json().catch(() => null)
    const trackResult = result?.data?.libraryTrack
    const analysisResult = trackResult?.audioAnalysisV7

    console.log("Cyanite deep analysis: raw GraphQL response", {
      libraryTrackId,
      response: result,
    })

    console.log("Cyanite deep analysis: response summary", {
      libraryTrackId,
      httpStatus: response.status,
      resultType: typeof trackResult?.__typename === "string" ? trackResult.__typename : null,
      analysisStatus: typeof analysisResult?.__typename === "string" ? analysisResult.__typename : null,
      graphQLErrorCount: Array.isArray(result?.errors) ? result.errors.length : 0,
    })

    await persistFinishedAnalysisIfPossible(request, libraryTrackId, trackResult, analysisResult)

    return NextResponse.json(result, { status: response.status })
  } catch (error) {
    console.error("Cyanite deep analysis: request failed", {
      libraryTrackId,
      error: error instanceof Error ? error.message : "Unknown error",
    })

    return NextResponse.json(
      {
        errors: [
          {
            message: error instanceof Error ? error.message : "Unable to fetch Cyanite deep analysis.",
          },
        ],
      },
      { status: 500 }
    )
  }
}

async function persistFinishedAnalysisIfPossible(
  request: NextRequest,
  libraryTrackId: string,
  trackResult: unknown,
  analysisResult: unknown
) {
  if (!isRecord(trackResult) || trackResult.__typename !== "LibraryTrack") {
    console.log("Cyanite deep analysis: skipping persistence because track was not found", {
      libraryTrackId,
    })
    return
  }

  if (!isRecord(analysisResult) || analysisResult.__typename !== "AudioAnalysisV7Finished") {
    console.log("Cyanite deep analysis: skipping persistence because analysis is not finished", {
      libraryTrackId,
      analysisStatus: isRecord(analysisResult) && typeof analysisResult.__typename === "string"
        ? analysisResult.__typename
        : null,
    })
    return
  }

  if (typeof trackResult.externalId !== "string" || !trackResult.externalId) {
    console.log("Cyanite deep analysis: skipping persistence because externalId is missing", {
      libraryTrackId,
    })
    return
  }

  if (!isRecord(analysisResult.result)) {
    console.log("Cyanite deep analysis: skipping persistence because result is missing", {
      libraryTrackId,
      releaseId: trackResult.externalId,
    })
    return
  }

  try {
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
      console.log("Cyanite deep analysis: skipping persistence because user is not authenticated", {
        libraryTrackId,
        releaseId: trackResult.externalId,
        error: authError?.message ?? null,
      })
      return
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id")
      .eq("id", trackResult.externalId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("Cyanite deep analysis: release ownership validation failed", {
        libraryTrackId,
        releaseId: trackResult.externalId,
        userId: user.id,
        error: releaseError.message,
      })
      return
    }

    if (!release) {
      console.warn("Cyanite deep analysis: skipping persistence because release is not owned by user", {
        libraryTrackId,
        releaseId: trackResult.externalId,
        userId: user.id,
      })
      return
    }

    const savedAnalysis = await saveTrackAnalysisWithClient(
      supabase,
      trackResult.externalId,
      analysisResult.result as CyaniteAudioAnalysisV7Result
    )
    await runLyricsExtraction(savedAnalysis)
  } catch (error) {
    console.error("Cyanite deep analysis: persistence failed", {
      libraryTrackId,
      releaseId: typeof trackResult.externalId === "string" ? trackResult.externalId : null,
      error: error instanceof Error ? error.message : "Unknown error",
    })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
