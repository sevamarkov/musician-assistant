import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"
export const maxDuration = 60

const ARTIST_BANNERS_BUCKET = "artist-banners"
const MAX_GENERATION_ATTEMPTS = 5
const IMAGES_PER_ATTEMPT = 2

type ArtistRecord = {
  id: string
  user_id: string
  artist_name: string | null
  artist_type: string | null
  genres: string[] | string | null
  short_bio: string | null
}

type ArtistBrandingRecord = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
  selected_logo_id?: string | null
}

type ArtistLogoRecord = {
  image_url?: string | null
}

export async function POST(request: NextRequest) {
  try {
    const [
      { supabaseAdmin },
      { downloadExternalImage },
      { generateIdeogramImages, IdeogramGenerationError },
    ] = await Promise.all([
      import("@/lib/supabase-admin"),
      import("@/lib/external-image"),
      import("@/lib/ideogram"),
    ])
    const apiKey = process.env.IDEOGRAM_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Missing Ideogram API key." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""
    const promptText = typeof body?.promptText === "string" ? body.promptText.trim() : ""
    const chipValues = Array.isArray(body?.chipValues)
      ? body.chipValues.filter((chip: unknown): chip is string => typeof chip === "string" && chip.trim().length > 0)
      : []

    if (!artistId) {
      return NextResponse.json(
        { success: false, error: "Missing artistId." },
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

    const { data: artist, error: artistError } = await supabaseAdmin
      .from("artists")
      .select("id, user_id, artist_name, artist_type, genres, short_bio")
      .eq("id", artistId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (artistError || !artist) {
      return NextResponse.json(
        { success: false, error: artistError?.message ?? "Artist not found." },
        { status: artistError ? 500 : 404 }
      )
    }

    const { data: existingBanners, error: attemptsError } = await supabaseAdmin
      .from("artist_banners")
      .select("generation_batch_id")
      .eq("artist_id", artistId)
      .eq("user_id", user.id)

    if (attemptsError) {
      return NextResponse.json(
        { success: false, error: `Could not load banner attempts: ${attemptsError.message}` },
        { status: 500 }
      )
    }

    const attemptsUsed = countDistinctAttempts(existingBanners)

    if (attemptsUsed >= MAX_GENERATION_ATTEMPTS) {
      return NextResponse.json(
        {
          success: false,
          error: "You have reached the maximum of 5 banner generation attempts.",
          attemptsUsed,
          attemptsRemaining: 0,
        },
        { status: 429 }
      )
    }

    const { data: branding } = await supabaseAdmin
      .from("artist_branding")
      .select("color_scheme_name, color_scheme_mood, color_scheme_colors, selected_logo_id")
      .eq("artist_id", artistId)
      .maybeSingle()

    const brandingRecord = branding as ArtistBrandingRecord | null
    const { data: selectedLogo } = brandingRecord?.selected_logo_id
      ? await supabaseAdmin
          .from("artist_logos")
          .select("image_url")
          .eq("id", brandingRecord.selected_logo_id)
          .eq("artist_id", artistId)
          .maybeSingle()
      : { data: null }

    const generatedPrompt = buildArtistBannerPrompt({
      artist: artist as ArtistRecord,
      branding: brandingRecord,
      selectedLogo: selectedLogo as ArtistLogoRecord | null,
      promptText,
      chipValues,
    })

    let generatedImages
    try {
      generatedImages = await generateIdeogramImages({
        apiKey,
        prompt: generatedPrompt,
        aspectRatio: "16x9",
        count: IMAGES_PER_ATTEMPT,
        styleType: "DESIGN",
      })
    } catch (error) {
      const message = error instanceof IdeogramGenerationError
        ? error.message
        : "Ideogram banner generation failed."
      console.error("Ideogram artist banner generation failed:", error)
      return NextResponse.json(
        {
          success: false,
          error: message,
          details: error instanceof IdeogramGenerationError
            ? { providerStatus: error.status, providerDetails: error.providerDetails }
            : null,
        },
        { status: 500 }
      )
    }

    const generationBatchId = crypto.randomUUID()
    const savedBanners = []
    const saveFailures: string[] = []

    for (const [index, image] of generatedImages.slice(0, IMAGES_PER_ATTEMPT).entries()) {
      const imageUrl = image?.url
      if (typeof imageUrl !== "string") {
        saveFailures.push(`Generated banner ${index + 1} is missing a URL.`)
        continue
      }

      let downloadedImage
      try {
        downloadedImage = await downloadExternalImage(imageUrl)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown download error."
        saveFailures.push(`Generated banner ${index + 1} could not be downloaded: ${message}`)
        console.error("Artist banner image download failed:", error)
        continue
      }
      const storagePath = `${user.id}/${artistId}/banners/${Date.now()}-${generationBatchId}-${index}.${downloadedImage.extension}`

      const { error: uploadError } = await supabaseAdmin.storage
        .from(ARTIST_BANNERS_BUCKET)
        .upload(storagePath, downloadedImage.bytes, {
          contentType: downloadedImage.contentType,
          upsert: false,
        })

      if (uploadError) {
        saveFailures.push(`Generated banner ${index + 1} could not be uploaded to storage: ${uploadError.message}`)
        console.error("Artist banner upload failed:", uploadError)
        continue
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from(ARTIST_BANNERS_BUCKET)
        .getPublicUrl(storagePath)

      const { data: savedBanner, error: insertError } = await supabaseAdmin
        .from("artist_banners")
        .insert({
          user_id: user.id,
          artist_id: artistId,
          storage_path: storagePath,
          public_url: publicUrlData.publicUrl,
          prompt: generatedPrompt,
          chip_values: chipValues,
          ideogram_response: { imageCount: generatedImages.length },
          generation_batch_id: generationBatchId,
        })
        .select("id, user_id, artist_id, storage_path, public_url, prompt, chip_values, generation_batch_id, created_at")
        .single()

      if (insertError) {
        saveFailures.push(`Generated banner ${index + 1} record could not be saved: ${insertError.message}`)
        console.error("Artist banner insert failed:", insertError)
        await supabaseAdmin.storage.from(ARTIST_BANNERS_BUCKET).remove([storagePath])
        continue
      }

      savedBanners.push(savedBanner)
    }

    if (savedBanners.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Could not save generated banner options.",
          details: saveFailures,
        },
        { status: 500 }
      )
    }

    const nextAttemptsUsed = attemptsUsed + 1

    return NextResponse.json({
      success: true,
      prompt: generatedPrompt,
      banners: savedBanners,
      attemptsUsed: nextAttemptsUsed,
      attemptsRemaining: Math.max(0, MAX_GENERATION_ATTEMPTS - nextAttemptsUsed),
    })
  } catch (error) {
    console.error("Artist banner generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate artist banners." },
      { status: 500 }
    )
  }
}

function buildArtistBannerPrompt({
  artist,
  branding,
  selectedLogo,
  promptText,
  chipValues,
}: {
  artist: ArtistRecord
  branding: ArtistBrandingRecord | null
  selectedLogo: ArtistLogoRecord | null
  promptText: string
  chipValues: string[]
}): string {
  const artistName = artist.artist_name?.trim() || "the artist"
  const genres = normalizeValueList(artist.genres).join(", ") || "modern music"
  const shortBio = artist.short_bio?.trim()
  const noText = chipValues.includes("No text")
  const includeArtistName = !noText && chipValues.includes("Include artist name")
  const textInstruction = noText
    ? "Do not include any text, letters, words, logos, typography, captions, signatures, or readable symbols."
    : includeArtistName
      ? `Include the exact artist name "${artistName}" clearly and tastefully, using large minimal readable typography. Do not add any other words.`
      : "Avoid tiny unreadable text. Do not add random words or placeholder typography. If any text appears, keep it large, minimal, and tasteful."

  return [
    "Generate a wide artist banner suitable for social media profile headers and the ReleaseBud dashboard.",
    "It should be visually strong as a horizontal header image.",
    "Prefer a clean, professional composition with important visual elements centered and enough safe space near the edges for cropping on different platforms.",
    "The banner should fit a wide aspect ratio, approximately 3:1, suitable for artist profile headers, press kits, and social media banners.",
    textInstruction,
    `Artist name: ${artistName}.`,
    `Artist type: ${artist.artist_type ?? "music artist"}.`,
    `Genres: ${genres}.`,
    shortBio ? `Short bio: ${shortBio}.` : null,
    buildBrandingDirection(branding, selectedLogo),
    chipValues.length ? `Selected creative chips: ${chipValues.join(", ")}.` : null,
    promptText ? `User editable creative direction: ${promptText}.` : null,
    "Use the selected brand color scheme as the primary palette for the banner. Supporting tones are allowed, but the overall impression should clearly match the artist's saved colors.",
    "Avoid clutter, avoid tiny text, avoid misspellings, and avoid putting important details near the edges.",
  ].filter(Boolean).join(" ")
}

function buildBrandingDirection(branding: ArtistBrandingRecord | null, selectedLogo: ArtistLogoRecord | null): string | null {
  const parts = []
  const paletteName = branding?.color_scheme_name?.trim()
  const paletteMood = branding?.color_scheme_mood?.trim()
  const paletteColors = normalizeValueList(branding?.color_scheme_colors)

  if (paletteName) parts.push(`selected color scheme name: ${paletteName}`)
  if (paletteMood) parts.push(`selected color scheme mood: ${paletteMood}`)
  if (paletteColors.length) parts.push(`primary selected brand colors/hex codes: ${paletteColors.join(", ")}`)
  if (selectedLogo?.image_url || branding?.selected_logo_id) {
    parts.push("the artist has an existing selected logo, so the banner should feel compatible with that visual identity")
  }

  if (parts.length === 0) return null

  return `Take the artist's saved branding context into account: ${parts.join("; ")}. Treat the selected brand colors as the primary visual palette and keep the banner color language consistent with them.`
}

function countDistinctAttempts(rows: unknown): number {
  if (!Array.isArray(rows)) return 0

  return new Set(
    rows
      .map((row) => row && typeof row === "object" && "generation_batch_id" in row ? row.generation_batch_id : null)
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
  ).size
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
