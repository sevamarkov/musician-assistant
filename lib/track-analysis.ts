import { supabase } from "@/lib/supabase"
import {
  CyaniteAudioAnalysisV7Result,
  Json,
  TrackAnalysis,
  TrackAnalysisUpsert,
} from "@/types/track-analysis"

type SupabaseLike = {
  auth: typeof supabase.auth
  from: typeof supabase.from
}

export async function getTrackAnalysis(releaseId: string): Promise<TrackAnalysis | null> {
  return getTrackAnalysisWithClient(supabase, releaseId)
}

export async function saveTrackAnalysis(
  releaseId: string,
  analysis: CyaniteAudioAnalysisV7Result,
  cyaniteLibraryTrackId?: string
): Promise<TrackAnalysis> {
  return saveTrackAnalysisWithClient(supabase, releaseId, analysis, cyaniteLibraryTrackId)
}

export async function getTrackAnalysisWithClient(
  client: SupabaseLike,
  releaseId: string
): Promise<TrackAnalysis | null> {
  console.log("Track analysis: loading persisted analysis", { releaseId })

  const { data, error } = await client
    .from("track_analysis")
    .select("*")
    .eq("release_id", releaseId)
    .maybeSingle()

  if (error) {
    console.error("Track analysis: load failed", {
      releaseId,
      error: error.message,
    })

    throw new Error(error.message)
  }

  return (data as TrackAnalysis | null) ?? null
}

export async function saveTrackAnalysisWithClient(
  client: SupabaseLike,
  releaseId: string,
  analysis: CyaniteAudioAnalysisV7Result,
  cyaniteLibraryTrackId?: string
): Promise<TrackAnalysis> {
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser()

  if (authError || !user) {
    throw new Error(authError?.message ?? "User is not authenticated.")
  }

  const payload = mapCyaniteAnalysisToTrackAnalysis(releaseId, analysis, cyaniteLibraryTrackId)

  console.log("Track analysis: saving Cyanite analysis", {
    releaseId,
    userId: user.id,
    cyaniteLibraryTrackId: payload.cyanite_library_track_id,
    bpm: payload.bpm,
    musicalKey: payload.musical_key,
    genreTagCount: payload.genre_tags?.length ?? 0,
    advancedInstrumentTagCount: payload.instrument_tags?.length ?? 0,
  })

  const { data, error } = await client
    .from("track_analysis")
    .upsert(payload, { onConflict: "release_id" })
    .select("*")
    .single()

  console.log("Track analysis: Supabase upsert completed", {
    releaseId,
    success: Boolean(data) && !error,
    trackAnalysisId: data && typeof (data as TrackAnalysis).id === "string" ? (data as TrackAnalysis).id : null,
    error: error?.message ?? null,
  })

  if (error) {
    console.error("Track analysis: save failed", {
      releaseId,
      error: error.message,
    })

    throw new Error(error.message)
  }

  console.log("Track analysis: saved Cyanite analysis", {
    releaseId,
    trackAnalysisId: (data as TrackAnalysis).id,
  })

  return data as TrackAnalysis
}

export function mapCyaniteAnalysisToTrackAnalysis(
  releaseId: string,
  analysis: CyaniteAudioAnalysisV7Result,
  cyaniteLibraryTrackId?: string
): TrackAnalysisUpsert {
  return {
    release_id: releaseId,
    cyanite_library_track_id: cyaniteLibraryTrackId ?? null,
    bpm: toNumberOrNull(analysis.bpmRangeAdjusted),
    musical_key: toStringOrNull(analysis.keyPrediction?.value),
    genre_tags: toStringArrayOrNull(analysis.genreTags),
    advanced_genre_tags: toStringArrayOrNull(analysis.advancedGenreTags),
    subgenre_tags: toStringArrayOrNull(analysis.subgenreTags),
    advanced_subgenre_tags: toStringArrayOrNull(analysis.advancedSubgenreTags),
    mood_tags: toStringArrayOrNull(analysis.moodTags),
    mood_advanced_tags: toStringArrayOrNull(analysis.moodAdvancedTags),
    energy_level: toStringOrNull(analysis.energyLevel),
    valence: toNumberOrNull(analysis.valence),
    arousal: toNumberOrNull(analysis.arousal),
    voice_presence_profile: toStringOrNull(analysis.voicePresenceProfile),
    predominant_voice_gender: toStringOrNull(analysis.predominantVoiceGender),
    character_tags: toStringArrayOrNull(analysis.characterTags),
    movement_tags: toStringArrayOrNull(analysis.movementTags),
    musical_era_tag: toStringOrNull(analysis.musicalEraTag),
    transformer_caption: toStringOrNull(analysis.transformerCaption),
    instrument_tags: toStringArrayOrNull(analysis.advancedInstrumentTagsExtended),
    instrument_presence: toJsonOrNull(analysis.advancedInstrumentPresenceExtended),
    segments: toJsonOrNull(analysis.segments),
    raw_analysis: toJsonOrNull(analysis),
    updated_at: new Date().toISOString(),
  }
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null
}

function toNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function toStringArrayOrNull(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const strings = value.filter((item): item is string => typeof item === "string")
  return strings.length > 0 ? strings : null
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
