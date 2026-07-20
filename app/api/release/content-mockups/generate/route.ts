import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { downloadExternalImageAsWebp } from "@/lib/external-image"

export const runtime = "nodejs"

const RELEASE_TASK_SELECT_COLUMNS = "id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at"
const SOCIAL_PUBLISHING_TASK_CODES = ["content_1", "content_2", "content_3", "content_4", "content_5", "content_6", "release_content", "post_release_1", "post_release_2", "post_release_3"]
const CONTENT_MOCKUPS_BUCKET = "release-content-mockups"
const MAX_ATTEMPTS_PER_DAY = 5
const DAY_MS = 24 * 60 * 60 * 1000

type ReleaseTaskRow = {
  id: string
  release_id: string
  user_id: string
  title: string
  description: string | null
  task_code: string | null
  user_input: string | null
  ai_output: string | null
  generation_attempt_log: unknown
}

type ReleaseRow = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  release_date: string | null
  slug?: string | null
}

type ArtistRow = {
  artist_name?: string | null
  artist_type?: string | null
  avatar_url?: string | null
}

type BrandingRow = {
  color_scheme_name?: string | null
  color_scheme_mood?: string | null
  color_scheme_colors?: string[] | string | null
  selected_logo_id?: string | null
  selected_banner_id?: string | null
}

type SocialPublishingOutput = {
  creativeBrief?: Record<string, unknown>
  script?: {
    sceneSuggestions?: string
    caption?: string
    onScreenText?: string
    voiceover?: string
    hashtags?: unknown
    postingNotes?: string
  }
  visualDirection?: {
    assetRecommendation?: string
    composition?: string
    textPlacement?: string
    style?: string
    colors?: string
    ideogramPromptDraft?: string
  }
  mockupVersion?: number
  mockupFormat?: SocialMockupFormat
  mockupPrompts?: MockupPrompt[]
  mockups?: SocialPublishingMockup[]
}

type SocialMockupFormat = "reel" | "post"

type MockupPrompt = {
  type: "opening" | "middle" | "closing" | "option_1" | "option_2" | "option_3"
  sourceScene: string
  prompt: string
  includeText: boolean
  textOverlay: string | null
  assetReference: string | null
}

type SocialPublishingMockup = {
  id: string
  previewType: SocialMockupFormat
  shotType?: "opening" | "middle" | "closing"
  optionNumber?: number
  sceneSource: string
  prompt: string
  imagePath: string
  imageUrl: string
  createdAt: string
}

type MockupPlan = {
  previewType: SocialMockupFormat
  shotType?: SocialPublishingMockup["shotType"]
  optionNumber?: number
  sceneSource: string
  promptType: MockupPrompt["type"]
}

type AssetContext = {
  albumArtPath: string | null
  releaseBannerPath: string | null
  artistBannerUrl: string | null
  artistLogoUrl: string | null
  artistAvatarUrl: string | null
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.IDEOGRAM_API_KEY
    if (!apiKey) {
      return NextResponse.json({ success: false, error: "Missing Ideogram API key." }, { status: 500 })
    }
    const openaiApiKey = process.env.OPENAI_API_KEY
    if (!openaiApiKey) {
      return NextResponse.json({ success: false, error: "Missing OpenAI API key." }, { status: 500 })
    }

    const body = await request.json().catch(() => null)
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
    if (!taskId) {
      return NextResponse.json({ success: false, error: "Missing taskId." }, { status: 400 })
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
      return NextResponse.json({ success: false, error: authError?.message ?? "Unauthorized." }, { status: 401 })
    }

    const { data: task, error: taskError } = await supabaseAdmin
      .from("release_tasks")
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError || !task) {
      return NextResponse.json({ success: false, error: taskError?.message ?? "Social publishing task not found." }, { status: taskError ? 500 : 404 })
    }

    const publishingTask = task as ReleaseTaskRow
    if (!publishingTask.task_code || !SOCIAL_PUBLISHING_TASK_CODES.includes(publishingTask.task_code)) {
      return NextResponse.json({ success: false, error: "This task cannot generate social content mockups." }, { status: 400 })
    }

    const aiOutput = parseAiOutput(publishingTask.ai_output)
    if (!hasMockupSource(aiOutput)) {
      return NextResponse.json({ success: false, error: "Generate the social publishing script and visual direction before creating mockups." }, { status: 400 })
    }

    const now = new Date()
    const recentAttempts = getRecentAttemptLog(publishingTask.generation_attempt_log, now)
    if (recentAttempts.length >= MAX_ATTEMPTS_PER_DAY) {
      return NextResponse.json(
        {
          success: false,
          error: "You have reached the social mockup generation limit for this task. Please try again later.",
          attemptsRemaining: 0,
        },
        { status: 429 }
      )
    }

    const acceptedAttempt = {
      created_at: now.toISOString(),
      kind: "social_content_mockups",
    }
    const nextAttemptLog = [...recentAttempts, acceptedAttempt]

    const { data: release, error: releaseError } = await supabaseAdmin
      .from("releases")
      .select("id, user_id, artist_id, title, release_date, slug")
      .eq("id", publishingTask.release_id)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError || !release) {
      return NextResponse.json({ success: false, error: releaseError?.message ?? "Release not found." }, { status: releaseError ? 500 : 404 })
    }

    const releaseRow = release as ReleaseRow
    const [{ data: artist }, { data: branding }, { data: albumArtTask }, { data: releaseBannerTask }, { data: trackAnalysis }, { data: trackStory }, { data: songDescription }] = await Promise.all([
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artists")
            .select("artist_name, artist_type, avatar_url")
            .eq("id", releaseRow.artist_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      releaseRow.artist_id
        ? supabaseAdmin
            .from("artist_branding")
            .select("color_scheme_name, color_scheme_mood, color_scheme_colors, selected_logo_id, selected_banner_id")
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
        .select("ai_output")
        .eq("release_id", releaseRow.id)
        .eq("user_id", user.id)
        .eq("task_code", "create_banners")
        .maybeSingle(),
      supabaseAdmin
        .from("track_analysis")
        .select("genre_tags, advanced_genre_tags, subgenre_tags, mood_tags, mood_advanced_tags, energy_level, voice_presence_profile, instrument_tags, transformer_caption, lyrics_formatted")
        .eq("release_id", releaseRow.id)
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
    ])

    const brandingRow = branding as BrandingRow | null
    const assetContext = await loadAssetContext({
      userId: user.id,
      artistId: releaseRow.artist_id,
      artist: artist as ArtistRow | null,
      branding: brandingRow,
      albumArtTaskOutput: typeof albumArtTask?.ai_output === "string" ? albumArtTask.ai_output : null,
      releaseBannerTaskOutput: typeof releaseBannerTask?.ai_output === "string" ? releaseBannerTask.ai_output : null,
    })

    const scenes = splitSceneSuggestions(aiOutput.script?.sceneSuggestions ?? "")
    const mockupFormat = normalizeSocialContentFormat(
      typeof aiOutput.creativeBrief?.format === "string" ? aiOutput.creativeBrief.format : "",
      scenes
    )
    const plans = mockupFormat === "reel"
      ? selectReelShotPlans(scenes, aiOutput)
      : selectPostOptionPlans(aiOutput, publishingTask)
    const directedPrompts = await createDirectedMockupPrompts({
      openaiApiKey,
      mockupFormat,
      plans,
      aiOutput,
      task: publishingTask,
      release: releaseRow,
      artist: artist as ArtistRow | null,
      branding: brandingRow,
      assetContext,
      trackAnalysis: trackAnalysis as Record<string, unknown> | null,
      trackStory: trackStory as { user_input: string | null; ai_output: string | null } | null,
      songDescription: songDescription as { user_input: string | null; ai_output: string | null } | null,
    })

    if (!directedPrompts.success) {
      return NextResponse.json({ success: false, error: directedPrompts.error }, { status: 500 })
    }

    const createdAt = now.toISOString()
    const batchId = `${Date.now()}-${crypto.randomUUID()}`
    const mockups: SocialPublishingMockup[] = []
    const failedPrompts: Array<{ type: string; error: string }> = []

    for (const plan of plans) {
      const directedPrompt = directedPrompts.prompts.find((prompt) => prompt.type === plan.promptType)
      if (!directedPrompt?.prompt) {
        failedPrompts.push({ type: plan.promptType, error: "No directed prompt returned." })
        continue
      }

      const formData = new FormData()
      formData.append("prompt", directedPrompt.prompt)
      formData.append("rendering_speed", "TURBO")
      formData.append("aspect_ratio", mockupFormat === "reel" ? "9x16" : "4x5")
      formData.append("style_type", "DESIGN")
      formData.append("num_images", "1")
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
        console.error("Ideogram social mockup generation failed:", ideogramResult)
        failedPrompts.push({ type: plan.promptType, error: "Ideogram generation failed." })
        continue
      }

      const imageUrl = Array.isArray(ideogramResult?.data) ? ideogramResult.data[0]?.url : null
      if (typeof imageUrl !== "string") {
        failedPrompts.push({ type: plan.promptType, error: "Ideogram returned no image URL." })
        continue
      }

      let imageBytes: Buffer
      try {
        imageBytes = await downloadExternalImageAsWebp(imageUrl)
      } catch {
        failedPrompts.push({ type: plan.promptType, error: "Could not download Ideogram image." })
        continue
      }
      const pathLabel = plan.previewType === "post" ? `option-${plan.optionNumber ?? mockups.length + 1}` : plan.shotType ?? `mockup-${mockups.length + 1}`
      const storagePath = `${user.id}/${releaseRow.id}/${publishingTask.task_code}/${batchId}-${pathLabel}.webp`
      const { error: uploadError } = await supabaseAdmin.storage
        .from(CONTENT_MOCKUPS_BUCKET)
        .upload(storagePath, imageBytes, {
          contentType: "image/webp",
          upsert: false,
        })

      if (uploadError) {
        console.error("Social content mockup upload failed:", uploadError.message)
        failedPrompts.push({ type: plan.promptType, error: "Could not upload generated image." })
        continue
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from(CONTENT_MOCKUPS_BUCKET)
        .getPublicUrl(storagePath)

      mockups.push({
        id: crypto.randomUUID(),
        previewType: plan.previewType,
        shotType: plan.shotType,
        optionNumber: plan.optionNumber,
        sceneSource: directedPrompt.sourceScene || plan.sceneSource,
        prompt: directedPrompt.prompt,
        imagePath: storagePath,
        imageUrl: publicUrlData.publicUrl,
        createdAt,
      })
    }

    if (mockups.length === 0) {
      const nextAiOutput = {
        ...aiOutput,
        mockupVersion: 2,
        mockupFormat,
        mockupPrompts: directedPrompts.prompts,
      }

      await supabaseAdmin
        .from("release_tasks")
        .update({
          ai_output: JSON.stringify(nextAiOutput),
          generation_attempt_log: nextAttemptLog,
          updated_at: new Date().toISOString(),
        })
        .eq("id", publishingTask.id)
        .eq("user_id", user.id)

      return NextResponse.json(
        {
          success: false,
          error: "Prompt direction succeeded, but no mockup images could be generated.",
          failedPrompts,
        },
        { status: 500 }
      )
    }

    const nextAiOutput = {
      ...aiOutput,
      mockupVersion: 2,
      mockupFormat,
      mockupPrompts: directedPrompts.prompts,
      mockups,
    }

    const { data: updatedTask, error: updateError } = await supabaseAdmin
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(nextAiOutput),
        generation_attempt_log: nextAttemptLog,
        updated_at: new Date().toISOString(),
      })
      .eq("id", publishingTask.id)
      .eq("user_id", user.id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    if (updateError || !updatedTask) {
      await supabaseAdmin.storage
        .from(CONTENT_MOCKUPS_BUCKET)
        .remove(mockups.map((mockup) => mockup.imagePath))
      return NextResponse.json({ success: false, error: updateError?.message ?? "Could not save social content mockups." }, { status: updateError ? 500 : 404 })
    }

    const currentPaths = new Set(mockups.map((mockup) => mockup.imagePath))
    const stalePaths = (aiOutput.mockups ?? [])
      .map((mockup) => mockup.imagePath)
      .filter((path): path is string => typeof path === "string" && path.startsWith(`${user.id}/${releaseRow.id}/`) && !currentPaths.has(path))
    if (stalePaths.length > 0) {
      const { error: cleanupError } = await supabaseAdmin.storage.from(CONTENT_MOCKUPS_BUCKET).remove(stalePaths)
      if (cleanupError) console.error("Old social mockup cleanup failed:", cleanupError.message)
    }

    return NextResponse.json({
      success: true,
      mockups,
      aiOutput: nextAiOutput,
      task: updatedTask,
      failedPrompts,
      attemptsRemaining: Math.max(0, MAX_ATTEMPTS_PER_DAY - nextAttemptLog.length),
    })
  } catch (error) {
    console.error("Social content mockup generation failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not generate social content mockups." },
      { status: 500 }
    )
  }
}

function parseAiOutput(value: string | null): SocialPublishingOutput {
  try {
    const parsed = value ? JSON.parse(value) : null
    return parsed && typeof parsed === "object" ? parsed as SocialPublishingOutput : {}
  } catch {
    return {}
  }
}

function hasMockupSource(aiOutput: SocialPublishingOutput): boolean {
  return Boolean(
    aiOutput.script?.sceneSuggestions?.trim() ||
    aiOutput.visualDirection?.ideogramPromptDraft?.trim() ||
    aiOutput.visualDirection?.style?.trim()
  )
}

function splitSceneSuggestions(value: string): string[] {
  return value
    .replace(/\s+(?=(?:\d+\s*[–-]\s*\d+\s*s|\d+:\d{2}\s*[–-]\s*\d+:\d{2}|(?:scene|shot)\s+\d+)\s*:)/gi, "\n")
    .replace(/\s+(?=\d+[\).]\s+\S)/g, "\n")
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[\).])\s*/, "").trim())
    .filter(Boolean)
}

function normalizeSocialContentFormat(format: string, scenes: string[]): SocialMockupFormat {
  const normalized = format.toLowerCase().replace(/[_-]+/g, " ").trim()
  const timedScenePattern = /\b(?:\d+\s*[–-]\s*\d+\s*s|\d+:\d{2}\s*[–-]\s*\d+:\d{2})\s*:/

  if (/\b(reel|short form|short-form|video|vertical video|tiktok|tik tok)\b/.test(normalized)) return "reel"
  if (/\b(post|static|image post|feed post|feed)\b/.test(normalized)) return "post"
  if (scenes.some((scene) => timedScenePattern.test(scene))) return "reel"
  return "post"
}

function selectReelShotPlans(scenes: string[], aiOutput: SocialPublishingOutput): MockupPlan[] {
  const fallbackScene = [
    aiOutput.visualDirection?.ideogramPromptDraft,
    aiOutput.visualDirection?.composition,
    aiOutput.script?.onScreenText,
  ].filter(Boolean).join(" ")

  if (scenes.length === 0) {
    return [
      { previewType: "reel", shotType: "opening", promptType: "opening", sceneSource: fallbackScene || "Opening social media visual for the release." },
      { previewType: "reel", shotType: "middle", promptType: "middle", sceneSource: fallbackScene || "Middle social media visual for the release." },
      { previewType: "reel", shotType: "closing", promptType: "closing", sceneSource: fallbackScene || "Closing social media visual for the release." },
    ]
  }

  if (scenes.length === 1) {
    return [
      { previewType: "reel", shotType: "opening", promptType: "opening", sceneSource: scenes[0] },
      { previewType: "reel", shotType: "middle", promptType: "middle", sceneSource: `${scenes[0]} Alternate middle-frame composition.` },
      { previewType: "reel", shotType: "closing", promptType: "closing", sceneSource: `${scenes[0]} Final-frame composition.` },
    ]
  }

  const middleIndex = Math.floor((scenes.length - 1) / 2)
  return [
    { previewType: "reel", shotType: "opening", promptType: "opening", sceneSource: scenes[0] },
    { previewType: "reel", shotType: "middle", promptType: "middle", sceneSource: scenes[middleIndex] },
    { previewType: "reel", shotType: "closing", promptType: "closing", sceneSource: scenes[scenes.length - 1] },
  ]
}

function selectPostOptionPlans(aiOutput: SocialPublishingOutput, task: ReleaseTaskRow): MockupPlan[] {
  const selectedIdea = parseSelectedIdea(task.user_input)
  const baseConcept = [
    selectedIdea?.title,
    selectedIdea?.description,
    aiOutput.script?.caption,
    aiOutput.script?.onScreenText,
    aiOutput.visualDirection?.assetRecommendation,
  ].filter(Boolean).join(" ")

  const concept = baseConcept || task.description || task.title
  return [
    { previewType: "post", optionNumber: 1, promptType: "option_1", sceneSource: `Static post option 1: a clean hero image interpretation of ${concept}.` },
    { previewType: "post", optionNumber: 2, promptType: "option_2", sceneSource: `Static post option 2: a more intimate, artist-focused interpretation of ${concept}.` },
    { previewType: "post", optionNumber: 3, promptType: "option_3", sceneSource: `Static post option 3: a bold graphic promotional interpretation of ${concept}.` },
  ]
}

function parseSelectedIdea(value: string | null): { title?: string; description?: string } | null {
  try {
    const parsed = value ? JSON.parse(value) : null
    if (!parsed || typeof parsed !== "object" || !("selectedIdea" in parsed)) return null
    const selectedIdea = parsed.selectedIdea
    if (!selectedIdea || typeof selectedIdea !== "object") return null
    return {
      title: "title" in selectedIdea && typeof selectedIdea.title === "string" ? selectedIdea.title : undefined,
      description: "description" in selectedIdea && typeof selectedIdea.description === "string" ? selectedIdea.description : undefined,
    }
  } catch {
    return null
  }
}

async function createDirectedMockupPrompts({
  openaiApiKey,
  mockupFormat,
  plans,
  aiOutput,
  task,
  release,
  artist,
  branding,
  assetContext,
  trackAnalysis,
  trackStory,
  songDescription,
}: {
  openaiApiKey: string
  mockupFormat: SocialMockupFormat
  plans: MockupPlan[]
  aiOutput: SocialPublishingOutput
  task: ReleaseTaskRow
  release: ReleaseRow
  artist: ArtistRow | null
  branding: BrandingRow | null
  assetContext: AssetContext
  trackAnalysis: Record<string, unknown> | null
  trackStory: { user_input: string | null; ai_output: string | null } | null
  songDescription: { user_input: string | null; ai_output: string | null } | null
}): Promise<{ success: true; prompts: MockupPrompt[] } | { success: false; error: string }> {
  try {
    const openai = new OpenAI({ apiKey: openaiApiKey })
    const expectedTypes = plans.map((plan) => plan.promptType)
    const response = await openai.responses.create({
      model: "gpt-4o-mini",
      input: buildPromptDirectorPrompt({
        mockupFormat,
        expectedTypes,
        plans,
        aiOutput,
        task,
        release,
        artist,
        branding,
        assetContext,
        trackAnalysis,
        trackStory,
        songDescription,
      }),
    })

    const parsed = parseDirectedPromptJson(response.output_text)
    if (!parsed || parsed.format !== mockupFormat || parsed.prompts.length !== expectedTypes.length) {
      return { success: false, error: "Image Prompt Director returned an invalid prompt set." }
    }

    const normalizedPrompts = expectedTypes.flatMap((type): MockupPrompt[] => {
      const prompt = parsed.prompts.find((item) => item.type === type)
      if (!prompt?.prompt) return []
      return [prompt]
    })

    if (normalizedPrompts.length !== expectedTypes.length) {
      return { success: false, error: "Image Prompt Director did not return all required mockup prompts." }
    }

    return { success: true, prompts: normalizedPrompts }
  } catch (error) {
    console.error("Image Prompt Director failed:", error)
    return {
      success: false,
      error: error instanceof Error ? `Image Prompt Director failed: ${error.message}` : "Image Prompt Director failed.",
    }
  }
}

function buildPromptDirectorPrompt({
  mockupFormat,
  expectedTypes,
  plans,
  aiOutput,
  task,
  release,
  artist,
  branding,
  assetContext,
  trackAnalysis,
  trackStory,
  songDescription,
}: {
  mockupFormat: SocialMockupFormat
  expectedTypes: MockupPrompt["type"][]
  plans: MockupPlan[]
  aiOutput: SocialPublishingOutput
  task: ReleaseTaskRow
  release: ReleaseRow
  artist: ArtistRow | null
  branding: BrandingRow | null
  assetContext: AssetContext
  trackAnalysis: Record<string, unknown> | null
  trackStory: { user_input: string | null; ai_output: string | null } | null
  songDescription: { user_input: string | null; ai_output: string | null } | null
}): string {
  const selectedIdea = parseSelectedIdea(task.user_input)
  const outputShape = {
    format: mockupFormat,
    prompts: expectedTypes.map((type) => ({
      type,
      sourceScene: "",
      prompt: "",
      includeText: false,
      textOverlay: null,
      assetReference: "none",
    })),
  }

  return [
    "You are an Image Prompt Director for ReleaseBud.",
    "Your job is to write final, complete Ideogram prompts for artwork only.",
    "Return strict JSON only. No markdown. Match this exact shape:",
    JSON.stringify(outputShape),
    "",
    "Core rules for every prompt:",
    "- The generated image must be one image, one scene, one moment, one composition, and one main focal subject.",
    "- Do not blindly combine all source ideas. Choose the strongest single visual.",
    "- No collage, grid, gallery, montage, storyboard, contact sheet, mood board, multiple thumbnails, multi-panel layout, or split-screen unless the saved scene explicitly requires split-screen.",
    "- No social media UI, Instagram UI, TikTok UI, phone mockup, app screenshot, captions, usernames, profile headers, like/comment/share icons, navigation bars, fake interface, poster layout, album-cover layout, promotional flyer layout, metadata, placeholder text, or watermarks.",
    "- Do not mention Instagram or social media in the final prompt except for aspect-ratio/framing-safe-zone requirements.",
    "- Do not pass raw labels like Asset:, Composition:, CTA:, Caption:, Hashtags:, Instagram:, or Reel preview: into the final prompt.",
    "- Default to no text in the artwork. Include text only if essential, short, and explicitly supported by the plan.",
    "- If text is used, allow one short headline only, ideally 2-6 words. Never include captions, hashtags, usernames, comments, paragraphs, metadata, fake microcopy, or release details.",
    "- Each final prompt must read like a professional image-generation prompt, not a list of database fields.",
    mockupFormat === "reel"
      ? "For Reel format: create exactly opening, middle, and closing prompts. Each is one still frame from only that selected moment. Use 9:16 vertical artwork; keep important faces/subjects away from the far-right edge and bottom caption zone."
      : "For Post format: create exactly option_1, option_2, and option_3 prompts. They must be meaningfully different static concepts, each with one focal subject and one composition. Use 4:5 vertical artwork.",
    "",
    "Required prompt types:",
    JSON.stringify(expectedTypes),
    "",
    "Selected source moments/concepts:",
    JSON.stringify(plans.map((plan) => ({
      type: plan.promptType,
      sourceScene: plan.sceneSource,
    }))),
    "",
    "Content plan context:",
    JSON.stringify({
      selectedIdea,
      creativeBrief: aiOutput.creativeBrief,
      sceneSuggestions: aiOutput.script?.sceneSuggestions,
      onScreenText: aiOutput.script?.onScreenText,
      voiceover: aiOutput.script?.voiceover,
      caption: aiOutput.script?.caption,
      visualDirection: aiOutput.visualDirection,
    }),
    "",
    "Artist/release context:",
    JSON.stringify({
      releaseTitle: release.title,
      artistName: artist?.artist_name,
      artistType: artist?.artist_type,
      brandColors: branding?.color_scheme_colors,
      brandMood: branding?.color_scheme_mood,
      trackMood: trackAnalysis?.mood_tags ?? trackAnalysis?.mood_advanced_tags,
      genre: trackAnalysis?.genre_tags ?? trackAnalysis?.advanced_genre_tags,
      songDescription: firstText(songDescription?.user_input, songDescription?.ai_output),
      trackStory: firstText(trackStory?.ai_output, trackStory?.user_input),
      lyricsExcerpt: truncateForPrompt(typeof trackAnalysis?.lyrics_formatted === "string" ? trackAnalysis.lyrics_formatted : "", 700),
      assetContext,
    }),
  ].filter(Boolean).join("\n")
}

function parseDirectedPromptJson(value: string): { format: SocialMockupFormat; prompts: MockupPrompt[] } | null {
  try {
    const cleaned = value.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim()
    const parsed = JSON.parse(cleaned)
    if (!parsed || typeof parsed !== "object") return null
    const format = parsed.format === "post" || parsed.format === "reel" ? parsed.format : null
    if (!format || !Array.isArray(parsed.prompts)) return null

    const prompts = parsed.prompts.flatMap((item: unknown): MockupPrompt[] => {
      if (!item || typeof item !== "object") return []
      const record = item as Record<string, unknown>
      const type = typeof record.type === "string" && ["opening", "middle", "closing", "option_1", "option_2", "option_3"].includes(record.type)
        ? record.type as MockupPrompt["type"]
        : null
      const prompt = typeof record.prompt === "string" ? record.prompt.trim() : ""
      if (!type || !prompt) return []
      return [{
        type,
        sourceScene: typeof record.sourceScene === "string" ? record.sourceScene : "",
        prompt,
        includeText: typeof record.includeText === "boolean" ? record.includeText : false,
        textOverlay: typeof record.textOverlay === "string" && record.textOverlay.trim() ? record.textOverlay.trim() : null,
        assetReference: typeof record.assetReference === "string" && record.assetReference.trim() ? record.assetReference.trim() : null,
      }]
    })

    return { format, prompts }
  } catch {
    return null
  }
}

function firstText(...values: Array<string | null | undefined>): string {
  return values.find((value) => value && value.trim().length > 0)?.trim() ?? ""
}

function truncateForPrompt(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength).trim()}...`
}

async function loadAssetContext({
  userId,
  artistId,
  artist,
  branding,
  albumArtTaskOutput,
  releaseBannerTaskOutput,
}: {
  userId: string
  artistId: string | null
  artist: ArtistRow | null
  branding: BrandingRow | null
  albumArtTaskOutput: string | null
  releaseBannerTaskOutput: string | null
}): Promise<AssetContext> {
  const [logoResult, bannerResult] = await Promise.all([
    artistId && branding?.selected_logo_id
      ? supabaseAdmin
          .from("artist_logos")
          .select("image_url")
          .eq("id", branding.selected_logo_id)
          .eq("artist_id", artistId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    artistId && branding?.selected_banner_id
      ? supabaseAdmin
          .from("artist_banners")
          .select("public_url")
          .eq("id", branding.selected_banner_id)
          .eq("artist_id", artistId)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  return {
    albumArtPath: firstStoragePath(albumArtTaskOutput),
    releaseBannerPath: firstStoragePath(releaseBannerTaskOutput),
    artistBannerUrl: typeof bannerResult.data?.public_url === "string" ? bannerResult.data.public_url : null,
    artistLogoUrl: typeof logoResult.data?.image_url === "string" ? logoResult.data.image_url : null,
    artistAvatarUrl: artist?.avatar_url ?? null,
  }
}

function firstStoragePath(value: string | null): string | null {
  if (!value) return null
  try {
    const parsed = JSON.parse(value)
    if (typeof parsed === "string") return parsed
    if (Array.isArray(parsed)) {
      const first = parsed.find((item) => typeof item?.storagePath === "string" || typeof item?.imagePath === "string")
      return first?.storagePath ?? first?.imagePath ?? null
    }
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.storagePath === "string") return parsed.storagePath
      if (typeof parsed.imagePath === "string") return parsed.imagePath
    }
  } catch {
    return value
  }
  return null
}

function getRecentAttemptLog(value: unknown, now: Date): Array<{ created_at: string; kind?: string }> {
  if (!Array.isArray(value)) return []
  const cutoff = now.getTime() - DAY_MS

  return value.flatMap((item): Array<{ created_at: string; kind?: string }> => {
    const createdAt = typeof item === "string"
      ? item
      : item && typeof item === "object" && "created_at" in item && typeof item.created_at === "string"
        ? item.created_at
        : null

    if (!createdAt) return []

    const timestamp = new Date(createdAt).getTime()
    if (!Number.isFinite(timestamp) || timestamp < cutoff) return []

    return [{
      created_at: createdAt,
      kind: item && typeof item === "object" && "kind" in item && typeof item.kind === "string" ? item.kind : undefined,
    }]
  })
}
