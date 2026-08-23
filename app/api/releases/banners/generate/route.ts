import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalImage } from "@/lib/external-image"
import { buildBannerGenerationInput } from "@/lib/banner-prompt"
import {
  generateIdeogramImages,
  IdeogramGenerationError,
  isIdeogramReferenceRejection,
} from "@/lib/ideogram"
import {
  getOwnedFinalAlbumArtPath,
  prepareAlbumArtStyleReference,
} from "@/lib/banner-style-reference"

export const runtime = "nodejs"
export const maxDuration = 60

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
}

type ArtistBrandingRow = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
}

type AlbumArtTaskRow = {
  ai_output: string | null
  status: string
}

type TrackAnalysisRow = {
  genre_tags?: unknown
  subgenre_tags?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  energy_level?: unknown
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
        { success: false, error: "Could not validate banner task." },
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
        { success: false, error: releaseError ? "Could not validate release ownership." : "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    const releaseRow = release as ReleaseRow
    const [{ data: artist }, { data: branding }, { data: albumArt }, { data: trackAnalysis }] = await Promise.all([
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artists")
            .select("artist_name")
            .eq("id", releaseRow.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artist_branding")
            .select("color_scheme_name, color_scheme_mood, color_scheme_colors")
            .eq("artist_id", releaseRow.artist_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("release_tasks")
        .select("ai_output, status")
        .eq("release_id", releaseRow.id)
        .eq("user_id", user.id)
        .eq("task_code", "create_album_art")
        .maybeSingle(),
      supabaseAdmin
        .from("track_analysis")
        .select("genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level")
        .eq("release_id", releaseRow.id)
        .maybeSingle(),
    ])

    const wantsAlbumArtReference = selectedChips.includes("Use album art as inspiration")
    const styleReference = wantsAlbumArtReference
      ? await loadAlbumArtStyleReference({
          userId: user.id,
          releaseId: releaseRow.id,
          albumArt: albumArt as AlbumArtTaskRow | null,
        })
      : null
    const bannerContext = {
      userIdea: promptText,
      selectedChips,
      artistName: (artist as ArtistRow | null)?.artist_name,
      releaseTitle: releaseRow.title,
      formattedReleaseDate: formatReleaseDate(releaseRow.release_date),
      branding: branding as ArtistBrandingRow | null,
      trackAnalysis: trackAnalysis as TrackAnalysisRow | null,
    }
    let generationInput = buildBannerGenerationInput({
      ...bannerContext,
      hasAlbumArtReference: Boolean(styleReference),
    })
    let referenceApplied = Boolean(styleReference)

    let generatedImages: Array<{ url: string }>
    try {
      generatedImages = await generateIdeogramImages({
        apiKey,
        prompt: generationInput.prompt,
        aspectRatio: "16x9",
        count: 2,
        styleType: styleReference ? "AUTO" : "DESIGN",
        negativePrompt: generationInput.negativePrompt,
        colorPalette: generationInput.colorPalette,
        styleReferenceImages: styleReference ? [styleReference] : undefined,
      })
    } catch (error) {
      const canRetryWithoutReference = (
        styleReference &&
        isIdeogramReferenceRejection(error)
      )
      if (canRetryWithoutReference) {
        generationInput = buildBannerGenerationInput({
          ...bannerContext,
          hasAlbumArtReference: false,
        })
        referenceApplied = false
        try {
          generatedImages = await generateIdeogramImages({
            apiKey,
            prompt: generationInput.prompt,
            aspectRatio: "16x9",
            count: 2,
            negativePrompt: generationInput.negativePrompt,
            colorPalette: generationInput.colorPalette,
          })
        } catch (fallbackError) {
          const message = fallbackError instanceof IdeogramGenerationError
            ? fallbackError.message
            : "Banner generation failed. Please try again."
          return NextResponse.json({ success: false, error: message }, { status: 502 })
        }
      } else {
        const message = error instanceof IdeogramGenerationError
          ? error.message
          : "Banner generation failed. Please try again."
        return NextResponse.json({ success: false, error: message }, { status: 502 })
      }
    }

    const options: BannerOption[] = []
    const uniquePrefix = `${Date.now()}-${crypto.randomUUID()}`

    for (const [index, image] of generatedImages.slice(0, 2).entries()) {
      const imageUrl = image?.url
      if (typeof imageUrl !== "string") continue

      let downloadedImage: Awaited<ReturnType<typeof downloadExternalImage>>
      try {
        downloadedImage = await downloadExternalImage(imageUrl)
      } catch (error) {
        console.error("Release banner image download failed:", error)
        continue
      }
      const storagePath = `${user.id}/${releaseRow.id}/banners/temp/${uniquePrefix}-${index}.${downloadedImage.extension}`
      const { error: uploadError } = await supabaseAdmin.storage
        .from(RELEASE_ARTWORK_BUCKET)
        .upload(storagePath, downloadedImage.bytes, {
          contentType: downloadedImage.contentType,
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
      prompt: generationInput.prompt,
      options,
      referenceApplied,
      attemptsRemaining: Math.max(0, MAX_ATTEMPTS_PER_DAY - nextAttemptLog.length),
    })
  } catch (error) {
    console.error("Banner generation failed:", error)
    return NextResponse.json(
      { success: false, error: "Could not generate banners. Please try again." },
      { status: 500 }
    )
  }
}

async function loadAlbumArtStyleReference({
  userId,
  releaseId,
  albumArt,
}: {
  userId: string
  releaseId: string
  albumArt: AlbumArtTaskRow | null
}): Promise<{ blob: Blob; filename: string } | null> {
  const storagePath = getOwnedFinalAlbumArtPath({
    userId,
    releaseId,
    status: albumArt?.status,
    storagePath: albumArt?.ai_output,
  })
  if (!storagePath) return null

  const { data, error } = await supabaseAdmin.storage
    .from(RELEASE_ARTWORK_BUCKET)
    .download(storagePath)
  if (error || !data) return null
  return prepareAlbumArtStyleReference(data, storagePath)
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
