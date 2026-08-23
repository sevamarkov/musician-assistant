import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalImage } from "@/lib/external-image"
import { generateIdeogramImages, IdeogramGenerationError } from "@/lib/ideogram"
import { buildAlbumArtGenerationInput } from "@/lib/album-art-prompt"

export const runtime = "nodejs"
export const maxDuration = 60

const ALBUM_ART_TASK_CODE = "create_album_art"
const RELEASE_ARTWORK_BUCKET = "release-artwork"
const MAX_ATTEMPTS_PER_DAY = 5
const DAY_MS = 24 * 60 * 60 * 1000

type AlbumArtTaskRow = {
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
}

type ArtistRow = {
  artist_name: string | null
}

type ArtistBrandingRow = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
}

type TrackAnalysisRow = {
  genre_tags?: unknown
  subgenre_tags?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  energy_level?: unknown
}

type GeneratedArtworkOption = {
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
      console.error("Album art task validation failed:", taskError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate album art task." },
        { status: 500 }
      )
    }

    const albumArtTask = task as AlbumArtTaskRow | null

    if (!albumArtTask || albumArtTask.task_code !== ALBUM_ART_TASK_CODE) {
      return NextResponse.json(
        { success: false, error: "Album art task not found." },
        { status: 404 }
      )
    }

    const now = new Date()
    const recentAttempts = getRecentAttemptLog(albumArtTask.generation_attempt_log, now)

    if (recentAttempts.length >= MAX_ATTEMPTS_PER_DAY) {
      return NextResponse.json(
        {
          success: false,
          error: "You have reached the album art generation limit for this task. Please try again later.",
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
      .eq("id", albumArtTask.id)
      .eq("user_id", user.id)

    if (attemptUpdateError) {
      console.error("Album art attempt log update failed:", attemptUpdateError.message)
      return NextResponse.json(
        { success: false, error: "Could not record album art generation attempt." },
        { status: 500 }
      )
    }

    const { data: release, error: releaseError } = await supabaseAdmin
      .from("releases")
      .select("id, user_id, artist_id, title")
      .eq("id", albumArtTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError || !release) {
      return NextResponse.json(
        { success: false, error: releaseError?.message ?? "Release not found." },
        { status: releaseError ? 500 : 404 }
      )
    }

    const releaseRow = release as ReleaseRow
    const [{ data: artist }, { data: branding }, { data: trackAnalysis }] = await Promise.all([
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
        .from("track_analysis")
        .select("genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level")
        .eq("release_id", releaseRow.id)
        .maybeSingle(),
    ])

    const generationInput = buildAlbumArtGenerationInput({
      userIdea: promptText,
      selectedChips,
      artistName: (artist as ArtistRow | null)?.artist_name,
      releaseTitle: releaseRow.title,
      branding: branding as ArtistBrandingRow | null,
      trackAnalysis: trackAnalysis as TrackAnalysisRow | null,
    })

    let generatedImages: Array<{ url: string }>
    try {
      generatedImages = await generateIdeogramImages({
        apiKey,
        prompt: generationInput.prompt,
        aspectRatio: "1x1",
        count: 2,
        negativePrompt: generationInput.negativePrompt,
        colorPalette: generationInput.colorPalette,
      })
    } catch (error) {
      const message = error instanceof IdeogramGenerationError
        ? error.message
        : "Image generation failed. Please try again."
      return NextResponse.json({ success: false, error: message }, { status: 502 })
    }

    const options: GeneratedArtworkOption[] = []
    const uniquePrefix = `${Date.now()}-${crypto.randomUUID()}`

    for (const [index, image] of generatedImages.slice(0, 2).entries()) {
      const imageUrl = image?.url

      if (typeof imageUrl !== "string") continue

      let downloadedImage: Awaited<ReturnType<typeof downloadExternalImage>>
      try {
        downloadedImage = await downloadExternalImage(imageUrl)
      } catch (error) {
        console.error("Album art image download failed:", error)
        continue
      }
      const storagePath = `${user.id}/${releaseRow.id}/artwork/temp/${uniquePrefix}-${index}.${downloadedImage.extension}`
      const { error: uploadError } = await supabaseAdmin.storage
        .from(RELEASE_ARTWORK_BUCKET)
        .upload(storagePath, downloadedImage.bytes, {
          contentType: downloadedImage.contentType,
          upsert: false,
        })

      if (uploadError) {
        console.error("Album art temp upload failed:", uploadError.message)
        continue
      }

      const { data: signedUrlData, error: signedUrlError } = await supabaseAdmin.storage
        .from(RELEASE_ARTWORK_BUCKET)
        .createSignedUrl(storagePath, 60 * 60)

      if (signedUrlError) {
        console.error("Album art signed URL failed:", signedUrlError.message)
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
        { success: false, error: "Could not save generated artwork options." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      prompt: generationInput.prompt,
      options,
      attemptsRemaining: Math.max(0, MAX_ATTEMPTS_PER_DAY - nextAttemptLog.length),
    })
  } catch (error) {
    console.error("Album art generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate album art." },
      { status: 500 }
    )
  }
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
