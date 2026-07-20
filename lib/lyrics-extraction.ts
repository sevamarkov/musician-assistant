import "server-only"

import OpenAI from "openai"
import { RELEASE_AUDIO_BUCKET } from "@/lib/releases"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { Json, TrackAnalysis } from "@/types/track-analysis"

type ReleaseLyricsContext = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  audio_storage_path: string | null
  audio_original_filename: string | null
}

type ArtistLyricsContext = {
  artist_name: string | null
}

type LyricsExtractionResult = {
  trackAnalysis: TrackAnalysis | null
  skipped: boolean
  error: string | null
}

export async function runLyricsExtractionForRelease(
  releaseId: string,
  options: { force?: boolean } = {}
): Promise<LyricsExtractionResult> {
  const { data: currentAnalysis, error: analysisError } = await supabaseAdmin
    .from("track_analysis")
    .select("*")
    .eq("release_id", releaseId)
    .maybeSingle()

  if (analysisError || !currentAnalysis) {
    return {
      trackAnalysis: null,
      skipped: false,
      error: analysisError?.message ?? "Track analysis was not found.",
    }
  }

  return runLyricsExtraction(currentAnalysis as TrackAnalysis, options)
}

export async function runLyricsExtraction(
  trackAnalysis: TrackAnalysis,
  options: { force?: boolean } = {}
): Promise<LyricsExtractionResult> {
  const force = options.force === true

  if (trackAnalysis.lyrics_status === "completed" && !force) {
    console.log("Lyrics extraction skipped: already completed", {
      releaseId: trackAnalysis.release_id,
      trackAnalysisId: trackAnalysis.id,
    })
    return { trackAnalysis, skipped: true, error: null }
  }

  if ((trackAnalysis.lyrics_status === "extracting" || trackAnalysis.lyrics_status === "formatting") && !force) {
    console.log("Lyrics extraction skipped: already in progress", {
      releaseId: trackAnalysis.release_id,
      trackAnalysisId: trackAnalysis.id,
      lyricsStatus: trackAnalysis.lyrics_status,
    })
    return { trackAnalysis, skipped: true, error: null }
  }

  const vocalsDetected = hasDetectedVocals(trackAnalysis)
  console.log("Lyrics extraction vocals check", {
    releaseId: trackAnalysis.release_id,
    trackAnalysisId: trackAnalysis.id,
    voicePresenceProfile: trackAnalysis.voice_presence_profile,
    predominantVoiceGender: trackAnalysis.predominant_voice_gender,
    vocalsDetected,
  })

  if (!vocalsDetected) {
    const skippedAnalysis = await updateTrackAnalysisLyrics(trackAnalysis.release_id, {
      lyrics_status: "skipped_no_vocals",
      lyrics_error: null,
      lyrics_raw: null,
      lyrics_formatted: null,
    })

    return { trackAnalysis: skippedAnalysis, skipped: true, error: null }
  }

  try {
    await updateTrackAnalysisLyrics(trackAnalysis.release_id, {
      lyrics_status: "extracting",
      lyrics_error: null,
    })

    const release = await loadReleaseContext(trackAnalysis.release_id)
    if (!release?.audio_storage_path) {
      throw new Error("Release audio file was not found.")
    }

    const [audioBlob, keyterms] = await Promise.all([
      downloadReleaseAudio(release.audio_storage_path),
      buildLyricsKeyterms(release),
    ])

    console.log("Lyrics extraction: calling ElevenLabs", {
      releaseId: trackAnalysis.release_id,
      trackAnalysisId: trackAnalysis.id,
      keytermCount: keyterms.length,
      audioBytes: audioBlob.size,
    })

    const rawLyrics = await transcribeLyricsWithElevenLabs({
      audioBlob,
      filename: release.audio_original_filename ?? "release-audio.mp3",
      keyterms,
    })

    await updateTrackAnalysisLyrics(trackAnalysis.release_id, {
      lyrics_status: "formatting",
      lyrics_raw: rawLyrics,
      lyrics_error: null,
    })

    const formattedLyrics = await formatLyricsWithOpenAI(rawLyrics)

    const completedAnalysis = await updateTrackAnalysisLyrics(trackAnalysis.release_id, {
      lyrics_status: "completed",
      lyrics_raw: rawLyrics,
      lyrics_formatted: formattedLyrics,
      lyrics_error: null,
      lyrics_extracted_at: new Date().toISOString(),
    })

    console.log("Lyrics extraction: completed", {
      releaseId: trackAnalysis.release_id,
      trackAnalysisId: trackAnalysis.id,
      rawLength: rawLyrics.length,
      formattedLength: formattedLyrics.length,
    })

    return { trackAnalysis: completedAnalysis, skipped: false, error: null }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lyrics extraction failed."
    console.error("Lyrics extraction failed", {
      releaseId: trackAnalysis.release_id,
      trackAnalysisId: trackAnalysis.id,
      error: message,
    })

    const failedAnalysis = await updateTrackAnalysisLyrics(trackAnalysis.release_id, {
      lyrics_status: "failed",
      lyrics_error: message,
    })

    return { trackAnalysis: failedAnalysis, skipped: false, error: message }
  }
}

function hasDetectedVocals(trackAnalysis: TrackAnalysis): boolean {
  const textValues = [
    trackAnalysis.voice_presence_profile,
    trackAnalysis.predominant_voice_gender,
    getRawAnalysisString(trackAnalysis.raw_analysis, "voicePresenceProfile"),
    getRawAnalysisString(trackAnalysis.raw_analysis, "predominantVoiceGender"),
  ].filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.toLowerCase())

  const joined = textValues.join(" ")

  if (/(instrumental|no[_\s-]?voice|no[_\s-]?vocal|voice[_\s-]?absent|vocal[_\s-]?absent|none|unknown)/i.test(joined)) {
    return false
  }

  if (/(voice|vocal|sing|rap|spoken|male|female|androgynous)/i.test(joined)) {
    return true
  }

  return textValues.length > 0
}

function getRawAnalysisString(value: Json | null, key: string): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return ""
  const rawValue = value[key]
  return typeof rawValue === "string" ? rawValue : ""
}

async function loadReleaseContext(releaseId: string): Promise<ReleaseLyricsContext | null> {
  const { data, error } = await supabaseAdmin
    .from("releases")
    .select("id, user_id, artist_id, title, audio_storage_path, audio_original_filename")
    .eq("id", releaseId)
    .maybeSingle()

  if (error) {
    throw new Error(`Could not load release for lyrics extraction: ${error.message}`)
  }

  return data as ReleaseLyricsContext | null
}

async function buildLyricsKeyterms(release: ReleaseLyricsContext): Promise<string[]> {
  const terms = new Set<string>()
  addKeyterm(terms, release.title)

  if (release.artist_id) {
    const { data: artist } = await supabaseAdmin
      .from("artists")
      .select("artist_name")
      .eq("id", release.artist_id)
      .eq("user_id", release.user_id)
      .maybeSingle()

    addKeyterm(terms, (artist as ArtistLyricsContext | null)?.artist_name)
  }

  return Array.from(terms).slice(0, 12)
}

function addKeyterm(terms: Set<string>, value: string | null | undefined) {
  const cleaned = value?.trim()
  if (!cleaned) return
  terms.add(cleaned)
}

async function downloadReleaseAudio(audioStoragePath: string): Promise<Blob> {
  const { data, error } = await supabaseAdmin.storage
    .from(RELEASE_AUDIO_BUCKET)
    .download(audioStoragePath)

  if (error || !data) {
    throw new Error(`Could not download release audio: ${error?.message ?? "No audio returned."}`)
  }

  return data
}

async function transcribeLyricsWithElevenLabs({
  audioBlob,
  filename,
  keyterms,
}: {
  audioBlob: Blob
  filename: string
  keyterms: string[]
}): Promise<string> {
  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey) {
    throw new Error("Missing ElevenLabs API key.")
  }

  const formData = new FormData()
  formData.append("file", audioBlob, filename)
  formData.append("model_id", "scribe_v2")
  formData.append("tag_audio_events", "false")

  if (keyterms.length > 0) {
    formData.append("prompt", `Likely artist, release, and stylized name keyterms: ${keyterms.join(", ")}`)
  }

  let response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
    },
    body: formData,
  })

  let result = await response.json().catch(() => null)

  if (!response.ok && keyterms.length > 0 && (response.status === 400 || response.status === 422)) {
    console.warn("Lyrics extraction: ElevenLabs rejected optional keyterm prompt, retrying without prompt", {
      status: response.status,
      error: firstString(result?.detail, result?.message),
    })

    const fallbackFormData = new FormData()
    fallbackFormData.append("file", audioBlob, filename)
    fallbackFormData.append("model_id", "scribe_v2")
    fallbackFormData.append("tag_audio_events", "false")

    response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
      },
      body: fallbackFormData,
    })
    result = await response.json().catch(() => null)
  }

  if (!response.ok) {
    const message = typeof result?.detail === "string"
      ? result.detail
      : typeof result?.message === "string"
        ? result.message
        : `ElevenLabs transcription failed with status ${response.status}.`
    throw new Error(message)
  }

  const transcript = firstString(result?.text, result?.transcript)
  if (!transcript) {
    throw new Error("ElevenLabs did not return transcript text.")
  }

  return transcript
}

async function formatLyricsWithOpenAI(rawLyrics: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error("Missing OpenAI API key.")
  }

  const openai = new OpenAI({ apiKey })
  const response = await openai.responses.create({
    model: "gpt-4o-mini",
    input: [
      "Format the following speech-to-text transcript as song lyrics.",
      "Preserve the original words as much as possible.",
      "Do not rewrite creatively.",
      "Do not add new lyrics.",
      "Do not remove explicit words.",
      "Add likely line breaks.",
      "Add section labels like [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Outro] only when reasonably inferable.",
      "Avoid over-labeling if the structure is uncertain.",
      "Keep repeated choruses readable.",
      "Return only the formatted lyrics text, with no explanation.",
      "",
      rawLyrics,
    ].join("\n"),
  })

  const formatted = response.output_text.trim()
  if (!formatted) {
    throw new Error("OpenAI did not return formatted lyrics.")
  }

  console.log("Lyrics extraction: OpenAI formatting succeeded", {
    rawLength: rawLyrics.length,
    formattedLength: formatted.length,
  })

  return formatted
}

async function updateTrackAnalysisLyrics(
  releaseId: string,
  updates: Partial<Pick<TrackAnalysis, "lyrics_raw" | "lyrics_formatted" | "lyrics_status" | "lyrics_error" | "lyrics_extracted_at">>
): Promise<TrackAnalysis | null> {
  const { data, error } = await supabaseAdmin
    .from("track_analysis")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("release_id", releaseId)
    .select("*")
    .maybeSingle()

  if (error) {
    throw new Error(`Could not update lyrics status: ${error.message}`)
  }

  return (data as TrackAnalysis | null) ?? null
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}
