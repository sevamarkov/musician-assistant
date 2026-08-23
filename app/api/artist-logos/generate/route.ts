import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"

export const runtime = "nodejs"
export const maxDuration = 60

type ArtistRecord = {
  id?: string
  name?: string | null
  artist_name?: string | null
  genres?: string[] | string | null
  bio?: string | null
  short_bio?: string | null
  description?: string | null
}

type ArtistBrandingRecord = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.IDEOGRAM_API_KEY

  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        error: "Missing Ideogram API key",
      },
      { status: 500 }
    )
  }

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
    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""

    if (!artistId) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing artistId",
        },
        { status: 400 }
      )
    }

    const userId = await getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
        },
        { status: 401 }
      )
    }

    const [
      { data: artist, error: artistError },
      { data: branding, error: brandingError },
    ] = await Promise.all([
      supabaseAdmin
        .from("artists")
        .select("*")
        .eq("id", artistId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("artist_branding")
        .select("color_scheme_name, color_scheme_mood, color_scheme_colors")
        .eq("artist_id", artistId)
        .maybeSingle(),
    ])

    if (artistError) {
      return NextResponse.json(
        {
          success: false,
          error: "Unable to fetch artist",
          details: artistError.message,
        },
        { status: 500 }
      )
    }

    if (!artist) {
      return NextResponse.json(
        {
          success: false,
          error: "Artist not found",
        },
        { status: 404 }
      )
    }

    if (brandingError) {
      return NextResponse.json(
        {
          success: false,
          error: "Unable to fetch artist branding",
          details: brandingError.message,
        },
        { status: 500 }
      )
    }

    const artistRecord = artist as ArtistRecord
    const brandingRecord = branding as ArtistBrandingRecord | null
    const artistName = artistRecord.name || artistRecord.artist_name || "Unnamed Artist"
    const genres = normalizeValueList(artistRecord.genres).join(", ") || "modern music"
    const artistBio = artistRecord.bio || artistRecord.short_bio || artistRecord.description || "an emerging music artist with a distinctive creative identity"
    const colorSchemeName = brandingRecord?.color_scheme_name?.trim()
    const colorSchemeMood = brandingRecord?.color_scheme_mood?.trim()
    const colorSchemeColors = normalizeValueList(brandingRecord?.color_scheme_colors)
    const colorDirection = [
      colorSchemeName ? `Selected color scheme name: ${colorSchemeName}.` : null,
      colorSchemeMood ? `Selected color scheme mood: ${colorSchemeMood}.` : null,
      colorSchemeColors.length > 0 ? `Selected color names: ${colorSchemeColors.join(", ")}.` : null,
    ].filter(Boolean).join(" ")

    const generatedPrompt = [
      `Create a professional music logo for the artist/band name "${artistName}".`,
      `The exact readable typography text must be "${artistName}" and nothing else.`,
      `Selected genres: ${genres}.`,
      `Artist context: ${artistBio}.`,
      colorDirection,
      "Use readable typography, a centered composition, square logo format, strong contrast, and high-quality JPG-style output.",
      "No extra words, no misspellings, no incorrect letters, no placeholder text.",
    ].filter(Boolean).join(" ")

    let generatedImages
    try {
      generatedImages = await generateIdeogramImages({
        apiKey,
        prompt: generatedPrompt,
        aspectRatio: "1x1",
        count: 4,
        styleType: "DESIGN",
      })
    } catch (error) {
      const message = error instanceof IdeogramGenerationError
        ? error.message
        : "Logo generation failed."
      console.error("Ideogram artist logo generation failed:", error)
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

    const savedLogos = []
    const saveFailures: string[] = []
    const timestamp = Date.now()

    for (const [index, image] of generatedImages.entries()) {
      const imageUrl = image?.url

      if (!imageUrl) {
        saveFailures.push(`Generated logo ${index + 1} is missing a URL.`)
        console.error(`Generated logo ${index} is missing a URL.`)
        continue
      }

      let downloadedImage
      try {
        downloadedImage = await downloadExternalImage(imageUrl)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown download error."
        saveFailures.push(`Generated logo ${index + 1} could not be downloaded: ${message}`)
        console.error(`Generated logo ${index} could not be downloaded:`, error)
        continue
      }
      const storagePath = `${artistId}/logo-${timestamp}-${index}.${downloadedImage.extension}`

      const { error: uploadError } = await supabaseAdmin.storage
        .from("artist-logos")
        .upload(storagePath, downloadedImage.bytes, {
          contentType: downloadedImage.contentType,
          upsert: false,
        })

      if (uploadError) {
        saveFailures.push(`Generated logo ${index + 1} could not be uploaded to storage: ${uploadError.message}`)
        console.error(`Generated logo ${index} could not be stored:`, uploadError.message)
        continue
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from("artist-logos")
        .getPublicUrl(storagePath)

      const publicUrl = publicUrlData.publicUrl

      const { data: savedLogo, error: insertError } = await supabaseAdmin
        .from("artist_logos")
        .insert({
          artist_id: artistId,
          image_url: publicUrl,
          prompt: generatedPrompt,
        })
        .select("id, artist_id, image_url, prompt, created_at")
        .single()

      if (insertError) {
        await supabaseAdmin.storage.from("artist-logos").remove([storagePath])
        saveFailures.push(`Generated logo ${index + 1} record could not be saved: ${insertError.message}`)
        console.error(`Generated logo ${index} record could not be saved:`, insertError.message)
        continue
      }

      savedLogos.push(savedLogo)
    }

    if (savedLogos.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Could not save generated logo options.",
          details: saveFailures,
        },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      prompt: generatedPrompt,
      count: savedLogos.length,
      logos: savedLogos,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 }
    )
  }
}

async function getAuthenticatedUserId(request: NextRequest): Promise<string | null> {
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
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return null
  }

  return user.id
}

function normalizeValueList(value: string[] | string | null | undefined): string[] {
  if (Array.isArray(value)) return value.filter(Boolean)
  if (!value) return []

  const trimmed = value.trim()
  if (!trimmed) return []

  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string")
    }
  } catch {
    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return []
}
