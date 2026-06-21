import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const RELEASE_ARTWORK_BUCKET = "release-artwork"
const VALID_SOURCE_TYPES = ["album_art", "artist_photo", "release_banner"] as const

type CanvasSourceType = typeof VALID_SOURCE_TYPES[number]

type SelectedAsset = {
  type: CanvasSourceType | "none"
  id: string | null
  url: string | null
  storagePath: string | null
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
  genres?: string[] | string | null
  short_bio?: string | null
}

type TextTaskRow = {
  user_input: string | null
  ai_output: string | null
}

type TrackAnalysisRow = {
  genre_tags?: unknown
  subgenre_tags?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  energy_level?: unknown
  transformer_caption?: unknown
}

type CanvasMotionIdea = {
  id: "breathing" | "pulsing" | "drifting"
  title: string
  loopStyle: "Breathing" | "Pulsing" | "Drifting" | "Oscillating" | "Parallax"
  motionIdea: string
}

type CanvasCropPlan = {
  focusX: number
  focusY: number
  reason: string
  preserve: string[]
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
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
    const sourceType = isCanvasSourceType(body?.sourceType) ? body.sourceType : null
    const selectedAsset = parseSelectedAsset(body?.selectedAsset)

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
        { status: 400 }
      )
    }

    if (!sourceType) {
      return NextResponse.json(
        { success: false, error: "Choose an image source before suggesting motion ideas." },
        { status: 400 }
      )
    }

    if (selectedAsset.type !== sourceType) {
      return NextResponse.json(
        { success: false, error: "Selected asset does not match the source type." },
        { status: 400 }
      )
    }

    if (!selectedAsset.storagePath && !selectedAsset.url) {
      return NextResponse.json(
        { success: false, error: "Selected source does not have an image to analyze." },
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

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id, artist_id, title, release_date")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("Canvas prompt release validation failed:", releaseError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate release ownership." },
        { status: 500 }
      )
    }

    const releaseContext = release as ReleaseRow | null

    if (!releaseContext) {
      return NextResponse.json(
        { success: false, error: "Release not found." },
        { status: 404 }
      )
    }

    const imageUrl = await resolveImageUrl(selectedAsset, user.id, releaseContext.id)

    if (!imageUrl) {
      return NextResponse.json(
        { success: false, error: "Could not resolve selected image URL." },
        { status: 400 }
      )
    }

    const [{ data: artist }, { data: trackAnalysis }, { data: songDescription }] = await Promise.all([
      releaseContext.artist_id
        ? supabase
            .from("artists")
            .select("artist_name, artist_type, genres, short_bio")
            .eq("id", releaseContext.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("track_analysis")
        .select("genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level, transformer_caption")
        .eq("release_id", releaseContext.id)
        .maybeSingle(),
      supabase
        .from("release_tasks")
        .select("user_input, ai_output")
        .eq("release_id", releaseContext.id)
        .eq("user_id", user.id)
        .eq("task_code", "generate_song_description")
        .maybeSingle(),
    ])

    const openai = new OpenAI({ apiKey })
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: buildCanvasPromptInstructions({
                sourceType,
                release: releaseContext,
                artist: artist as ArtistRow | null,
                trackAnalysis: trackAnalysis as TrackAnalysisRow | null,
                songDescription: songDescription as TextTaskRow | null,
              }),
            },
            {
              type: "input_image",
              image_url: imageUrl,
              detail: "high",
            },
          ],
        },
      ],
    })

    const { motionIdeas, canvasCropPlan } = parseCanvasIdeasResponse(response.output_text)

    if (motionIdeas.length !== 3 || !canvasCropPlan) {
      console.error("Canvas motion idea generation returned invalid options:", response.output_text)
      return NextResponse.json(
        { success: false, error: "OpenAI did not return three valid motion ideas and a crop plan." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      motionIdeas,
      canvasCropPlan,
    })
  } catch (error) {
    console.error("Canvas motion idea generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not suggest motion ideas." },
      { status: 500 }
    )
  }
}

function isCanvasSourceType(value: unknown): value is CanvasSourceType {
  return typeof value === "string" && VALID_SOURCE_TYPES.includes(value as CanvasSourceType)
}

function parseSelectedAsset(value: unknown): SelectedAsset {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      type: "none",
      id: null,
      url: null,
      storagePath: null,
    }
  }

  const record = value as Record<string, unknown>

  return {
    type: isCanvasSourceType(record.type) ? record.type : "none",
    id: typeof record.id === "string" ? record.id : null,
    url: typeof record.url === "string" ? record.url : null,
    storagePath: typeof record.storagePath === "string" ? record.storagePath : null,
  }
}

async function resolveImageUrl(asset: SelectedAsset, userId: string, releaseId: string): Promise<string | null> {
  if (asset.storagePath) {
    const expectedPrefix = `${userId}/${releaseId}/`

    if (!asset.storagePath.startsWith(expectedPrefix)) {
      console.error("Canvas prompt rejected storage path outside release folder.", {
        releaseId,
        assetType: asset.type,
      })
      return null
    }

    const { data, error } = await supabaseAdmin.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(asset.storagePath, 10 * 60)

    if (error) {
      console.error("Canvas prompt signed URL creation failed:", error.message)
      return null
    }

    return data.signedUrl
  }

  if (asset.url && /^https?:\/\//i.test(asset.url)) {
    return asset.url
  }

  return null
}

function buildCanvasPromptInstructions({
  sourceType,
  release,
  artist,
  trackAnalysis,
  songDescription,
}: {
  sourceType: CanvasSourceType
  release: ReleaseRow
  artist: ArtistRow | null
  trackAnalysis: TrackAnalysisRow | null
  songDescription: TextTaskRow | null
}): string {
  return [
    "Analyze the supplied image and write exactly three different editable visual motion ideas for a professional Spotify Canvas concept.",
    "The motion ideas are user-facing creative direction, not provider/API prompts.",
    "They should work for photographic artist images, album art, release banners, abstract artwork, atmospheric scenes, and illustrated artwork.",
    "Avoid wording that implies cartoon animation unless the source image itself is clearly cartoon or illustrated.",
    "",
    "Return only valid JSON in this exact shape:",
    JSON.stringify({
      motionIdeas: [
        { id: "breathing", title: "Breathing Atmosphere", loopStyle: "Breathing", motionIdea: "..." },
        { id: "pulsing", title: "Pulsing Light", loopStyle: "Pulsing", motionIdea: "..." },
        { id: "drifting", title: "Drifting Depth", loopStyle: "Drifting", motionIdea: "..." },
      ],
      canvasCropPlan: {
        focusX: 0.5,
        focusY: 0.5,
        reason: "Short explanation of why this 9:16 crop center preserves the most important visual information.",
        preserve: ["main subject", "title text"],
      },
    }),
    "",
    "Motion idea priority order:",
    "1. Loopability",
    "2. Preservation of artwork",
    "3. Visual appeal",
    "",
    "Generate three ideas with noticeably different loop styles.",
    "Allowed loopStyle values: Breathing, Pulsing, Drifting, Oscillating, Parallax.",
    "Use exactly one allowed loopStyle per idea.",
    "",
    "Each motion idea must be 4-7 concise sentences and focus only on creative direction:",
    "- Describe visual focus",
    "- Describe subject or scene movement",
    "- Describe camera movement",
    "- Describe atmosphere and lighting",
    "- Describe energy level",
    "- Describe motion style",
    "- Describe elements to preserve",
    "- Describe things to avoid",
    "- Make the motion clearly loopable",
    "- Prefer cyclic motion that returns close to the starting composition",
    "- Keep the main subject and composition recognizable",
    "- Avoid chaotic motion",
    "- Avoid scene cuts",
    "- Avoid one-way camera moves that end far from the starting frame",
    "- Favor subtle motion, atmospheric movement, depth, light changes, and gentle motion layers",
    "- Avoid extra characters unless clearly appropriate",
    "- Avoid full camera rotations, camera orbits, spinning subjects, dramatic cinematic shots, fast movement, and high-energy transitions",
    "- Avoid words and phrases like epic, cinematic, high-energy, dramatic camera move, and trailer-style",
    sourceType === "artist_photo" ? "- Preserve face identity and do not alter facial features" : "",
    sourceType === "album_art" || sourceType === "release_banner" ? "- If the image contains typography, avoid warping or morphing the text" : "",
    "",
    "Crop plan goals:",
    "- Analyze what visual element matters most in the supplied image.",
    "- Recommend where a 9:16 crop should be centered so that the important subject, face, title text, logo, or core composition remains visible.",
    "- focusX and focusY must be numbers from 0.0 to 1.0, where 0.0 is left/top and 1.0 is right/bottom.",
    "- If the image is square or wide, choose a focus point that keeps the main subject readable in a vertical crop.",
    "- If the image contains text, include important readable text in preserve.",
    "- If the image contains a face, include face in preserve and keep focus near the face.",
    "- Keep reason under 180 characters.",
    "- Preserve should contain 1-5 short strings.",
    "",
    "Do not include technical output/provider settings in the visible idea text. Forbidden visible terms include: duration, 3-8 seconds, 8-second, vertical, 9:16, MP4, no audio, Spotify Canvas, output format, resolution, Kling.",
    "",
    "Release context:",
    `Release title: ${release.title}`,
    `Artist name: ${artist?.artist_name ?? "Unknown"}`,
    `Artist type: ${artist?.artist_type ?? "Unknown"}`,
    `Genres: ${formatContextValue(artist?.genres)}`,
    `Artist bio: ${artist?.short_bio ?? "Not provided"}`,
    `Track analysis genres: ${formatContextValue(trackAnalysis?.genre_tags)}`,
    `Track analysis subgenres: ${formatContextValue(trackAnalysis?.subgenre_tags)}`,
    `Track analysis moods: ${formatContextValue(trackAnalysis?.mood_tags)}`,
    `Advanced moods: ${formatContextValue(trackAnalysis?.mood_advanced_tags)}`,
    `Energy level: ${formatContextValue(trackAnalysis?.energy_level)}`,
    `Cyanite caption: ${formatContextValue(trackAnalysis?.transformer_caption)}`,
    `Song description: ${songDescription?.ai_output ?? songDescription?.user_input ?? "Not provided"}`,
  ].filter(Boolean).join("\n")
}

function parseCanvasIdeasResponse(value: string): { motionIdeas: CanvasMotionIdea[]; canvasCropPlan: CanvasCropPlan | null } {
  const cleaned = value.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim()
  const parsed = JSON.parse(cleaned) as { motionIdeas?: unknown; canvasCropPlan?: unknown }

  return {
    motionIdeas: parseMotionIdeas(parsed.motionIdeas),
    canvasCropPlan: parseCanvasCropPlan(parsed.canvasCropPlan),
  }
}

function parseMotionIdeas(value: unknown): CanvasMotionIdea[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((item): CanvasMotionIdea[] => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return []

    const record = item as Record<string, unknown>
    const id = record.id

    if (id !== "breathing" && id !== "pulsing" && id !== "drifting") return []

    const title = typeof record.title === "string" ? record.title.trim() : ""
    const loopStyle = parseLoopStyle(record.loopStyle)
    const motionIdea = typeof record.motionIdea === "string" ? record.motionIdea.trim() : ""

    if (!title || !loopStyle || !motionIdea) return []

    return [{ id, title, loopStyle, motionIdea }]
  })
}

function parseLoopStyle(value: unknown): CanvasMotionIdea["loopStyle"] | null {
  if (value === "Breathing" || value === "Pulsing" || value === "Drifting" || value === "Oscillating" || value === "Parallax") {
    return value
  }

  return null
}

function parseCanvasCropPlan(value: unknown): CanvasCropPlan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const focusX = clampUnitNumber(record.focusX)
  const focusY = clampUnitNumber(record.focusY)
  const reason = typeof record.reason === "string" ? record.reason.trim() : ""
  const preserve = Array.isArray(record.preserve)
    ? record.preserve.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : []

  if (focusX === null || focusY === null || !reason) return null

  return {
    focusX,
    focusY,
    reason,
    preserve,
  }
}

function clampUnitNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value)
      : Number.NaN

  if (!Number.isFinite(parsed)) return null
  return Math.min(1, Math.max(0, parsed))
}

function formatContextValue(value: unknown): string {
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string").join(", ") || "Not provided"
  if (typeof value === "string") return value || "Not provided"
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return "Not provided"
}
