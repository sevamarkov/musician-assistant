import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"
import OpenAI from "openai"
import { buildLongBioPrompt, buildShortBioPrompt } from "@/lib/buildBioPrompts"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { ArtistProfile } from "@/types/artist"
import { MusicianAssessmentData } from "@/types/assessment"

export const runtime = "nodejs"

type BioGenerationType = "short" | "long" | "both"

type ArtistBrandingRecord = {
  bio_interview?: unknown
  short_bio?: string | null
  long_bio?: string | null
  biography_generation_log?: unknown
}

type GeneratedBioResponse = {
  shortBio?: string
  longBio?: string
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Missing OpenAI API key" },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""
    const type = body?.type as BioGenerationType | undefined
    const dryRun = body?.dryRun === true
    const isRegeneration = body?.isRegeneration === true

    if (!artistId) {
      return NextResponse.json(
        { success: false, error: "Missing artistId" },
        { status: 400 }
      )
    }

    if (!isValidGenerationType(type)) {
      return NextResponse.json(
        { success: false, error: 'Invalid type. Use "short", "long", or "both".' },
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
        { success: false, error: authError?.message ?? "Unauthorized" },
        { status: 401 }
      )
    }

    const { data: artist, error: artistError } = await supabaseAdmin
      .from("artists")
      .select("id, user_id, artist_type, artist_name, genres, country, short_bio, avatar_url")
      .eq("id", artistId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (artistError) {
      return NextResponse.json(
        { success: false, error: "Unable to fetch artist profile", details: artistError.message },
        { status: 500 }
      )
    }

    if (!artist) {
      return NextResponse.json(
        { success: false, error: "Artist not found" },
        { status: 404 }
      )
    }

    const [
      { data: assessmentRow, error: assessmentError },
      { data: brandingRow, error: brandingError },
    ] = await Promise.all([
      supabaseAdmin
        .from("artist_assessments")
        .select("assessment_data")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("artist_branding")
        .select("bio_interview, short_bio, long_bio, biography_generation_log")
        .eq("artist_id", artistId)
        .maybeSingle(),
    ])

    if (assessmentError) {
      return NextResponse.json(
        { success: false, error: "Unable to fetch artist assessment", details: assessmentError.message },
        { status: 500 }
      )
    }

    if (brandingError) {
      return NextResponse.json(
        { success: false, error: "Unable to fetch artist branding", details: brandingError.message },
        { status: 500 }
      )
    }

    if (!brandingRow) {
      return NextResponse.json(
        { success: false, error: "Missing artist_branding row" },
        { status: 404 }
      )
    }

    const branding = brandingRow as ArtistBrandingRecord
    const bioInterview = branding.bio_interview

    if (!hasMeaningfulInterviewData(bioInterview)) {
      return NextResponse.json(
        { success: false, error: "Missing bio_interview data" },
        { status: 400 }
      )
    }

    const artistProfile = artist as ArtistProfile
    const assessmentData =
      assessmentRow?.assessment_data && typeof assessmentRow.assessment_data === "object"
        ? (assessmentRow.assessment_data as Partial<MusicianAssessmentData>)
        : null

    const now = new Date().toISOString()
    const nextGenerationLog = prepareGenerationLog(branding.biography_generation_log, type, isRegeneration, now)

    if (nextGenerationLog.limitReached) {
      return NextResponse.json(
        {
          success: false,
          error: "You have reached the regeneration limit for this bio type. Please try again later.",
          limitedTypes: nextGenerationLog.limitedTypes,
        },
        { status: 429 }
      )
    }

    if (!dryRun) {
      const { error: statusError } = await supabaseAdmin
        .from("artist_branding")
        .update({
          biography_status: "generating",
          updated_at: now,
        })
        .eq("artist_id", artistId)

      if (statusError) {
        return NextResponse.json(
          { success: false, error: "Unable to update biography status", details: statusError.message },
          { status: 500 }
        )
      }
    }

    const openai = new OpenAI({ apiKey })
    const generated: GeneratedBioResponse = {}

    if (type === "short" || type === "both") {
      const prompt = buildShortBioPrompt({ bioInterview, artistProfile, assessmentData })
      generated.shortBio = await generateBioText(openai, prompt)
    }

    if (type === "long" || type === "both") {
      const prompt = buildLongBioPrompt({ bioInterview, artistProfile, assessmentData })
      generated.longBio = await generateBioText(openai, prompt)
    }

    if (!dryRun) {
      const generatedAt = new Date().toISOString()
      const updatePayload = {
        ...(generated.shortBio ? { short_bio: generated.shortBio } : {}),
        ...(generated.longBio ? { long_bio: generated.longBio } : {}),
        biography_status: "generated",
        biography_last_generated: generatedAt,
        ...(isRegeneration ? { biography_generation_log: nextGenerationLog.log } : {}),
        updated_at: generatedAt,
      }

      const { error: updateError } = await supabaseAdmin
        .from("artist_branding")
        .update(updatePayload)
        .eq("artist_id", artistId)

      if (updateError) {
        return NextResponse.json(
          { success: false, error: "Generated bio, but failed to save it", details: updateError.message },
          { status: 500 }
        )
      }
    }

    return NextResponse.json({
      success: true,
      type,
      saved: !dryRun,
      generationLog: isRegeneration ? nextGenerationLog.log : undefined,
      ...generated,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: "OpenAI biography generation failed",
        details: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 }
    )
  }
}

function prepareGenerationLog(
  value: unknown,
  type: BioGenerationType,
  isRegeneration: boolean,
  timestamp: string
) {
  const log = normalizeGenerationLog(value)

  if (!isRegeneration) {
    return { log, limitReached: false, limitedTypes: [] as BioGenerationType[] }
  }

  const targetTypes = type === "both" ? (["short", "long"] as const) : ([type] as const)
  const limitedTypes = targetTypes.filter((targetType) => log[targetType].length >= 5)

  if (limitedTypes.length > 0) {
    return { log, limitReached: true, limitedTypes }
  }

  targetTypes.forEach((targetType) => {
    log[targetType] = [...log[targetType], timestamp]
  })

  return { log, limitReached: false, limitedTypes: [] as BioGenerationType[] }
}

function normalizeGenerationLog(value: unknown): { short: string[]; long: string[] } {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

  return {
    short: normalizeTimestampList(record.short, cutoff),
    long: normalizeTimestampList(record.long, cutoff),
  }
}

function normalizeTimestampList(value: unknown, cutoff: number): string[] {
  if (!Array.isArray(value)) return []

  return value.filter((item): item is string => {
    if (typeof item !== "string") return false
    const time = new Date(item).getTime()
    return Number.isFinite(time) && time >= cutoff
  })
}

function isValidGenerationType(value: unknown): value is BioGenerationType {
  return value === "short" || value === "long" || value === "both"
}

async function generateBioText(openai: OpenAI, prompt: string): Promise<string> {
  const response = await openai.responses.create({
    model: "gpt-4o-mini",
    input: prompt,
  })

  const text = response.output_text.trim()

  if (!text) {
    throw new Error("OpenAI returned an empty biography.")
  }

  return text
}

function hasMeaningfulInterviewData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false

  const visit = (item: unknown): boolean => {
    if (typeof item === "string") return item.trim().length > 0
    if (typeof item === "boolean") return item
    if (Array.isArray(item)) return item.some(visit)
    if (item && typeof item === "object") {
      return Object.entries(item).some(([key, nested]) => key !== "mode" && visit(nested))
    }
    return false
  }

  return visit(value)
}
