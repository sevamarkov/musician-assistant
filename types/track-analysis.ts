export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type TrackAnalysis = {
  id: string
  release_id: string
  cyanite_library_track_id: string | null
  bpm: number | null
  musical_key: string | null
  genre_tags: string[] | null
  advanced_genre_tags: string[] | null
  subgenre_tags: string[] | null
  advanced_subgenre_tags: string[] | null
  mood_tags: string[] | null
  mood_advanced_tags: string[] | null
  energy_level: string | null
  valence: number | null
  arousal: number | null
  voice_presence_profile: string | null
  predominant_voice_gender: string | null
  character_tags: string[] | null
  movement_tags: string[] | null
  musical_era_tag: string | null
  transformer_caption: string | null
  instrument_tags: string[] | null
  instrument_presence: Json | null
  segments: Json | null
  playlist_matches: Json | null
  raw_analysis: Json | null
  lyrics_raw: string | null
  lyrics_formatted: string | null
  lyrics_status: "not_started" | "skipped_no_vocals" | "extracting" | "formatting" | "completed" | "failed" | string | null
  lyrics_error: string | null
  lyrics_extracted_at: string | null
  created_at: string | null
  updated_at: string | null
}

export type TrackAnalysisUpsert = Omit<TrackAnalysis, "id" | "created_at" | "updated_at" | "playlist_matches" | "lyrics_raw" | "lyrics_formatted" | "lyrics_status" | "lyrics_error" | "lyrics_extracted_at"> & {
  playlist_matches?: Json | null
  lyrics_raw?: string | null
  lyrics_formatted?: string | null
  lyrics_status?: TrackAnalysis["lyrics_status"]
  lyrics_error?: string | null
  lyrics_extracted_at?: string | null
  updated_at?: string
}

export type CyaniteBpmPrediction = {
  value?: unknown
  confidence?: unknown
}

export type CyaniteKeyPrediction = {
  value?: unknown
  confidence?: unknown
}

export type CyaniteAudioAnalysisV7Result = {
  bpmRangeAdjusted?: unknown
  bpmPrediction?: CyaniteBpmPrediction | null
  keyPrediction?: CyaniteKeyPrediction | null
  genreTags?: unknown
  advancedGenreTags?: unknown
  subgenreTags?: unknown
  advancedSubgenreTags?: unknown
  moodTags?: unknown
  moodAdvancedTags?: unknown
  energyLevel?: unknown
  valence?: unknown
  arousal?: unknown
  voicePresenceProfile?: unknown
  predominantVoiceGender?: unknown
  characterTags?: unknown
  movementTags?: unknown
  musicalEraTag?: unknown
  transformerCaption?: unknown
  advancedInstrumentTagsExtended?: unknown
  advancedInstrumentPresenceExtended?: unknown
  segments?: unknown
  [key: string]: unknown
}
