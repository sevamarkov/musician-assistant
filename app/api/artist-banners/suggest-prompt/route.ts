import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import { buildBioPromptContext } from "@/lib/buildBioPrompts"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { ArtistProfile } from "@/types/artist"
import { MusicianAssessmentData } from "@/types/assessment"

export const runtime = "nodejs"

type ArtistBrandingRecord = {
  bio_interview?: unknown
  short_bio?: string | null
  long_bio?: string | null
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Missing OpenAI API key." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""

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

    const [
      { data: artist, error: artistError },
      { data: assessmentRow, error: assessmentError },
      { data: brandingRow, error: brandingError },
    ] = await Promise.all([
      supabaseAdmin
        .from("artists")
        .select("id, user_id, artist_type, artist_name, genres, country, short_bio, avatar_url")
        .eq("id", artistId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("artist_assessments")
        .select("assessment_data")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("artist_branding")
        .select("bio_interview, short_bio, long_bio, color_scheme_name, color_scheme_mood, color_scheme_colors")
        .eq("artist_id", artistId)
        .maybeSingle(),
    ])

    if (artistError || !artist) {
      return NextResponse.json(
        { success: false, error: artistError?.message ?? "Artist not found." },
        { status: artistError ? 500 : 404 }
      )
    }

    if (assessmentError) {
      return NextResponse.json(
        { success: false, error: "Unable to fetch artist assessment.", details: assessmentError.message },
        { status: 500 }
      )
    }

    if (brandingError) {
      return NextResponse.json(
        { success: false, error: "Unable to fetch artist branding.", details: brandingError.message },
        { status: 500 }
      )
    }

    const artistProfile = artist as ArtistProfile
    const branding = brandingRow as ArtistBrandingRecord | null
    const assessmentData =
      assessmentRow?.assessment_data && typeof assessmentRow.assessment_data === "object"
        ? (assessmentRow.assessment_data as Partial<MusicianAssessmentData>)
        : null

    const prompt = buildSuggestionPrompt({
      artistProfile,
      assessmentData,
      branding,
    })
    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: prompt,
    })
    const suggestion = response.output_text.trim()

    if (!suggestion) {
      return NextResponse.json(
        { success: false, error: "OpenAI returned an empty banner prompt suggestion." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      prompt: suggestion,
    })
  } catch (error) {
    console.error("Artist banner prompt suggestion failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not suggest a banner prompt." },
      { status: 500 }
    )
  }
}

function buildSuggestionPrompt({
  artistProfile,
  assessmentData,
  branding,
}: {
  artistProfile: ArtistProfile
  assessmentData: Partial<MusicianAssessmentData> | null
  branding: ArtistBrandingRecord | null
}): string {
  const savedBio = firstText(branding?.long_bio, branding?.short_bio, artistProfile.short_bio)
  const context = buildBioPromptContext({
    bioInterview: branding?.bio_interview ?? null,
    artistProfile,
    assessmentData,
  })
  const colorDirection = buildColorDirection(branding)

  return [
    "Analyze the artist biography, genre, artist profile, and assessment context below.",
    "Write one editable image-generation prompt for a wide artist banner/header image.",
    "The output must be 5-6 complete sentences, written as a direct creative prompt for image generation.",
    "Do not include a title, bullet points, markdown, numbering, or explanatory notes.",
    "The prompt should describe mood, composition, imagery, atmosphere, visual style, and safe horizontal banner framing.",
    "It should be useful for generating a professional artist profile header, press-kit banner, and ReleaseBud dashboard banner.",
    "Preserve truthfulness: do not invent achievements, locations, instruments, symbols, cultural references, or story details that are not supported by the context.",
    "If the saved branding colors exist, make them the primary palette direction and mention that supporting tones may be used only if they remain consistent.",
    "Avoid asking for tiny text. If typography is mentioned, make it large, minimal, and tasteful.",
    "",
    "ARTIST PROFILE:",
    `Name: ${artistProfile.artist_name}`,
    `Artist type: ${artistProfile.artist_type}`,
    `Genres: ${formatValueList(artistProfile.genres)}`,
    `Country: ${artistProfile.country ?? ""}`,
    "",
    savedBio ? `SAVED BIOGRAPHY:\n${savedBio}` : "SAVED BIOGRAPHY:\nNo saved biography text found; use assessment context instead.",
    "",
    colorDirection ? `SAVED BRAND COLORS:\n${colorDirection}` : "SAVED BRAND COLORS:\nNo saved brand colors found.",
    "",
    "ARTIST ASSESSMENT AND BIO INTERVIEW CONTEXT:",
    context || "No additional assessment context found.",
  ].join("\n")
}

function buildColorDirection(branding: ArtistBrandingRecord | null): string {
  const colors = normalizeValueList(branding?.color_scheme_colors)
  const parts = [
    branding?.color_scheme_name ? `Palette name: ${branding.color_scheme_name}` : null,
    branding?.color_scheme_mood ? `Palette mood: ${branding.color_scheme_mood}` : null,
    colors.length ? `Primary colors/hex codes: ${colors.join(", ")}` : null,
  ].filter(Boolean)

  return parts.join("\n")
}

function firstText(...values: Array<string | null | undefined>): string {
  return values.find((value) => value && value.trim().length > 0)?.trim() ?? ""
}

function formatValueList(value: unknown): string {
  return normalizeValueList(value).join(", ")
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
