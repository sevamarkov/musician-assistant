import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalImageAsWebp } from "@/lib/external-image"

export const runtime = "nodejs"

const BANNERS_TASK_CODE = "create_banners"
const RELEASE_ARTWORK_BUCKET = "release-artwork"
const MAX_ATTEMPTS_PER_DAY = 5
const DAY_MS = 24 * 60 * 60 * 1000

type BannerTaskRow = {
  id: string
  release_id: string
  user_id: string
  task_code: string | null
  generation_attempt_log: unknown
}

type ReleaseRow = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  release_date: string | null
}

type ArtistRow = {
  artist_name: string | null
  artist_type: string | null
}

type ArtistBrandingRow = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
  selected_logo_id?: string | null
}

type TextTaskRow = {
  user_input: string | null
  ai_output: string | null
}

type BannerOption = {
  storagePath: string
  signedUrl: string
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.IDEOGRAM_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Missing Ideogram API key." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
    const promptText = typeof body?.promptText === "string" ? body.promptText.trim() : ""
    const selectedChips = Array.isArray(body?.selectedChips)
      ? body.selectedChips.filter((chip: unknown): chip is string => typeof chip === "string")
      : []

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Missing taskId." },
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

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: authError?.message ?? "Unauthorized." },
        { status: 401 }
      )
    }

    const { data: task, error: taskError } = await supabaseAdmin
      .from("release_tasks")
      .select("id, release_id, user_id, task_code, generation_attempt_log")
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError) {
      return NextResponse.json(
        { success: false, error: taskError.message },
        { status: 500 }
      )
    }

    const bannerTask = task as BannerTaskRow | null

    if (!bannerTask || bannerTask.task_code !== BANNERS_TASK_CODE) {
      return NextResponse.json(
        { success: false, error: "Banners task not found." },
        { status: 404 }
      )
    }

    const now = new Date()
    const recentAttempts = getRecentAttemptLog(bannerTask.generation_attempt_log, now)

    if (recentAttempts.length >= MAX_ATTEMPTS_PER_DAY) {
      return NextResponse.json(
        {
          success: false,
          error: "You have reached the banner generation limit for this task. Please try again later.",
          attemptsRemaining: 0,
        },
        { status: 429 }
      )
    }

    const acceptedAttempt = { created_at: now.toISOString() }
    const nextAttemptLog = [...recentAttempts, acceptedAttempt]
    const { error: attemptUpdateError } = await supabaseAdmin
      .from("release_tasks")
      .update({
        user_input: promptText || null,
        generation_attempt_log: nextAttemptLog,
        updated_at: now.toISOString(),
      })
      .eq("id", bannerTask.id)
      .eq("user_id", user.id)

    if (attemptUpdateError) {
      return NextResponse.json(
        { success: false, error: "Could not record banner generation attempt." },
        { status: 500 }
      )
    }

    const { data: release, error: releaseError } = await supabaseAdmin
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", bannerTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError || !release) {
      return NextResponse.json(
        { success: false, error: releaseError?.message ?? "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    const releaseRow = release as ReleaseRow
    const [{ data: artist }, { data: branding }, { data: albumArt }, { data: trackStory }, { data: songDescription }, { data: trackAnalysis }] = await Promise.all([
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artists")
            .select("artist_name, artist_type")
            .eq("id", releaseRow.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artist_branding")
            .select("color_scheme_name, color_scheme_mood, color_scheme_colors, selected_logo_id")
            .eq("artist_id", releaseRow.artist_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("release_tasks")
        .select("ai_output")
        .eq("release_id", releaseRow.id)
        .eq("user_id", user.id)
        .eq("task_code", "create_album_art")
        .maybeSingle(),
      supabaseAdmin
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseRow.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_track_story")
        .maybeSingle(),
      supabaseAdmin
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseRow.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_song_description")
        .maybeSingle(),
      supabaseAdmin
        .from("track_analysis")
        .select("genre_tags, advanced_genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level, voice_presence_profile, predominant_voice_gender, instrument_tags, transformer_caption")
        .eq("release_id", releaseRow.id)
        .maybeSingle(),
    ])

    const generatedPrompt = buildBannerPrompt({
      release: releaseRow,
      artist: artist as ArtistRow | null,
      branding: branding as ArtistBrandingRow | null,
      albumArtPath: typeof albumArt?.ai_output === "string" ? albumArt.ai_output : null,
      trackStory: trackStory as TextTaskRow | null,
      songDescription: songDescription as TextTaskRow | null,
      trackAnalysis: trackAnalysis as Record<string, unknown> | null,
      promptText,
      selectedChips,
    })

    const formData = new FormData()
    formData.append("prompt", generatedPrompt)
    formData.append("rendering_speed", "TURBO")
    formData.append("aspect_ratio", "16x9")
    formData.append("style_type", "DESIGN")
    formData.append("num_images", "2")
    formData.append("magic_prompt", "AUTO")

    const ideogramResponse = await fetch("https://api.ideogram.ai/v1/ideogram-v3/generate", {
      method: "POST",
      headers: {
        "Api-Key": apiKey,
      },
      body: formData,
    })
    const ideogramResult = await ideogramResponse.json().catch(() => null)

    if (!ideogramResponse.ok) {
      console.error("Ideogram banner generation failed:", ideogramResult)
      return NextResponse.json(
        { success: false, error: "Ideogram banner generation failed.", details: ideogramResult },
        { status: 500 }
      )
    }

    const generatedImages = ideogramResult?.data

    if (!Array.isArray(generatedImages) || generatedImages.length === 0) {
      return NextResponse.json(
        { success: false, error: "Ideogram returned no banner options." },
        { status: 500 }
      )
    }

    const options: BannerOption[] = []
    const uniquePrefix = `${Date.now()}-${crypto.randomUUID()}`

    for (const [index, image] of generatedImages.slice(0, 2).entries()) {
      const imageUrl = image?.url
      if (typeof imageUrl !== "string") continue

      let imageBytes: Buffer
      try {
        imageBytes = await downloadExternalImageAsWebp(imageUrl)
      } catch (error) {
        console.error("Release banner image download failed:", error)
        continue
      }
      const storagePath = `${user.id}/${releaseRow.id}/banners/temp/${uniquePrefix}-${index}.webp`
      const { error: uploadError } = await supabaseAdmin.storage
        .from(RELEASE_ARTWORK_BUCKET)
        .upload(storagePath, imageBytes, {
          contentType: "image/webp",
          upsert: false,
        })

      if (uploadError) continue

      const { data: signedUrlData, error: signedUrlError } = await supabaseAdmin.storage
        .from(RELEASE_ARTWORK_BUCKET)
        .createSignedUrl(storagePath, 60 * 60)

      if (signedUrlError) {
        await supabaseAdmin.storage.from(RELEASE_ARTWORK_BUCKET).remove([storagePath])
        continue
      }

      options.push({
        storagePath,
        signedUrl: signedUrlData.signedUrl,
      })
    }

    if (options.length === 0) {
      return NextResponse.json(
        { success: false, error: "Could not save generated banner options." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      prompt: generatedPrompt,
      options,
      attemptsRemaining: Math.max(0, MAX_ATTEMPTS_PER_DAY - nextAttemptLog.length),
    })
  } catch (error) {
    console.error("Banner generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate banners." },
      { status: 500 }
    )
  }
}

function buildBannerPrompt({
  release,
  artist,
  branding,
  albumArtPath,
  trackStory,
  songDescription,
  trackAnalysis,
  promptText,
  selectedChips,
}: {
  release: ReleaseRow
  artist: ArtistRow | null
  branding: ArtistBrandingRow | null
  albumArtPath: string | null
  trackStory: TextTaskRow | null
  songDescription: TextTaskRow | null
  trackAnalysis: Record<string, unknown> | null
  promptText: string
  selectedChips: string[]
}): string {
  const artistName = artist?.artist_name?.trim()
  const visualOnly = selectedChips.includes("No text, visual only")
  const includeArtistName = !visualOnly && selectedChips.includes("Must include artist/band name") && artistName
  const includeReleaseTitle = !visualOnly && selectedChips.includes("Must include song title")
  const includeReleaseDate = !visualOnly && selectedChips.includes("Must include release date") && release.release_date
  const integrateText = !visualOnly && selectedChips.includes("Text must be integrated in banner environment")
  const includeStreamingLogos = !visualOnly && selectedChips.includes("include Spotify & other streaming platform logos")
  const styleChips = selectedChips.filter((chip) => !chip.startsWith("Must include"))
  const exactTextInstructions = [
    includeArtistName ? `Render the exact readable artist/band name text: "${artistName}".` : null,
    includeReleaseTitle ? `Render the exact readable song title text: "${release.title}".` : null,
    includeReleaseDate ? `Render the exact readable release date text: "${formatReleaseDate(release.release_date)}".` : null,
  ].filter(Boolean).join(" ")

  return [
    "Create a wide horizontal release banner suitable for a Spotify artist page, streaming profile header, and release promo header.",
    "Use a polished wide composition, preferably 16:9 or wider, with safe space for cropping and profile overlays.",
    "Avoid placing important details too close to the edges.",
    "The banner should feel connected to the release artwork and artist branding, but it should not be an exact copy.",
    visualOnly ? "Do not include readable text or typography. Visual only." : exactTextInstructions || "Do not include readable text or typography.",
    integrateText ? "If text is included, integrate it naturally into the banner environment, lighting, surfaces, scene, or composition rather than placing it as a flat overlay." : null,
    includeStreamingLogos ? "Include Spotify and other streaming platform logos or platform-style icons tastefully as small supporting elements, without making them the main subject." : null,
    promptText ? `User banner idea: ${promptText}.` : null,
    buildBrandingDirection(branding),
    albumArtPath ? `Final album art exists at storage path ${albumArtPath}. If image references are unavailable, use this as context: make the banner feel visually connected to the album art and release campaign.` : null,
    styleChips.length ? `Selected visual direction: ${styleChips.join(", ")}.` : null,
    `Release title: ${release.title}.`,
    artistName ? `Artist/band: ${artistName}.` : null,
    `Artist type: ${artist?.artist_type ?? "Unknown"}.`,
    `Track story: ${firstText(trackStory?.ai_output, trackStory?.user_input)}`,
    `Song description: ${firstText(songDescription?.user_input, songDescription?.ai_output)}`,
    `Genre tags: ${stringifyValue(trackAnalysis?.genre_tags)}`,
    `Mood tags: ${stringifyValue(trackAnalysis?.mood_tags)}`,
    `Advanced mood tags: ${stringifyValue(trackAnalysis?.mood_advanced_tags)}`,
    `Energy: ${stringifyValue(trackAnalysis?.energy_level)}`,
    `Voice presence: ${stringifyValue(trackAnalysis?.voice_presence_profile)}`,
    `Instruments: ${stringifyValue(trackAnalysis?.instrument_tags)}`,
    `Analysis caption: ${stringifyValue(trackAnalysis?.transformer_caption)}`,
    "If text is requested, render exact readable text only. Avoid misspellings, extra letters, placeholder text, and random words.",
  ].filter(Boolean).join(" ")
}

function buildBrandingDirection(branding: ArtistBrandingRow | null): string | null {
  if (!branding) return null

  const paletteName = branding.color_scheme_name?.trim()
  const paletteMood = branding.color_scheme_mood?.trim()
  const paletteColors = normalizeValueList(branding.color_scheme_colors)
  const parts = [
    paletteName ? `palette name: ${paletteName}` : null,
    paletteMood ? `palette mood/description: ${paletteMood}` : null,
    paletteColors.length > 0 ? `selected colors/hex codes: ${paletteColors.join(", ")}` : null,
    branding.selected_logo_id ? "the artist has a selected logo, so the banner should feel compatible with the existing visual identity" : null,
  ].filter(Boolean)

  if (parts.length === 0) return null

  return [
    `Use the artist's selected brand palette as visual inspiration: ${parts.join("; ")}.`,
    "The banner may introduce supporting colors, but it should feel consistent with the artist's existing visual identity.",
  ].join(" ")
}

function getRecentAttemptLog(value: unknown, now: Date): { created_at: string }[] {
  if (!Array.isArray(value)) return []
  const cutoff = now.getTime() - DAY_MS

  return value.flatMap((item): { created_at: string }[] => {
    const createdAt = typeof item === "string"
      ? item
      : item && typeof item === "object" && "created_at" in item && typeof item.created_at === "string"
        ? item.created_at
        : null

    if (!createdAt) return []

    const timestamp = new Date(createdAt).getTime()
    return Number.isFinite(timestamp) && timestamp >= cutoff ? [{ created_at: createdAt }] : []
  })
}

function firstText(...values: Array<string | null | undefined>): string {
  return values.find((value) => value && value.trim().length > 0)?.trim() ?? ""
}

function formatReleaseDate(value: string | null): string {
  if (!value) return ""

  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat("en", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

function normalizeValueList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => normalizeValueList(item)).map((item) => item.trim()).filter(Boolean)
  }
  if (typeof value !== "string") return []

  const trimmed = value.trim()
  if (!trimmed) return []

  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) return normalizeValueList(parsed)
  } catch {
    // Fall back to comma-separated text.
  }

  return trimmed.split(",").map((item) => item.trim()).filter(Boolean)
}

function stringifyValue(value: unknown): string {
  if (value == null) return ""
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) return value.map(stringifyValue).filter(Boolean).join(", ")

  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}
