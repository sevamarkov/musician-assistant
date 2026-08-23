"use client"

import {
  Activity,
  AudioLines,
  Brain,
  Brush,
  CalendarDays,
  Camera,
  Bookmark,
  CircleCheck,
  CircleAlert,
  ClipboardList,
  Download,
  FileAudio,
  Flag,
  Headphones,
  Heart,
  Image as ImageIcon,
  ListChecks,
  LoaderCircle,
  Maximize2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Music,
  PenLine,
  Rocket,
  Search,
  Send,
  Share2,
  Smile,
  Sparkles,
  Target,
  Upload,
  Users,
  Video,
} from "lucide-react"
import { CSSProperties, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { RELEASE_AUDIO_BUCKET } from "@/lib/releases"
import { supabase } from "@/lib/supabase"
import { getImageExtension, validateImageUpload } from "@/lib/uploads"
import {
  InstrumentPresenceGroup,
  countInstrumentPresence,
  limitInstrumentPresenceGroups,
  normalizeInstrumentPresenceForPresentation,
  normalizeTrackAnalysisForPresentation,
} from "@/lib/track-analysis-normalization"
import { CyaniteAnalysisJob, ReleaseProject, ReleaseTask } from "@/types/release"
import { Json, TrackAnalysis } from "@/types/track-analysis"
import { calculateCanvasCropRegion, CANVAS_MAX_ZOOM, CANVAS_MIN_ZOOM, clampCanvasCrop } from "@/lib/canvas-crop"

type ReleaseWorkspaceProps = {
  initialRelease: ReleaseProject
  brandColors?: string[] | null
}

const FALLBACK_COLORS = ["#00F5FF", "#6C63FF", "#FFD84D"]
const RELEASE_TASK_SELECT_COLUMNS = "id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at"
const LEGACY_USER_TRACK_ANALYSIS_COLUMNS = "id, release_id, bpm, musical_key, genre_tags, advanced_genre_tags, subgenre_tags, advanced_subgenre_tags, mood_tags, mood_advanced_tags, energy_level, valence, arousal, voice_presence_profile, predominant_voice_gender, character_tags, movement_tags, musical_era_tag, transformer_caption, instrument_tags, instrument_presence, playlist_matches, lyrics_raw, lyrics_formatted, lyrics_status, lyrics_error, lyrics_extracted_at, created_at, updated_at"
const USER_TRACK_ANALYSIS_COLUMNS = `${LEGACY_USER_TRACK_ANALYSIS_COLUMNS}, playlist_matching_status, playlist_matching_attempt_count, playlist_matching_requested_at, playlist_matching_completed_at, playlist_matching_next_retry_at, playlist_matching_error_code, playlist_matching_error_message`
const TASK_ICON_CLASS = "h-4 w-4"
const COMPLETED_TASK_ICON = <CircleCheck className={TASK_ICON_CLASS} aria-hidden="true" />
const DEFAULT_TASK_ICON = <ClipboardList className={TASK_ICON_CLASS} aria-hidden="true" />

function isMissingPlaylistMatchingState(error: { code?: string; message?: string } | null) {
  return error?.code === "42703" || Boolean(error?.message?.includes("playlist_matching_status"))
}

function withLegacyPlaylistMatchingState(data: Record<string, unknown>): TrackAnalysis {
  const hasStoredMatches = data.playlist_matches !== null && data.playlist_matches !== undefined
  return {
    ...data,
    playlist_matching_status: hasStoredMatches ? "completed" : "unavailable",
    playlist_matching_attempt_count: 0,
    playlist_matching_requested_at: null,
    playlist_matching_completed_at: hasStoredMatches && typeof data.updated_at === "string" ? data.updated_at : null,
    playlist_matching_next_retry_at: null,
    playlist_matching_error_code: null,
    playlist_matching_error_message: null,
  } as TrackAnalysis
}
const TASK_ICON_MAP: Record<string, ReactNode> = {
  AudioLines: <AudioLines className={TASK_ICON_CLASS} aria-hidden="true" />,
  Brush: <Brush className={TASK_ICON_CLASS} aria-hidden="true" />,
  CalendarDays: <CalendarDays className={TASK_ICON_CLASS} aria-hidden="true" />,
  Camera: <Camera className={TASK_ICON_CLASS} aria-hidden="true" />,
  CircleCheck: COMPLETED_TASK_ICON,
  ClipboardList: DEFAULT_TASK_ICON,
  FileAudio: <FileAudio className={TASK_ICON_CLASS} aria-hidden="true" />,
  Flag: <Flag className={TASK_ICON_CLASS} aria-hidden="true" />,
  Image: <ImageIcon className={TASK_ICON_CLASS} aria-hidden="true" />,
  ListChecks: <ListChecks className={TASK_ICON_CLASS} aria-hidden="true" />,
  Megaphone: <Megaphone className={TASK_ICON_CLASS} aria-hidden="true" />,
  Music: <Music className={TASK_ICON_CLASS} aria-hidden="true" />,
  PenLine: <PenLine className={TASK_ICON_CLASS} aria-hidden="true" />,
  Rocket: <Rocket className={TASK_ICON_CLASS} aria-hidden="true" />,
  Share2: <Share2 className={TASK_ICON_CLASS} aria-hidden="true" />,
  Upload: <Upload className={TASK_ICON_CLASS} aria-hidden="true" />,
  Users: <Users className={TASK_ICON_CLASS} aria-hidden="true" />,
  Video: <Video className={TASK_ICON_CLASS} aria-hidden="true" />,
}
const TRACK_STORY_TASK_CODE = "generate_track_story"
const SONG_DESCRIPTION_TASK_CODE = "generate_song_description"
const AUDIENCE_PROFILE_TASK_CODES = ["audience_profile", "create_audience_profile", "define_audience_profile", "generate_audience_profile"]
const PLAYLIST_PITCHING_TASK_CODES = ["spotify_editorial_pitch", "playlist_pitching", "create_playlist_pitch", "generate_playlist_pitch", "pitch_to_spotify"]
const ALBUM_ART_TASK_CODE = "create_album_art"
const BANNERS_TASK_CODE = "create_banners"
const SPOTIFY_CANVAS_TASK_CODES = ["create_spotify_canvas", "spotify_canvas", "create_canvas"]
const SOCIAL_CONTENT_IDEAS_TASK_CODES = ["social_content_ideas", "plan_social_content", "social_content_planning", "choose_social_content_ideas"]
const SOCIAL_PUBLISHING_TASK_CODES = ["content_1", "content_2", "content_3", "content_4", "content_5", "content_6", "release_content", "post_release_1", "post_release_2", "post_release_3"]
const RELEASE_ARTWORK_BUCKET = "release-artwork"
const RELEASE_CANVAS_BUCKET = "release-canvas"
const ALBUM_ART_CHIPS = [
  "Must include artist/band name",
  "Must include release title",
  "Minimalist",
  "Cinematic",
  "Abstract",
  "Photorealistic",
  "Vintage",
  "Dreamy",
  "Dark & Moody",
  "Bright & Colorful",
  "Hand-Drawn",
  "Retro Futuristic",
  "Editorial / Magazine Style",
  "Surreal",
  "Nature-Inspired",
  "Urban / Street Style",
]
const BANNER_CHIPS = [
  "Must include artist/band name",
  "Must include song title",
  "Must include release date",
  "Use album art as inspiration",
  "Minimalist",
  "Cinematic",
  "Editorial / Magazine Style",
  "Streaming Platform Header",
  "Dark & Moody",
  "Bright & Colorful",
  "Dreamy",
  "Urban / Street Style",
  "Abstract",
  "Photorealistic",
  "No text, visual only",
]
const SPOTIFY_CANVAS_PROMPT_GROUPS = [
  {
    label: "Motion",
    chips: ["breathing atmosphere", "pulsing light", "drifting particles", "oscillating movement", "smooth loop", "subtle parallax"],
  },
  {
    label: "Mood",
    chips: ["dreamy", "emotional", "mysterious", "romantic", "dark", "uplifting", "soft"],
  },
  {
    label: "Style",
    chips: ["atmospheric", "layered depth", "neon glow", "film grain", "surreal", "minimal", "premium music visual"],
  },
]
const SONG_DESCRIPTION_STYLE_OPTIONS = [
  {
    label: "more emotional",
    instruction: "make it warmer, more heartfelt, and more emotionally engaging without becoming melodramatic.",
  },
  {
    label: "less cheesy",
    instruction: "make it more natural, grounded, and sincere; remove clichés and overhyped phrasing.",
  },
  {
    label: "more professional",
    instruction: "make it more polished, press-ready, and suitable for an EPK or streaming platform.",
  },
  {
    label: "more casual",
    instruction: "make it simpler, more conversational, and less formal.",
  },
]
const SOLO_TRACK_STORY_PROMPTS = [
  "The idea for this song came to me when",
  "This song was inspired by",
  "This song is dedicated to",
  "The message of this song is",
  "I want this song to remind people that",
  "This song is special because",
  "The process of creating this song was",
  "The first emotion I wanted listeners to feel was",
  "The moment that changed the direction of this song was",
  "The sound of this track was shaped by",
  "The lyric, melody, or section that means the most to me is",
  "This song feels like a chapter of my life because",
  "I hope people listen to this song when",
  "The hardest part of finishing this song was",
  "One thing most people would not know about this song is",
]
const BAND_TRACK_STORY_PROMPTS = [
  "The idea for this song came to us when",
  "This song was inspired by",
  "This song is dedicated to",
  "The message of this song is",
  "We want this song to remind people that",
  "This song is special because",
  "The process of creating this song was",
  "The first emotion we wanted listeners to feel was",
  "The moment that changed the direction of this song was",
  "The sound of this track was shaped by",
  "The lyric, melody, or section that means the most to us is",
  "This song feels like a chapter of our story because",
  "We hope people listen to this song when",
  "The hardest part of finishing this song was",
  "One thing most people would not know about this song is",
]

type ArtistPerspective = "solo" | "band"

type AlbumArtworkOption = {
  storagePath: string
  signedUrl: string
}

type AlbumArtworkGenerationResult = {
  options: AlbumArtworkOption[]
  attemptsRemaining: number | null
}

type BannerOption = {
  storagePath: string
  signedUrl: string
}

type BannerGenerationResult = {
  options: BannerOption[]
  attemptsRemaining: number | null
}

type SocialContentOption = {
  sourceIdeaId: string | null
  sourceIdeaTitle: string
  type: string
  title: string
  description: string
  proposedScript: string
}

type SocialContentIdeaItem = {
  slot: number
  timeline_task_id: string
  timeline_task_title: string
  sectionTitle: string
  phase: SocialContentPhase
  purpose: string
  selectedType: "generated" | "custom" | null
  selectedOptionIndex: number | null
  customText: string
  options: SocialContentOption[]
}

type SocialContentPhase = "pre_release" | "release_day" | "post_release"

type SocialContentIdeasState = {
  version: 1
  items: SocialContentIdeaItem[]
}

type SocialContentDisplayOverride = {
  title: string
  description: string | null
}

type SocialPublishingUserInput = {
  source: "social_publishing_modal"
  selectedIdea: {
    title: string
    description: string
    contentType: string
    goal: string
  }
  userNotes: string
  preferredFormat: string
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

type SocialMockupFormat = "reel" | "post"

type SocialPublishingMockupPrompt = {
  type: "opening" | "middle" | "closing" | "option_1" | "option_2" | "option_3"
  sourceScene: string
  prompt: string
  includeText: boolean
  textOverlay: string | null
  assetReference: string | null
}

type SocialPublishingOutput = {
  creativeBrief: {
    goal: string
    format: string
    hook: string
    audienceAngle: string
    emotion: string
    cta: string
  }
  script: {
    sceneSuggestions: string
    caption: string
    onScreenText: string
    voiceover: string
    hashtags: string[]
    postingNotes: string
  }
  visualDirection: {
    assetRecommendation: string
    composition: string
    textPlacement: string
    style: string
    colors: string
    ideogramPromptDraft: string
  }
  mockupVersion: number | null
  mockupFormat: SocialMockupFormat | null
  mockupPrompts: SocialPublishingMockupPrompt[]
  mockups: SocialPublishingMockup[]
}

type SpotifyCanvasSourceType = "album_art" | "artist_photo" | "release_banner" | "text_prompt"

type SpotifyCanvasSelectedAsset = {
  type: Exclude<SpotifyCanvasSourceType, "text_prompt"> | "none"
  id: string | null
  url: string | null
  storagePath: string | null
}

type SpotifyCanvasSourceAsset = SpotifyCanvasSelectedAsset & {
  label: string
}

type SpotifyCanvasSourceCard = SpotifyCanvasSelectedAsset & {
  sourceType: SpotifyCanvasSourceType
  label: string
}

type SpotifyCanvasMotionIdea = {
  id: "breathing" | "pulsing" | "drifting" | "subtle" | "cinematic" | "dynamic"
  title: string
  loopStyle: "Breathing" | "Pulsing" | "Drifting" | "Oscillating" | "Parallax"
  motionIdea: string
}

type SpotifyCanvasCropPlan = {
  focusX: number
  focusY: number
  zoom: number
  reason: string
  preserve: string[]
}

type SpotifyCanvasImageDimensions = {
  width: number
  height: number
}

type SpotifyCanvasGeneratedItem = {
  taskId: string
  storagePath: string | null
  sourcePreparedPath: string | null
  previewUrl: string | null
  sourceType: SpotifyCanvasSourceType
  selectedAsset: SpotifyCanvasSelectedAsset
  motionDirection: string
  createdAt: string
}

type SpotifyCanvasCurrentGeneration = {
  taskId: string
  status: string | null
  startedAt: string
  lastCheckedAt: string | null
  lastStatusChangeAt: string | null
  rawStatus: unknown
  sourceType: SpotifyCanvasSourceType
  selectedAsset: SpotifyCanvasSelectedAsset
  motionDirection: string
  sourcePreparedPath: string | null
  originalImageDimensions: SpotifyCanvasImageDimensions | null
  preparedSourceDimensions: SpotifyCanvasImageDimensions | null
}

type SpotifyCanvasState = {
  activeScreen: "guide" | "ai"
  manualConfirmed: boolean
  sourceType: SpotifyCanvasSourceType
  selectedAsset: SpotifyCanvasSelectedAsset
  generatedMotionIdeas: SpotifyCanvasMotionIdea[]
  selectedMotionIdeaId: string | null
  motionDirection: string
  canvasCropPlan: SpotifyCanvasCropPlan | null
  selectedGeneratedCanvasTaskId: string | null
  generatedCanvasItems: SpotifyCanvasGeneratedItem[]
  currentGeneration: SpotifyCanvasCurrentGeneration | null
}

type SpotifyCanvasPersistedState = Partial<SpotifyCanvasState> & {
  generatedConcepts?: unknown
  selectedConceptId?: unknown
  animationDirection?: unknown
  generatedPromptOptions?: unknown
  selectedPromptOptionId?: unknown
  promptText?: unknown
}

type AudienceProfile = {
  audience_summary: string
  age_range: string
  listener_personality: string[]
  listener_interests: string[]
  listener_values: string[]
  listener_emotions: string[]
  listening_situations: string[]
  activities: string[]
  similar_artists: string[]
  playlist_categories: string[]
  playlist_keywords: string[]
  social_content_angles: string[]
}

type SpotifyEditorialPitch = {
  hometown: string
  currently_based: string
  genres: string[]
  music_cultures: string[]
  moods: string[]
  song_styles: string[]
  pitch_text: string
}

type PlaylistMatch = {
  name: string | null
  description: string | null
  url: string | null
  curatorName: string | null
  followerCount: number | null
  matchingScore: number | null
}

type TrackAnalysisEditableValues = {
  bpm: number | null
  musical_key: string | null
  energy_level: string | null
  genre_tags: string[] | null
  subgenre_tags: string[] | null
  mood_tags: string[] | null
  mood_advanced_tags: string[] | null
  voice_presence_profile: string | null
  predominant_voice_gender: string | null
  character_tags: string[] | null
  movement_tags: string[] | null
  musical_era_tag: string | null
  transformer_caption: string | null
  lyrics_formatted: string | null
}

export default function ReleaseWorkspace({ initialRelease, brandColors }: ReleaseWorkspaceProps) {
  const colors = brandColors?.length ? brandColors : FALLBACK_COLORS
  const [release, setRelease] = useState(initialRelease)
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [successMessage, setSuccessMessage] = useState("")
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [audioError, setAudioError] = useState("")
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [bannerProgress, setBannerProgress] = useState(0)
  const [tasks, setTasks] = useState<ReleaseTask[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [tasksError, setTasksError] = useState("")
  const [taskMessage, setTaskMessage] = useState("")
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null)
  const [analysisModalOpen, setAnalysisModalOpen] = useState(false)
  const [analysisSummaryModalOpen, setAnalysisSummaryModalOpen] = useState(false)
  const [visualsModalOpen, setVisualsModalOpen] = useState(false)
  const [trackAnalysis, setTrackAnalysis] = useState<TrackAnalysis | null>(null)
  const [trackAnalysisLoading, setTrackAnalysisLoading] = useState(false)
  const [trackAnalysisError, setTrackAnalysisError] = useState("")
  const [trackAnalysisSaving, setTrackAnalysisSaving] = useState(false)
  const [lyricsRetrying, setLyricsRetrying] = useState(false)
  const [trackAnalysisMessage, setTrackAnalysisMessage] = useState("")
  const [playlistMatchingRetrying, setPlaylistMatchingRetrying] = useState(false)
  const playlistRecoveryRequestedRef = useRef<string | null>(null)
  const [cyaniteJob, setCyaniteJob] = useState<CyaniteAnalysisJob | null>(null)
  const [cyaniteJobLoading, setCyaniteJobLoading] = useState(false)
  const [reviewAnalysisTask, setReviewAnalysisTask] = useState<ReleaseTask | null>(null)
  const [artistPerspective, setArtistPerspective] = useState<ArtistPerspective>("solo")
  const [artistName, setArtistName] = useState("Artist")
  const [artistPhotoUrl, setArtistPhotoUrl] = useState<string | null>(null)
  const [trackStoryModalOpen, setTrackStoryModalOpen] = useState(false)
  const [trackStoryTask, setTrackStoryTask] = useState<ReleaseTask | null>(null)
  const [trackStorySaving, setTrackStorySaving] = useState(false)
  const [trackStoryRefining, setTrackStoryRefining] = useState(false)
  const trackStoryRefiningRef = useRef(false)
  const [trackStoryError, setTrackStoryError] = useState("")
  const [trackStoryMessage, setTrackStoryMessage] = useState("")
  const [songDescriptionModalOpen, setSongDescriptionModalOpen] = useState(false)
  const [songDescriptionTask, setSongDescriptionTask] = useState<ReleaseTask | null>(null)
  const [songDescriptionSaving, setSongDescriptionSaving] = useState(false)
  const [songDescriptionGenerating, setSongDescriptionGenerating] = useState(false)
  const [songDescriptionError, setSongDescriptionError] = useState("")
  const [songDescriptionMessage, setSongDescriptionMessage] = useState("")
  const [audienceProfileModalOpen, setAudienceProfileModalOpen] = useState(false)
  const [audienceProfileTask, setAudienceProfileTask] = useState<ReleaseTask | null>(null)
  const [audienceProfileSaving, setAudienceProfileSaving] = useState(false)
  const [audienceProfileGenerating, setAudienceProfileGenerating] = useState(false)
  const [audienceProfileError, setAudienceProfileError] = useState("")
  const [audienceProfileMessage, setAudienceProfileMessage] = useState("")
  const [playlistPitchingModalOpen, setPlaylistPitchingModalOpen] = useState(false)
  const [playlistPitchingTask, setPlaylistPitchingTask] = useState<ReleaseTask | null>(null)
  const [playlistPitchingSaving, setPlaylistPitchingSaving] = useState(false)
  const [playlistPitchingGenerating, setPlaylistPitchingGenerating] = useState(false)
  const [playlistPitchingError, setPlaylistPitchingError] = useState("")
  const [playlistPitchingMessage, setPlaylistPitchingMessage] = useState("")
  const [albumArtModalOpen, setAlbumArtModalOpen] = useState(false)
  const [albumArtTask, setAlbumArtTask] = useState<ReleaseTask | null>(null)
  const [albumArtSaving, setAlbumArtSaving] = useState(false)
  const [albumArtGenerating, setAlbumArtGenerating] = useState(false)
  const [albumArtError, setAlbumArtError] = useState("")
  const [albumArtMessage, setAlbumArtMessage] = useState("")
  const [releaseArtworkUrl, setReleaseArtworkUrl] = useState<string | null>(null)
  const [bannersModalOpen, setBannersModalOpen] = useState(false)
  const [bannersTask, setBannersTask] = useState<ReleaseTask | null>(null)
  const [bannersSaving, setBannersSaving] = useState(false)
  const [bannersGenerating, setBannersGenerating] = useState(false)
  const [bannersError, setBannersError] = useState("")
  const [bannersMessage, setBannersMessage] = useState("")
  const [spotifyCanvasModalOpen, setSpotifyCanvasModalOpen] = useState(false)
  const [spotifyCanvasTask, setSpotifyCanvasTask] = useState<ReleaseTask | null>(null)
  const [spotifyCanvasSaving, setSpotifyCanvasSaving] = useState(false)
  const [spotifyCanvasError, setSpotifyCanvasError] = useState("")
  const [spotifyCanvasMessage, setSpotifyCanvasMessage] = useState("")
  const [distributorGuideTask, setDistributorGuideTask] = useState<ReleaseTask | null>(null)
  const [socialIdeasModalOpen, setSocialIdeasModalOpen] = useState(false)
  const [socialIdeasTask, setSocialIdeasTask] = useState<ReleaseTask | null>(null)
  const [socialIdeasSaving, setSocialIdeasSaving] = useState(false)
  const [socialIdeasGeneratingKey, setSocialIdeasGeneratingKey] = useState<string | null>(null)
  const [socialIdeasError, setSocialIdeasError] = useState("")
  const [socialIdeasMessage, setSocialIdeasMessage] = useState("")
  const [socialPublishingModalOpen, setSocialPublishingModalOpen] = useState(false)
  const [socialPublishingTask, setSocialPublishingTask] = useState<ReleaseTask | null>(null)
  const [socialPublishingSaving, setSocialPublishingSaving] = useState(false)
  const [socialPublishingGenerating, setSocialPublishingGenerating] = useState(false)
  const [socialPublishingMockupGenerating, setSocialPublishingMockupGenerating] = useState(false)
  const [socialPublishingError, setSocialPublishingError] = useState("")
  const [socialPublishingMessage, setSocialPublishingMessage] = useState("")
  const [releaseBannerUrl, setReleaseBannerUrl] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audienceProfileSnapshotTask = useMemo(() => tasks.find((task) => isAudienceProfileTask(task)) ?? null, [tasks])
  const audienceProfileSnapshot = useMemo(
    () => parseAudienceProfile(audienceProfileSnapshotTask?.ai_output ?? null),
    [audienceProfileSnapshotTask?.ai_output]
  )

  const themeStyle = {
    "--release-primary": colors[0] ?? FALLBACK_COLORS[0],
    "--release-secondary": colors[1] ?? FALLBACK_COLORS[1],
    "--release-accent": colors[2] ?? FALLBACK_COLORS[2],
  } as CSSProperties & Record<string, string>

  useEffect(() => {
    let active = true

    const loadSignedAudioUrl = async () => {
      if (!release.audio_storage_path) return

      const { data, error } = await supabase.storage
        .from(RELEASE_AUDIO_BUCKET)
        .createSignedUrl(release.audio_storage_path, 60 * 60)

      if (!active) return

      if (error) {
        setAudioError(`Could not load private audio preview: ${error.message}`)
        return
      }

      setAudioUrl(data.signedUrl)
    }

    loadSignedAudioUrl()

    return () => {
      active = false
    }
  }, [release.audio_storage_path])

  useEffect(() => {
    let frame = 0

    const updateProgress = () => {
      frame = 0
      setBannerProgress(Math.min(window.scrollY / 280, 1))
    }

    const handleScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(updateProgress)
    }

    updateProgress()
    window.addEventListener("scroll", handleScroll, { passive: true })

    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", handleScroll)
    }
  }, [])

  const loadReleaseTasks = async () => {
    setTasksLoading(true)
    setTasksError("")

    const { data: userData, error: userError } = await supabase.auth.getUser()

    if (userError || !userData.user) {
      setTasksError("Sign in to load release tasks.")
      setTasksLoading(false)
      return
    }

    const { data, error } = await supabase
      .from("release_tasks")
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .eq("user_id", userData.user.id)
      .eq("release_id", release.id)
      .order("milestone_number", { ascending: true, nullsFirst: false })
      .order("due_date", { ascending: true })
      .order("sort_order", { ascending: true })

    setTasksLoading(false)

    if (error) {
      setTasksError(`Could not load timeline tasks: ${error.message}`)
      return
    }

    setTasks((data ?? []) as unknown as ReleaseTask[])
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadReleaseTasks()
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [release.id])

  const loadCyaniteJob = useCallback(async () => {
    const response = await fetch(`/api/releases/analyze?releaseId=${encodeURIComponent(release.id)}`)
    const result = await response.json().catch(() => null)
    if (response.ok && result?.success) {
      setCyaniteJob((result.job as CyaniteAnalysisJob | null) ?? null)
      return result.job as CyaniteAnalysisJob | null
    }
    return null
  }, [release.id])

  useEffect(() => {
    let active = true
    const artworkTask = tasks.find((task) => task.task_code === ALBUM_ART_TASK_CODE)
    const artworkPath = artworkTask?.ai_output?.trim()

    if (!artworkPath) {
      const timer = window.setTimeout(() => {
        setReleaseArtworkUrl(null)
      }, 0)
      return () => {
        window.clearTimeout(timer)
        active = false
      }
    }

    supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(artworkPath, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return

        if (error) {
          console.error("Could not load release artwork:", error)
          setReleaseArtworkUrl(null)
          return
        }

        setReleaseArtworkUrl(data.signedUrl)
      })

    return () => {
      active = false
    }
  }, [tasks])

  useEffect(() => {
    let active = true
    const bannerTask = tasks.find((task) => task.task_code === BANNERS_TASK_CODE)
    const bannerPath = bannerTask?.ai_output?.trim()

    if (!bannerPath) {
      const timer = window.setTimeout(() => {
        setReleaseBannerUrl(null)
      }, 0)
      return () => {
        window.clearTimeout(timer)
        active = false
      }
    }

    supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(bannerPath, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return

        if (error) {
          console.error("Could not load release banner:", error)
          setReleaseBannerUrl(null)
          return
        }

        setReleaseBannerUrl(data.signedUrl)
      })

    return () => {
      active = false
    }
  }, [tasks])

  useEffect(() => {
    let active = true

    const loadArtistDetails = async () => {
      if (!release.artist_id) {
        setArtistPerspective("solo")
        setArtistName("Artist")
        setArtistPhotoUrl(null)
        return
      }

      const { data, error } = await supabase
        .from("artists")
        .select("artist_name, artist_type, avatar_url")
        .eq("id", release.artist_id)
        .eq("user_id", release.user_id)
        .maybeSingle()

      if (!active) return

      if (error) {
        console.error("Could not load artist details:", error)
        setArtistPerspective("solo")
        setArtistName("Artist")
        setArtistPhotoUrl(null)
        return
      }

      const artistType = typeof data?.artist_type === "string" ? data.artist_type.toLowerCase() : ""
      setArtistPerspective(artistType.includes("band") ? "band" : "solo")
      setArtistName(typeof data?.artist_name === "string" && data.artist_name.trim() ? data.artist_name.trim() : "Artist")
      setArtistPhotoUrl(typeof data?.avatar_url === "string" ? data.avatar_url : null)
    }

    loadArtistDetails()

    return () => {
      active = false
    }
  }, [release.artist_id, release.user_id])

  const loadTrackAnalysis = async () => {
    setTrackAnalysisLoading(true)
    setTrackAnalysisError("")

    const { data: userData, error: userError } = await supabase.auth.getUser()

    if (userError || !userData.user) {
      setTrackAnalysisError("Sign in to load song analysis.")
      setTrackAnalysisLoading(false)
      return null
    }

    if (userData.user.id !== release.user_id) {
      setTrackAnalysisError("This release does not belong to the current user.")
      setTrackAnalysisLoading(false)
      return null
    }

    let { data, error } = await supabase
      .from("track_analysis")
      .select(USER_TRACK_ANALYSIS_COLUMNS)
      .eq("release_id", release.id)
      .maybeSingle()

    if (isMissingPlaylistMatchingState(error)) {
      const legacyResult = await supabase
        .from("track_analysis")
        .select(LEGACY_USER_TRACK_ANALYSIS_COLUMNS)
        .eq("release_id", release.id)
        .maybeSingle()
      data = legacyResult.data ? withLegacyPlaylistMatchingState(legacyResult.data) : null
      error = legacyResult.error
    }

    setTrackAnalysisLoading(false)

    if (error) {
      setTrackAnalysisError(`Could not load song analysis: ${error.message}`)
      return null
    }

    const nextAnalysis = data
      ? normalizeTrackAnalysisForPresentation(data as TrackAnalysis)
      : null
    setTrackAnalysis(nextAnalysis)
    if (
      nextAnalysis?.playlist_matching_status === "not_requested" &&
      playlistRecoveryRequestedRef.current !== release.id
    ) {
      playlistRecoveryRequestedRef.current = release.id
      void recoverPlaylistMatches(false)
    }
    return nextAnalysis
  }

  async function recoverPlaylistMatches(explicitRetry: boolean) {
    setPlaylistMatchingRetrying(true)
    setTrackAnalysis((current) => current ? { ...current, playlist_matching_status: "processing" } : current)

    const response = await fetch("/api/releases/playlist-matches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ releaseId: release.id, retry: explicitRetry }),
    })
    const result = await response.json().catch(() => null)
    setPlaylistMatchingRetrying(false)

    if (!response.ok || !result?.success) {
      setTrackAnalysis((current) => current ? {
        ...current,
        playlist_matching_status: "retryable_failure",
        playlist_matching_error_message: result?.error ?? "Playlist matching is temporarily unavailable.",
      } : current)
      return
    }

    setTrackAnalysis((current) => current ? {
      ...current,
      playlist_matches: result.playlistMatches ?? null,
      playlist_matching_status: result.status,
      playlist_matching_attempt_count: result.attemptCount,
      playlist_matching_error_code: result.errorCode ?? null,
      playlist_matching_error_message: result.errorMessage ?? null,
    } : current)
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadTrackAnalysis()
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [release.id])

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      loadCyaniteJob().then((job) => {
        if (!active || job?.status !== "completed") return
        loadReleaseTasks()
        loadTrackAnalysis()
      })
    }, 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCyaniteJob])

  useEffect(() => {
    if (!cyaniteJob || !["uploading", "processing", "cyanite_received", "normalizing", "normalized"].includes(cyaniteJob.status)) return
    const interval = window.setInterval(async () => {
      const job = await loadCyaniteJob()
      if (job?.status === "completed") {
        await Promise.all([loadReleaseTasks(), loadTrackAnalysis()])
      }
    }, 5000)
    return () => window.clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cyaniteJob?.status, loadCyaniteJob])

  const saveReleaseDate = async (nextDate: string) => {
    setSaving(true)
    setErrorMessage("")
    setSuccessMessage("")

    const { data, error } = await supabase
      .from("releases")
      .update({
        release_date: nextDate || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", release.id)
      .eq("user_id", release.user_id)
      .select("*")
      .single()

    setSaving(false)

    if (error || !data) {
      setErrorMessage(`Could not save release date: ${error?.message ?? "No release returned."}`)
      return
    }

    setRelease(data as ReleaseProject)
    setSuccessMessage("Release date saved.")
    setDatePickerOpen(false)

    if (nextDate) {
      const generationResponse = await fetch("/api/releases/generate-tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          releaseId: release.id,
        }),
      })
      const generationResult = await generationResponse.json().catch(() => null)

      if (!generationResponse.ok || !generationResult?.success) {
        setTaskMessage(generationResult?.error ?? generationResult?.message ?? "Release date saved, but tasks could not be generated.")
        return
      }

      setTaskMessage(generationResult.message ?? "Release timeline generated.")
      await loadReleaseTasks()
    }
  }

  const toggleAudioPlayback = async () => {
    if (!audioRef.current || !audioUrl) return

    if (audioPlaying) {
      audioRef.current.pause()
      setAudioPlaying(false)
      return
    }

    try {
      await audioRef.current.play()
      setAudioPlaying(true)
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : "Could not play audio preview.")
    }
  }

  const startTrackAnalysis = async (task: ReleaseTask) => {
    if (!release.audio_storage_path || cyaniteJobLoading || (cyaniteJob && ["uploading", "processing", "cyanite_received", "normalizing", "normalized"].includes(cyaniteJob.status))) return

    setCyaniteJobLoading(true)
    setTaskMessage("")
    const response = await fetch("/api/releases/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ releaseId: release.id, taskId: task.id }),
    })
    const result = await response.json().catch(() => null)
    setCyaniteJobLoading(false)

    if (result?.job) setCyaniteJob(result.job as CyaniteAnalysisJob)
    if (!response.ok || !result?.success) {
      setTaskMessage(result?.error ?? "Could not start track analysis.")
      return
    }

    if (result.task) {
      const updatedTask = result.task as ReleaseTask
      setTasks((current) => current.map((item) => item.id === updatedTask.id ? updatedTask : item))
    }
    setTaskMessage(result.alreadyComplete ? "Track analysis is already available." : "Analysis started. This can take a few minutes.")
  }

  const toggleManualTaskStatus = async (task: ReleaseTask) => {
    if (task.task_type === "automatic" || task.task_type === "triggered") return false

    setTaskMessage("")
    setUpdatingTaskId(task.id)

    const nextCompleted = task.status !== "completed"
    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        status: nextCompleted ? "completed" : "pending",
        completed_at: nextCompleted ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", task.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setUpdatingTaskId(null)

    if (error || !data) {
      setTaskMessage(`Could not update task: ${error?.message ?? "No task returned."}`)
      return false
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((currentTask) => (
      currentTask.id === task.id ? updatedTask : currentTask
    )))
    setDistributorGuideTask((currentTask) => currentTask?.id === task.id ? updatedTask : currentTask)
    return true
  }

  const handleTaskToggle = async (task: ReleaseTask) => {
    if (isRetrieveTrackDataTask(task)) {
      setTaskMessage("Use Start Analysis inside the Track Data task. Analysis never starts from the checkbox or task card.")
      return
    }
    if (isSocialContentIdeasTask(task)) {
      setSocialIdeasTask(task)
      setSocialIdeasError("")
      setSocialIdeasMessage("")
      setSocialIdeasModalOpen(true)
      return
    }

    if (isSubmitToDistributorTask(task)) {
      setDistributorGuideTask(task)
      return
    }

    if (isSocialPublishingTask(task)) {
      setSocialPublishingTask(task)
      setSocialPublishingError("")
      setSocialPublishingMessage("")
      setSocialPublishingModalOpen(true)
      return
    }

    if (isSpotifyCanvasTask(task)) {
      setSpotifyCanvasTask(task)
      setSpotifyCanvasError("")
      setSpotifyCanvasMessage("")
      setSpotifyCanvasModalOpen(true)
      return
    }

    if (isBannersTask(task)) {
      setBannersTask(task)
      setBannersError("")
      setBannersMessage("")
      setBannersModalOpen(true)
      return
    }

    if (isAlbumArtTask(task)) {
      setAlbumArtTask(task)
      setAlbumArtError("")
      setAlbumArtMessage("")
      setAlbumArtModalOpen(true)
      return
    }

    if (isSongDescriptionTask(task)) {
      setSongDescriptionTask(task)
      setSongDescriptionError("")
      setSongDescriptionMessage("")
      setSongDescriptionModalOpen(true)
      return
    }

    if (isAudienceProfileTask(task)) {
      await openAudienceProfileTask(task)
      return
    }

    if (isPlaylistPitchingTask(task)) {
      await openPlaylistPitchingTask(task)
      return
    }

    if (isTrackStoryTask(task)) {
      setTrackStoryTask(task)
      setTrackStoryError("")
      setTrackStoryMessage("")
      setTrackStoryModalOpen(true)
      return
    }

    if (isReviewSongAnalysisTask(task)) {
      setReviewAnalysisTask(task)
      setAnalysisModalOpen(true)
      setTrackAnalysisMessage(trackAnalysis ? "" : "Song analysis has not been retrieved yet.")

      if (!trackAnalysis && !trackAnalysisLoading) {
        const loadedAnalysis = await loadTrackAnalysis()
        setTrackAnalysisMessage(loadedAnalysis ? "" : "Song analysis has not been retrieved yet.")
      }

      return
    }

    if (task.task_type === "automatic") return
    if (task.task_type === "triggered") {
      setTaskMessage(task.status === "completed" ? "This task is already done." : "This task will run from its own action.")
      return
    }

    await toggleManualTaskStatus(task)
  }

  const openAudienceProfileTask = async (task: ReleaseTask) => {
    setAudienceProfileTask(task)
    setAudienceProfileError("")
    setAudienceProfileMessage("")

    if (task.ai_output?.trim()) {
      setAudienceProfileModalOpen(true)
      return
    }

    setAudienceProfileGenerating(true)
    setUpdatingTaskId(task.id)
    setTaskMessage("Generating audience profile...")

    const response = await fetch("/api/releases/audience-profile", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: task.id,
      }),
    })
    const result = await response.json().catch(() => null)

    setAudienceProfileGenerating(false)
    setUpdatingTaskId(null)

    if (!response.ok || !result?.success || !result.task) {
      setTaskMessage("")
      setAudienceProfileError(result?.error ?? "Could not generate audience profile.")
      setAudienceProfileModalOpen(true)
      return
    }

    const updatedTask = result.task as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((currentTask) => (
      currentTask.id === updatedTask.id ? updatedTask : currentTask
    )))
    setAudienceProfileTask(updatedTask)
    setTaskMessage("")
    setAudienceProfileMessage("Audience profile generated.")
    setAudienceProfileModalOpen(true)
  }

  const openPlaylistPitchingTask = async (task: ReleaseTask) => {
    setPlaylistPitchingTask(task)
    setPlaylistPitchingError("")
    setPlaylistPitchingMessage("")

    if (task.ai_output?.trim()) {
      setPlaylistPitchingModalOpen(true)
      return
    }

    setPlaylistPitchingGenerating(true)
    setUpdatingTaskId(task.id)
    setTaskMessage("Generating Spotify editorial pitch...")

    const response = await fetch("/api/releases/spotify-editorial-pitch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: task.id,
      }),
    })
    const result = await response.json().catch(() => null)

    setPlaylistPitchingGenerating(false)
    setUpdatingTaskId(null)

    if (!response.ok || !result?.success || !result.task) {
      setTaskMessage("")
      setPlaylistPitchingError(result?.error ?? "Could not generate Spotify editorial pitch.")
      setPlaylistPitchingModalOpen(true)
      return
    }

    const updatedTask = result.task as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((currentTask) => (
      currentTask.id === updatedTask.id ? updatedTask : currentTask
    )))
    setPlaylistPitchingTask(updatedTask)
    setTaskMessage("")
    setPlaylistPitchingMessage("Spotify editorial pitch generated.")
    setPlaylistPitchingModalOpen(true)
  }

  const saveTrackAnalysisEdits = async (updates: TrackAnalysisEditableValues) => {
    setTrackAnalysisSaving(true)
    setTrackAnalysisError("")
    setTrackAnalysisMessage("")

    const { data: userData, error: userError } = await supabase.auth.getUser()

    if (userError || !userData.user) {
      setTrackAnalysisSaving(false)
      setTrackAnalysisError("Sign in to save song analysis.")
      return
    }

    if (userData.user.id !== release.user_id) {
      setTrackAnalysisSaving(false)
      setTrackAnalysisError("This release does not belong to the current user.")
      return
    }

    let { data, error } = await supabase
      .from("track_analysis")
      .upsert(
        {
          release_id: release.id,
          bpm: updates.bpm,
          musical_key: updates.musical_key,
          energy_level: updates.energy_level,
          genre_tags: updates.genre_tags,
          subgenre_tags: updates.subgenre_tags,
          mood_tags: updates.mood_tags,
          mood_advanced_tags: updates.mood_advanced_tags,
          voice_presence_profile: updates.voice_presence_profile,
          predominant_voice_gender: updates.predominant_voice_gender,
          character_tags: updates.character_tags,
          movement_tags: updates.movement_tags,
          musical_era_tag: updates.musical_era_tag,
          transformer_caption: updates.transformer_caption,
          lyrics_formatted: updates.lyrics_formatted,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "release_id" }
      )
      .select(USER_TRACK_ANALYSIS_COLUMNS)
      .single()

    if (isMissingPlaylistMatchingState(error)) {
      const legacyResult = await supabase
        .from("track_analysis")
        .select(LEGACY_USER_TRACK_ANALYSIS_COLUMNS)
        .eq("release_id", release.id)
        .single()
      data = legacyResult.data ? withLegacyPlaylistMatchingState(legacyResult.data) : null
      error = legacyResult.error
    }

    setTrackAnalysisSaving(false)

    if (error || !data) {
      setTrackAnalysisError(`Could not save song analysis: ${error?.message ?? "No analysis returned."}`)
      return
    }

    setTrackAnalysis(normalizeTrackAnalysisForPresentation(data as TrackAnalysis))
    setTrackAnalysisMessage("Song analysis saved.")
  }

  const retryLyricsExtraction = async () => {
    setLyricsRetrying(true)
    setTrackAnalysisError("")
    setTrackAnalysisMessage("")

    const response = await fetch("/api/releases/lyrics/retry", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
      }),
    })
    const result = await response.json().catch(() => null)

    setLyricsRetrying(false)

    if (!response.ok || !result?.success || !result.trackAnalysis) {
      setTrackAnalysisError(result?.error ?? "Could not retry lyrics extraction.")
      return
    }

    setTrackAnalysis(normalizeTrackAnalysisForPresentation(result.trackAnalysis as TrackAnalysis))
    setTrackAnalysisMessage(result.lyricsError ? `Lyrics retry finished with an issue: ${result.lyricsError}` : "Lyrics extraction updated.")
  }

  const completeReviewAnalysisTask = async () => {
    if (!reviewAnalysisTask) return

    setTrackAnalysisSaving(true)
    setTrackAnalysisError("")
    setTrackAnalysisMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", reviewAnalysisTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setTrackAnalysisSaving(false)

    if (error || !data) {
      setTrackAnalysisError(`Could not complete review task: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setReviewAnalysisTask(completedTask)
    setTrackAnalysisMessage("Review completed.")
    setAnalysisModalOpen(false)
  }

  const refineTrackStory = async (rawText: string, selectedChips: string[]): Promise<string | null> => {
    if (!trackStoryTask || trackStoryRefiningRef.current) return null

    trackStoryRefiningRef.current = true
    setTrackStoryRefining(true)
    setTrackStoryError("")
    setTrackStoryMessage("")

    try {
      const response = await fetch("/api/releases/track-story/refine", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          taskId: trackStoryTask.id,
          rawText,
          selectedChips,
        }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success || typeof result.refinedStory !== "string") {
        setTrackStoryError(result?.error ?? "Could not refine Track Story.")
        return null
      }

      setTrackStoryMessage("Track Story refined.")
      return result.refinedStory
    } catch {
      setTrackStoryError("Could not refine Track Story. Please try again.")
      return null
    } finally {
      trackStoryRefiningRef.current = false
      setTrackStoryRefining(false)
    }
  }

  const saveTrackStory = async (userInput: string, aiOutput: string): Promise<ReleaseTask | null> => {
    if (!trackStoryTask) return null

    setTrackStorySaving(true)
    setTrackStoryError("")
    setTrackStoryMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: userInput.trim() || null,
        ai_output: aiOutput.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", trackStoryTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setTrackStorySaving(false)

    if (error || !data) {
      setTrackStoryError(`Could not save track story: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setTrackStoryTask(updatedTask)
    setTrackStoryMessage("Track story saved.")
    return updatedTask
  }

  const completeTrackStory = async (userInput: string, aiOutput: string) => {
    if (!trackStoryTask) return

    setTrackStorySaving(true)
    setTrackStoryError("")
    setTrackStoryMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: userInput.trim() || null,
        ai_output: aiOutput.trim() || null,
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", trackStoryTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setTrackStorySaving(false)

    if (error || !data) {
      setTrackStoryError(`Could not complete track story: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setTrackStoryTask(completedTask)
    setTrackStoryMessage("Track story completed.")
    setTrackStoryModalOpen(false)
    setTrackStoryTask(null)
  }

  const generateSongDescription = async (currentText = "", styleInstruction = ""): Promise<string | null> => {
    if (!songDescriptionTask) return null

    setSongDescriptionGenerating(true)
    setSongDescriptionError("")
    setSongDescriptionMessage("")

    const response = await fetch("/api/releases/song-description", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: songDescriptionTask.id,
        currentText,
        styleInstruction,
      }),
    })
    const result = await response.json().catch(() => null)

    setSongDescriptionGenerating(false)

    if (!response.ok || !result?.success || typeof result.description !== "string") {
      setSongDescriptionError(result?.error ?? "Could not generate song description.")
      return null
    }

    setSongDescriptionMessage(styleInstruction ? "Description updated." : "Description generated.")
    return result.description
  }

  const saveSongDescription = async (description: string): Promise<ReleaseTask | null> => {
    if (!songDescriptionTask) return null

    setSongDescriptionSaving(true)
    setSongDescriptionError("")
    setSongDescriptionMessage("")

    const finalDescription = description.trim()
    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: finalDescription || null,
        ai_output: finalDescription || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", songDescriptionTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSongDescriptionSaving(false)

    if (error || !data) {
      setSongDescriptionError(`Could not save song description: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setSongDescriptionTask(updatedTask)
    setSongDescriptionMessage("Song description saved.")
    return updatedTask
  }

  const completeSongDescription = async (description: string) => {
    if (!songDescriptionTask) return

    setSongDescriptionSaving(true)
    setSongDescriptionError("")
    setSongDescriptionMessage("")

    const finalDescription = description.trim()
    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: finalDescription || null,
        ai_output: finalDescription || null,
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", songDescriptionTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSongDescriptionSaving(false)

    if (error || !data) {
      setSongDescriptionError(`Could not complete song description: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setSongDescriptionTask(completedTask)
    setSongDescriptionMessage("Song description completed.")
    setSongDescriptionModalOpen(false)
    setSongDescriptionTask(null)
  }

  const saveAudienceProfile = async (profile: AudienceProfile): Promise<ReleaseTask | null> => {
    if (!audienceProfileTask) return null

    setAudienceProfileSaving(true)
    setAudienceProfileError("")
    setAudienceProfileMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(profile),
        updated_at: new Date().toISOString(),
      })
      .eq("id", audienceProfileTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setAudienceProfileSaving(false)

    if (error || !data) {
      setAudienceProfileError(`Could not save audience profile: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setAudienceProfileTask(updatedTask)
    setAudienceProfileMessage("Audience profile saved.")
    return updatedTask
  }

  const completeAudienceProfile = async (profile: AudienceProfile) => {
    if (!audienceProfileTask) return

    setAudienceProfileSaving(true)
    setAudienceProfileError("")
    setAudienceProfileMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(profile),
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", audienceProfileTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setAudienceProfileSaving(false)

    if (error || !data) {
      setAudienceProfileError(`Could not complete audience profile: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setAudienceProfileTask(completedTask)
    setAudienceProfileMessage("Audience profile completed.")
    setAudienceProfileModalOpen(false)
    setAudienceProfileTask(null)
  }

  const saveSpotifyEditorialPitch = async (pitch: SpotifyEditorialPitch): Promise<ReleaseTask | null> => {
    if (!playlistPitchingTask) return null

    setPlaylistPitchingSaving(true)
    setPlaylistPitchingError("")
    setPlaylistPitchingMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(pitch),
        updated_at: new Date().toISOString(),
      })
      .eq("id", playlistPitchingTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setPlaylistPitchingSaving(false)

    if (error || !data) {
      setPlaylistPitchingError(`Could not save playlist pitching task: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setPlaylistPitchingTask(updatedTask)
    setPlaylistPitchingMessage("Playlist pitching task saved.")
    return updatedTask
  }

  const completeSpotifyEditorialPitch = async (pitch: SpotifyEditorialPitch) => {
    if (!playlistPitchingTask) return

    setPlaylistPitchingSaving(true)
    setPlaylistPitchingError("")
    setPlaylistPitchingMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(pitch),
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", playlistPitchingTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setPlaylistPitchingSaving(false)

    if (error || !data) {
      setPlaylistPitchingError(`Could not complete playlist pitching task: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setPlaylistPitchingTask(completedTask)
    setPlaylistPitchingMessage("Playlist pitching task completed.")
    setPlaylistPitchingModalOpen(false)
    setPlaylistPitchingTask(null)
  }

  const loadArtworkSignedUrl = async (storagePath: string): Promise<string | null> => {
    const { data, error } = await supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(storagePath, 60 * 60)

    if (error) {
      setAlbumArtError(`Could not load artwork preview: ${error.message}`)
      return null
    }

    return data.signedUrl
  }

  const uploadAlbumArtwork = async (file: File, promptText: string): Promise<AlbumArtworkOption | null> => {
    if (!albumArtTask) return null

    setAlbumArtSaving(true)
    setAlbumArtError("")
    setAlbumArtMessage("")

    const validationMessage = validateImageUpload(file)
    if (validationMessage || file.type === "image/gif") {
      setAlbumArtSaving(false)
      setAlbumArtError(validationMessage ?? "Upload a PNG, JPEG, or WebP image.")
      return null
    }

    const finalStoragePath = `${release.user_id}/${release.id}/artwork/final.${getImageExtension(file)}`
    const { error: uploadError } = await supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .upload(finalStoragePath, file, {
        contentType: file.type,
        upsert: true,
      })

    if (uploadError) {
      setAlbumArtSaving(false)
      setAlbumArtError(`Could not upload artwork: ${uploadError.message}`)
      return null
    }

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: promptText.trim() || null,
        ai_output: finalStoragePath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", albumArtTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setAlbumArtSaving(false)

    if (error || !data) {
      await supabase.storage.from(RELEASE_ARTWORK_BUCKET).remove([finalStoragePath])
      setAlbumArtError(`Could not save uploaded artwork: ${error?.message ?? "No task returned."}`)
      return null
    }

    const previousStoragePath = albumArtTask.ai_output?.trim()
    if (previousStoragePath && previousStoragePath !== finalStoragePath && previousStoragePath.startsWith(`${release.user_id}/${release.id}/artwork/`)) {
      await supabase.storage.from(RELEASE_ARTWORK_BUCKET).remove([previousStoragePath])
    }

    const updatedTask = data as unknown as ReleaseTask
    const signedUrl = await loadArtworkSignedUrl(finalStoragePath)
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setAlbumArtTask(updatedTask)
    setAlbumArtMessage("Artwork uploaded.")
    return signedUrl ? { storagePath: finalStoragePath, signedUrl } : null
  }

  const generateAlbumArtwork = async (promptText: string, selectedChips: string[]): Promise<AlbumArtworkGenerationResult> => {
    if (!albumArtTask) return { options: [], attemptsRemaining: null }

    setAlbumArtGenerating(true)
    setAlbumArtError("")
    setAlbumArtMessage("")

    const response = await fetch("/api/releases/album-art/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: albumArtTask.id,
        promptText,
        selectedChips,
      }),
    })
    const result = await response.json().catch(() => null)

    setAlbumArtGenerating(false)

    if (!response.ok || !result?.success || !Array.isArray(result.options)) {
      setAlbumArtError(result?.error ?? "Could not generate album art.")
      return {
        options: [],
        attemptsRemaining: typeof result?.attemptsRemaining === "number" ? result.attemptsRemaining : null,
      }
    }

    setAlbumArtMessage(`Generated ${result.options.length} artwork option${result.options.length === 1 ? "" : "s"}.`)
    return {
      options: result.options as AlbumArtworkOption[],
      attemptsRemaining: typeof result.attemptsRemaining === "number" ? result.attemptsRemaining : null,
    }
  }

  const completeAlbumArtwork = async (promptText: string, selectedStoragePath: string, tempStoragePaths: string[]) => {
    if (!albumArtTask) return

    setAlbumArtSaving(true)
    setAlbumArtError("")
    setAlbumArtMessage("")

    const response = await fetch("/api/releases/album-art/complete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: albumArtTask.id,
        promptText,
        selectedStoragePath,
        tempStoragePaths,
      }),
    })
    const result = await response.json().catch(() => null)

    setAlbumArtSaving(false)

    if (!response.ok || !result?.success || !result.task) {
      setAlbumArtError(result?.error ?? "Could not complete album art task.")
      return
    }

    const completedTask = result.task as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setAlbumArtTask(completedTask)
    setAlbumArtMessage("Album art completed.")
    setAlbumArtModalOpen(false)
    setAlbumArtTask(null)
  }

  const cleanupAlbumArtworkOptions = async (tempStoragePaths: string[]) => {
    if (tempStoragePaths.length === 0) return

    await fetch("/api/releases/album-art/cleanup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        tempStoragePaths,
      }),
    }).catch(() => null)
  }

  const loadBannerSignedUrl = async (storagePath: string): Promise<string | null> => {
    const { data, error } = await supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(storagePath, 60 * 60)

    if (error) {
      setBannersError(`Could not load banner preview: ${error.message}`)
      return null
    }

    return data.signedUrl
  }

  const uploadBanner = async (file: File, promptText: string): Promise<BannerOption | null> => {
    if (!bannersTask) return null

    setBannersSaving(true)
    setBannersError("")
    setBannersMessage("")

    const validationMessage = validateImageUpload(file)
    if (validationMessage || file.type === "image/gif") {
      setBannersSaving(false)
      setBannersError(validationMessage ?? "Upload a PNG, JPEG, or WebP image.")
      return null
    }

    const finalStoragePath = `${release.user_id}/${release.id}/banners/final.${getImageExtension(file)}`
    const { error: uploadError } = await supabase.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .upload(finalStoragePath, file, {
        contentType: file.type,
        upsert: true,
      })

    if (uploadError) {
      setBannersSaving(false)
      setBannersError(`Could not upload banner: ${uploadError.message}`)
      return null
    }

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: promptText.trim() || null,
        ai_output: finalStoragePath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", bannersTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setBannersSaving(false)

    if (error || !data) {
      await supabase.storage.from(RELEASE_ARTWORK_BUCKET).remove([finalStoragePath])
      setBannersError(`Could not save uploaded banner: ${error?.message ?? "No task returned."}`)
      return null
    }

    const previousStoragePath = bannersTask.ai_output?.trim()
    if (previousStoragePath && previousStoragePath !== finalStoragePath && previousStoragePath.startsWith(`${release.user_id}/${release.id}/banners/`)) {
      await supabase.storage.from(RELEASE_ARTWORK_BUCKET).remove([previousStoragePath])
    }

    const updatedTask = data as unknown as ReleaseTask
    const signedUrl = await loadBannerSignedUrl(finalStoragePath)
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setBannersTask(updatedTask)
    setBannersMessage("Banner uploaded.")
    return signedUrl ? { storagePath: finalStoragePath, signedUrl } : null
  }

  const generateBanners = async (promptText: string, selectedChips: string[]): Promise<BannerGenerationResult> => {
    if (!bannersTask) return { options: [], attemptsRemaining: null }

    setBannersGenerating(true)
    setBannersError("")
    setBannersMessage("")

    const response = await fetch("/api/releases/banners/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: bannersTask.id,
        promptText,
        selectedChips,
      }),
    })
    const result = await response.json().catch(() => null)

    setBannersGenerating(false)

    if (!response.ok || !result?.success || !Array.isArray(result.options)) {
      setBannersError(result?.error ?? "Could not generate banners.")
      return {
        options: [],
        attemptsRemaining: typeof result?.attemptsRemaining === "number" ? result.attemptsRemaining : null,
      }
    }

    const referenceFallback = selectedChips.includes("Use album art as inspiration") && result.referenceApplied === false
    setBannersMessage(
      referenceFallback
        ? `Generated ${result.options.length} banner option${result.options.length === 1 ? "" : "s"} using the release palette and visual context; the album-art reference was unavailable.`
        : `Generated ${result.options.length} banner option${result.options.length === 1 ? "" : "s"}.`
    )
    return {
      options: result.options as BannerOption[],
      attemptsRemaining: typeof result.attemptsRemaining === "number" ? result.attemptsRemaining : null,
    }
  }

  const completeBanner = async (promptText: string, selectedStoragePath: string, tempStoragePaths: string[]) => {
    if (!bannersTask) return

    setBannersSaving(true)
    setBannersError("")
    setBannersMessage("")

    const response = await fetch("/api/releases/banners/complete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: bannersTask.id,
        promptText,
        selectedStoragePath,
        tempStoragePaths,
      }),
    })
    const result = await response.json().catch(() => null)

    setBannersSaving(false)

    if (!response.ok || !result?.success || !result.task) {
      setBannersError(result?.error ?? "Could not complete banners task.")
      return
    }

    const completedTask = result.task as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setBannersTask(completedTask)
    setBannersMessage("Banners completed.")
    setBannersModalOpen(false)
    setBannersTask(null)
  }

  const cleanupBannerOptions = async (tempStoragePaths: string[]) => {
    if (tempStoragePaths.length === 0) return

    await fetch("/api/releases/banners/cleanup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        tempStoragePaths,
      }),
    }).catch(() => null)
  }

  const saveSpotifyCanvas = async (state: SpotifyCanvasState): Promise<ReleaseTask | null> => {
    if (!spotifyCanvasTask) return null

    const { state: stateToSave, cleanupPaths } = prepareSpotifyCanvasPreservationState(state)
    setSpotifyCanvasSaving(true)
    setSpotifyCanvasError("")
    setSpotifyCanvasMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: JSON.stringify(stateToSave),
        updated_at: new Date().toISOString(),
      })
      .eq("id", spotifyCanvasTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSpotifyCanvasSaving(false)

    if (error || !data) {
      setSpotifyCanvasError(`Could not save Spotify Canvas task: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setSpotifyCanvasTask(updatedTask)
    setSpotifyCanvasMessage("Spotify Canvas task saved.")
    await cleanupSpotifyCanvasFiles(cleanupPaths)
    return updatedTask
  }

  const persistSpotifyCanvas = async (state: SpotifyCanvasState): Promise<ReleaseTask | null> => {
    if (!spotifyCanvasTask) return null

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: JSON.stringify(state),
        updated_at: new Date().toISOString(),
      })
      .eq("id", spotifyCanvasTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    if (error || !data) {
      console.error("Could not persist Spotify Canvas state:", error?.message ?? "No task returned.")
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setSpotifyCanvasTask(updatedTask)
    return updatedTask
  }

  const completeSpotifyCanvas = async (state: SpotifyCanvasState) => {
    if (!spotifyCanvasTask) return

    const { state: stateToSave, cleanupPaths } = prepareSpotifyCanvasPreservationState(state)
    setSpotifyCanvasSaving(true)
    setSpotifyCanvasError("")
    setSpotifyCanvasMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: JSON.stringify(stateToSave),
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", spotifyCanvasTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSpotifyCanvasSaving(false)

    if (error || !data) {
      setSpotifyCanvasError(`Could not complete Spotify Canvas task: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setSpotifyCanvasTask(completedTask)
    setSpotifyCanvasMessage("Spotify Canvas task completed.")
    await cleanupSpotifyCanvasFiles(cleanupPaths)
    setSpotifyCanvasModalOpen(false)
    setSpotifyCanvasTask(null)
  }

  const generateSocialContentOptions = async ({
    state,
    item,
    optionIndex,
    optionCount = 1,
  }: {
    state: SocialContentIdeasState
    item: SocialContentIdeaItem
    optionIndex: number
    optionCount?: number
  }): Promise<SocialContentOption[]> => {
    if (!socialIdeasTask) return []

    const generationKey = optionCount > 1 ? `${item.timeline_task_id}:batch` : `${item.timeline_task_id}:${optionIndex}`
    setSocialIdeasGeneratingKey(generationKey)
    setSocialIdeasError("")
    setSocialIdeasMessage("")

    const displayedIdeaTitles = state.items
      .flatMap((stateItem) => stateItem.options)
      .map((option) => option.sourceIdeaTitle || option.title)
      .filter(Boolean)

    const response = await fetch("/api/releases/social-content-ideas/generate-option", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: socialIdeasTask.id,
        timelineTaskId: item.timeline_task_id,
        slot: item.slot,
        purpose: item.purpose,
        optionCount,
        displayedIdeaTitles,
      }),
    })
    const result = await response.json().catch(() => null)

    setSocialIdeasGeneratingKey(null)

    const options = Array.isArray(result?.options) ? result.options : result?.option ? [result.option] : []

    if (!response.ok || !result?.success || options.length === 0) {
      setSocialIdeasError(result?.error ?? "Could not generate social content idea.")
      return []
    }

    return options as SocialContentOption[]
  }

  const saveSocialContentIdeas = async (state: SocialContentIdeasState): Promise<ReleaseTask | null> => {
    if (!socialIdeasTask) return null

    setSocialIdeasSaving(true)
    setSocialIdeasError("")
    setSocialIdeasMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(state),
        updated_at: new Date().toISOString(),
      })
      .eq("id", socialIdeasTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSocialIdeasSaving(false)

    if (error || !data) {
      setSocialIdeasError(`Could not save social content ideas: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === updatedTask.id ? updatedTask : task
    )))
    setSocialIdeasTask(updatedTask)
    setSocialIdeasMessage("Social content ideas saved.")
    return updatedTask
  }

  const completeSocialContentIdeas = async (state: SocialContentIdeasState) => {
    if (!socialIdeasTask) return

    setSocialIdeasSaving(true)
    setSocialIdeasError("")
    setSocialIdeasMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        ai_output: JSON.stringify(state),
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", socialIdeasTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSocialIdeasSaving(false)

    if (error || !data) {
      setSocialIdeasError(`Could not complete social content ideas: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => (
      task.id === completedTask.id ? completedTask : task
    )))
    setSocialIdeasTask(completedTask)
    setSocialIdeasMessage("Social content ideas completed.")
    setSocialIdeasModalOpen(false)
    setSocialIdeasTask(null)
  }

  const generateSocialPublishingContent = async ({
    userNotes,
    preferredFormat,
  }: {
    userNotes: string
    preferredFormat: string
  }): Promise<{ userInput: SocialPublishingUserInput; aiOutput: SocialPublishingOutput } | null> => {
    if (!socialPublishingTask) return null

    setSocialPublishingGenerating(true)
    setSocialPublishingError("")
    setSocialPublishingMessage("")

    const response = await fetch("/api/releases/social-publishing/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        taskId: socialPublishingTask.id,
        userNotes,
        preferredFormat,
      }),
    })
    const result = await response.json().catch(() => null)

    setSocialPublishingGenerating(false)

    if (!response.ok || !result?.success || !result.userInput || !result.aiOutput) {
      setSocialPublishingError(result?.error ?? "Could not generate social publishing content.")
      return null
    }

    setSocialPublishingMessage("Social publishing content generated.")
    return {
      userInput: result.userInput as SocialPublishingUserInput,
      aiOutput: result.aiOutput as SocialPublishingOutput,
    }
  }

  const saveSocialPublishingContent = async (
    userInput: SocialPublishingUserInput,
    aiOutput: SocialPublishingOutput
  ): Promise<ReleaseTask | null> => {
    if (!socialPublishingTask) return null

    setSocialPublishingSaving(true)
    setSocialPublishingError("")
    setSocialPublishingMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: JSON.stringify(userInput),
        ai_output: JSON.stringify(aiOutput),
        updated_at: new Date().toISOString(),
      })
      .eq("id", socialPublishingTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSocialPublishingSaving(false)

    if (error || !data) {
      setSocialPublishingError(`Could not save social publishing content: ${error?.message ?? "No task returned."}`)
      return null
    }

    const updatedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => task.id === updatedTask.id ? updatedTask : task))
    setSocialPublishingTask(updatedTask)
    setSocialPublishingMessage("Social publishing content saved.")
    return updatedTask
  }

  const generateSocialPublishingMockups = async (): Promise<{ aiOutput: SocialPublishingOutput; mockups: SocialPublishingMockup[] } | null> => {
    if (!socialPublishingTask) return null

    setSocialPublishingMockupGenerating(true)
    setSocialPublishingError("")
    setSocialPublishingMessage("")

    let response: Response
    let result: Record<string, unknown> | null

    try {
      response = await fetch("/api/release/content-mockups/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          taskId: socialPublishingTask.id,
        }),
      })
      result = await response.json().catch(() => null)
    } catch (error) {
      setSocialPublishingMockupGenerating(false)
      setSocialPublishingError(error instanceof Error ? `Could not generate social content mockups: ${error.message}` : "Could not generate social content mockups.")
      return null
    }

    setSocialPublishingMockupGenerating(false)

    if (!response.ok || !result?.success || !result.aiOutput || !Array.isArray(result.mockups)) {
      setSocialPublishingError(typeof result?.error === "string" ? result.error : "Could not generate social content mockups.")
      return null
    }

    if (result.task) {
      const updatedTask = result.task as ReleaseTask
      setTasks((currentTasks) => currentTasks.map((task) => task.id === updatedTask.id ? updatedTask : task))
      setSocialPublishingTask(updatedTask)
    }

    setSocialPublishingMessage("Social content mockups generated.")
    return {
      aiOutput: result.aiOutput as SocialPublishingOutput,
      mockups: result.mockups as SocialPublishingMockup[],
    }
  }

  const completeSocialPublishingContent = async (
    userInput: SocialPublishingUserInput,
    aiOutput: SocialPublishingOutput
  ) => {
    if (!socialPublishingTask) return

    setSocialPublishingSaving(true)
    setSocialPublishingError("")
    setSocialPublishingMessage("")

    const { data, error } = await supabase
      .from("release_tasks")
      .update({
        user_input: JSON.stringify(userInput),
        ai_output: JSON.stringify(aiOutput),
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", socialPublishingTask.id)
      .eq("user_id", release.user_id)
      .select(RELEASE_TASK_SELECT_COLUMNS)
      .single()

    setSocialPublishingSaving(false)

    if (error || !data) {
      setSocialPublishingError(`Could not complete social publishing task: ${error?.message ?? "No task returned."}`)
      return
    }

    const completedTask = data as unknown as ReleaseTask
    setTasks((currentTasks) => currentTasks.map((task) => task.id === completedTask.id ? completedTask : task))
    setSocialPublishingTask(completedTask)
    setSocialPublishingMessage("Social publishing task completed.")
    setSocialPublishingModalOpen(false)
    setSocialPublishingTask(null)
  }

  const cleanupSpotifyCanvasFiles = async (storagePaths: string[]) => {
    if (storagePaths.length === 0) return

    await fetch("/api/release/canvas/cleanup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        storagePaths,
      }),
    }).catch(() => null)
  }

  return (
    <main style={themeStyle} className="min-h-screen bg-[#070A12] text-slate-100">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onEnded={() => setAudioPlaying(false)}
          onPause={() => setAudioPlaying(false)}
          onPlay={() => setAudioPlaying(true)}
        />
      )}
      <ReleaseBanner
        release={release}
        showSongAnalysis={tasks.some((task) => isReviewSongAnalysisTask(task) && task.status === "completed")}
        showVisuals={tasks.some((task) => task.task_code === ALBUM_ART_TASK_CODE && task.status === "completed")}
        datePickerOpen={datePickerOpen}
        saving={saving}
        errorMessage={errorMessage}
        successMessage={successMessage}
        audioUrl={audioUrl}
        audioError={audioError}
        audioPlaying={audioPlaying}
        artworkUrl={releaseArtworkUrl}
        releaseBannerUrl={releaseBannerUrl}
        bannerProgress={bannerProgress}
        onToggleDatePicker={() => setDatePickerOpen((open) => !open)}
        onSelectDate={saveReleaseDate}
        onToggleAudio={toggleAudioPlayback}
        onOpenSongAnalysis={() => {
          setAnalysisSummaryModalOpen(true)
          setTrackAnalysisMessage("")
          if (!trackAnalysis && !trackAnalysisLoading) {
            loadTrackAnalysis()
          }
        }}
        onOpenVisuals={() => setVisualsModalOpen(true)}
      />

      <div className="mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <ReleaseTimeline
          releaseId={release.id}
          tasks={tasks}
          loading={tasksLoading}
          errorMessage={tasksError}
          actionMessage={taskMessage}
          updatingTaskId={updatingTaskId}
          audioAvailable={Boolean(release.audio_storage_path)}
          cyaniteJob={cyaniteJob}
          cyaniteJobLoading={cyaniteJobLoading}
          onStartAnalysis={startTrackAnalysis}
          onTaskToggle={handleTaskToggle}
          onTaskCheckboxToggle={toggleManualTaskStatus}
        />
      </div>

      {analysisSummaryModalOpen && (
        <SongAnalysisSnapshotModal
          releaseTitle={release.title}
          analysis={trackAnalysis}
          audienceProfile={audienceProfileSnapshot}
          audienceProfileAvailable={hasAudienceProfileContent(audienceProfileSnapshot)}
          loading={trackAnalysisLoading}
          errorMessage={trackAnalysisError}
          onClose={() => setAnalysisSummaryModalOpen(false)}
          onReload={loadTrackAnalysis}
          onRetryPlaylistMatching={() => recoverPlaylistMatches(true)}
          playlistMatchingRetrying={playlistMatchingRetrying}
        />
      )}

      {visualsModalOpen && (
        <ReleaseVisualsModal
          release={release}
          tasks={tasks}
          artworkUrl={releaseArtworkUrl}
          releaseBannerUrl={releaseBannerUrl}
          onClose={() => setVisualsModalOpen(false)}
        />
      )}

      {distributorGuideTask && (
        <DistributorGuideModal
          task={distributorGuideTask}
          updating={updatingTaskId === distributorGuideTask.id}
          onMarkComplete={async () => {
            if (distributorGuideTask.status === "completed") {
              setDistributorGuideTask(null)
              return
            }

            const completed = await toggleManualTaskStatus(distributorGuideTask)
            if (completed) setDistributorGuideTask(null)
          }}
          onClose={() => setDistributorGuideTask(null)}
        />
      )}

      {analysisModalOpen && (
        <SongAnalysisModal
          releaseTitle={release.title}
          analysis={trackAnalysis}
          loading={trackAnalysisLoading}
          saving={trackAnalysisSaving}
          reviewTask={reviewAnalysisTask}
          errorMessage={trackAnalysisError}
          successMessage={trackAnalysisMessage}
          onClose={() => {
            setAnalysisModalOpen(false)
            setReviewAnalysisTask(null)
          }}
          onReload={loadTrackAnalysis}
          onRetryPlaylistMatching={() => recoverPlaylistMatches(true)}
          playlistMatchingRetrying={playlistMatchingRetrying}
          onSave={saveTrackAnalysisEdits}
          onRetryLyrics={retryLyricsExtraction}
          lyricsRetrying={lyricsRetrying}
          onReviewCompleted={completeReviewAnalysisTask}
        />
      )}

      {trackStoryModalOpen && trackStoryTask && (
        <TrackStoryModal
          task={trackStoryTask}
          artistPerspective={artistPerspective}
          saving={trackStorySaving}
          refining={trackStoryRefining}
          errorMessage={trackStoryError}
          successMessage={trackStoryMessage}
          onClose={() => {
            setTrackStoryModalOpen(false)
            setTrackStoryTask(null)
          }}
          onRefine={refineTrackStory}
          onSave={saveTrackStory}
          onComplete={completeTrackStory}
        />
      )}

      {songDescriptionModalOpen && songDescriptionTask && (
        <SongDescriptionModal
          task={songDescriptionTask}
          saving={songDescriptionSaving}
          generating={songDescriptionGenerating}
          errorMessage={songDescriptionError}
          successMessage={songDescriptionMessage}
          onClose={() => {
            setSongDescriptionModalOpen(false)
            setSongDescriptionTask(null)
          }}
          onGenerate={generateSongDescription}
          onSave={saveSongDescription}
          onComplete={completeSongDescription}
        />
      )}

      {audienceProfileModalOpen && audienceProfileTask && (
        <AudienceProfileModal
          task={audienceProfileTask}
          saving={audienceProfileSaving}
          generating={audienceProfileGenerating}
          errorMessage={audienceProfileError}
          successMessage={audienceProfileMessage}
          onClose={() => {
            setAudienceProfileModalOpen(false)
            setAudienceProfileTask(null)
          }}
          onSave={saveAudienceProfile}
          onComplete={completeAudienceProfile}
        />
      )}

      {playlistPitchingModalOpen && playlistPitchingTask && (
        <SpotifyEditorialPitchModal
          task={playlistPitchingTask}
          trackAnalysis={trackAnalysis}
          saving={playlistPitchingSaving}
          generating={playlistPitchingGenerating}
          errorMessage={playlistPitchingError}
          successMessage={playlistPitchingMessage}
          onClose={() => {
            setPlaylistPitchingModalOpen(false)
            setPlaylistPitchingTask(null)
          }}
          onSave={saveSpotifyEditorialPitch}
          onComplete={completeSpotifyEditorialPitch}
        />
      )}

      {albumArtModalOpen && albumArtTask && (
        <AlbumArtModal
          task={albumArtTask}
          release={release}
          saving={albumArtSaving}
          generating={albumArtGenerating}
          errorMessage={albumArtError}
          successMessage={albumArtMessage}
          onClose={(tempStoragePaths) => {
            cleanupAlbumArtworkOptions(tempStoragePaths)
            setAlbumArtModalOpen(false)
            setAlbumArtTask(null)
          }}
          onLoadSignedUrl={loadArtworkSignedUrl}
          onUpload={uploadAlbumArtwork}
          onGenerate={generateAlbumArtwork}
          onComplete={completeAlbumArtwork}
        />
      )}

      {bannersModalOpen && bannersTask && (
        <BannersModal
          task={bannersTask}
          release={release}
          saving={bannersSaving}
          generating={bannersGenerating}
          errorMessage={bannersError}
          successMessage={bannersMessage}
          onClose={(tempStoragePaths) => {
            cleanupBannerOptions(tempStoragePaths)
            setBannersModalOpen(false)
            setBannersTask(null)
          }}
          onLoadSignedUrl={loadBannerSignedUrl}
          onUpload={uploadBanner}
          onGenerate={generateBanners}
          onComplete={completeBanner}
        />
      )}

      {spotifyCanvasModalOpen && spotifyCanvasTask && (
        <SpotifyCanvasModal
          task={spotifyCanvasTask}
          release={release}
          tasks={tasks}
          artworkUrl={releaseArtworkUrl}
          bannerUrl={releaseBannerUrl}
          artistPhotoUrl={artistPhotoUrl}
          saving={spotifyCanvasSaving}
          errorMessage={spotifyCanvasError}
          successMessage={spotifyCanvasMessage}
          onClose={() => {
            setSpotifyCanvasModalOpen(false)
            setSpotifyCanvasTask(null)
          }}
          onSave={saveSpotifyCanvas}
          onPersist={persistSpotifyCanvas}
          onComplete={completeSpotifyCanvas}
        />
      )}

      {socialIdeasModalOpen && socialIdeasTask && (
        <SocialContentIdeasModal
          task={socialIdeasTask}
          tasks={tasks}
          release={release}
          saving={socialIdeasSaving}
          generatingKey={socialIdeasGeneratingKey}
          errorMessage={socialIdeasError}
          successMessage={socialIdeasMessage}
          onClose={() => {
            setSocialIdeasModalOpen(false)
            setSocialIdeasTask(null)
          }}
          onGenerateOptions={generateSocialContentOptions}
          onSave={saveSocialContentIdeas}
          onComplete={completeSocialContentIdeas}
        />
      )}

      {socialPublishingModalOpen && socialPublishingTask && (
        <SocialPublishingTaskModal
          task={socialPublishingTask}
          tasks={tasks}
          release={release}
          artistName={artistName}
          artistPhotoUrl={artistPhotoUrl}
          saving={socialPublishingSaving}
          generating={socialPublishingGenerating}
          generatingMockups={socialPublishingMockupGenerating}
          errorMessage={socialPublishingError}
          successMessage={socialPublishingMessage}
          onClose={() => {
            setSocialPublishingModalOpen(false)
            setSocialPublishingTask(null)
          }}
          onGenerate={generateSocialPublishingContent}
          onGenerateMockups={generateSocialPublishingMockups}
          onSave={saveSocialPublishingContent}
          onComplete={completeSocialPublishingContent}
        />
      )}
    </main>
  )
}

function ReleaseBanner({
  release,
  showSongAnalysis,
  showVisuals,
  datePickerOpen,
  saving,
  errorMessage,
  successMessage,
  audioUrl,
  audioError,
  audioPlaying,
  artworkUrl,
  releaseBannerUrl,
  bannerProgress,
  onToggleDatePicker,
  onSelectDate,
  onToggleAudio,
  onOpenSongAnalysis,
  onOpenVisuals,
}: {
  release: ReleaseProject
  showSongAnalysis: boolean
  showVisuals: boolean
  datePickerOpen: boolean
  saving: boolean
  errorMessage: string
  successMessage: string
  audioUrl: string | null
  audioError: string
  audioPlaying: boolean
  artworkUrl: string | null
  releaseBannerUrl: string | null
  bannerProgress: number
  onToggleDatePicker: () => void
  onSelectDate: (value: string) => void
  onToggleAudio: () => void
  onOpenSongAnalysis: () => void
  onOpenVisuals: () => void
}) {
  const hasReleaseDate = Boolean(release.release_date)
  const calendarDate = formatReleaseCalendarDate(release.release_date)
  const bannerStyle = {
    "--banner-progress": bannerProgress.toString(),
  } as CSSProperties & Record<string, string>

  return (
    <header className="sticky top-11 z-30 border-b border-white/10 bg-[#070A12]/95 backdrop-blur-xl">
      <div
        style={bannerStyle}
        className="release-banner relative left-1/2 right-1/2 -mx-[50vw] w-screen border-y border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/35 via-[color:var(--release-secondary)]/25 to-[color:var(--release-accent)]/30 px-5 shadow-[0_25px_60px_rgba(0,0,0,0.35)] transition-colors duration-500 md:px-8"
      >
        {releaseBannerUrl && (
          <img
            src={releaseBannerUrl}
            alt={`${release.title} release banner`}
            className="absolute inset-0 h-full w-full object-cover opacity-70"
          />
        )}
        {releaseBannerUrl && <div className="absolute inset-0 bg-slate-950/50" />}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.16),transparent_30%,transparent_70%,color-mix(in_srgb,var(--release-accent)_18%,transparent))]" />
        <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4 sm:gap-6">
            <div className="release-art relative mt-2 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-[radial-gradient(circle_at_25%_20%,color-mix(in_srgb,var(--release-accent)_55%,white)_0%,transparent_32%),linear-gradient(135deg,var(--release-primary),var(--release-secondary)_58%,var(--release-accent))] shadow-[0_18px_45px_rgba(0,0,0,0.38)]">
              {artworkUrl ? (
                <img
                  src={artworkUrl}
                  alt={`${release.title} album art`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-[linear-gradient(135deg,rgba(255,255,255,0.2),transparent_35%,rgba(0,0,0,0.25))]" />
              )}
              <button
                type="button"
                onClick={onToggleAudio}
                disabled={!audioUrl}
                className={`absolute inset-0 flex bg-slate-950/10 transition hover:bg-slate-950/20 disabled:cursor-not-allowed ${
                  artworkUrl ? "items-end justify-end p-3" : "items-center justify-center"
                }`}
                aria-label={audioPlaying ? "Pause track" : "Play track"}
                title={audioError || (audioUrl ? (audioPlaying ? "Pause track" : "Play track") : "Preparing audio preview")}
              >
                <span className={`flex items-center justify-center rounded-full border border-white/25 bg-slate-950/45 text-white shadow-[0_14px_34px_rgba(0,0,0,0.35)] backdrop-blur transition group-hover:scale-105 ${
                  artworkUrl ? "h-11 w-11" : "h-14 w-14"
                }`}>
                  {audioPlaying ? <PauseIcon /> : <PlayIcon />}
                </span>
              </button>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-200/80">Release Project</p>
              <h1 className="release-title mt-2 max-w-3xl truncate font-semibold text-white">{release.title}</h1>
              {(showSongAnalysis || showVisuals) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {showSongAnalysis && (
                    <button
                      type="button"
                      onClick={onOpenSongAnalysis}
                      className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-slate-950/35 px-3 py-2 text-sm font-semibold text-white shadow-[0_10px_26px_rgba(0,0,0,0.22)] transition hover:border-[var(--release-accent)]/60 hover:bg-slate-950/55 hover:text-[var(--release-accent)]"
                    >
                      Song Analysis
                    </button>
                  )}
                  {showVisuals && (
                    <button
                      type="button"
                      onClick={onOpenVisuals}
                      className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-slate-950/35 px-3 py-2 text-sm font-semibold text-white shadow-[0_10px_26px_rgba(0,0,0,0.22)] transition hover:border-[var(--release-accent)]/60 hover:bg-slate-950/55 hover:text-[var(--release-accent)]"
                    >
                      Visuals
                    </button>
                  )}
                </div>
              )}
              {audioError && <p className="mt-2 max-w-md text-xs text-red-200">{audioError}</p>}
            </div>
          </div>

          <div className="relative self-start sm:self-center">
            <button
              type="button"
              onClick={onToggleDatePicker}
              className={`release-calendar group relative rounded-[1.4rem] border border-white/20 bg-[#0B1222] text-center shadow-[0_10px_24px_rgba(0,0,0,0.24)] transition duration-200 hover:border-[var(--release-accent)]/70 hover:bg-[#0E1729] ${hasReleaseDate ? "" : "release-date-pulse"}`}
              aria-label="Choose release date"
            >
              {!hasReleaseDate && <span className="pointer-events-none absolute inset-[-10px] rounded-[1.35rem] border border-[var(--release-accent)]/35 opacity-80 release-date-ring" />}
              <span className="absolute left-7 top-[-6px] h-5 w-2 rounded-full border border-white/25 bg-slate-300" />
              <span className="absolute right-7 top-[-6px] h-5 w-2 rounded-full border border-white/25 bg-slate-300" />
              <span className="relative flex h-full flex-col items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2">
                <span className="absolute inset-x-0 top-0 h-1.5 bg-[var(--release-accent)]" />
                {calendarDate ? (
                  <>
                    <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[var(--release-accent)]">{calendarDate.weekday}</span>
                    <span className="mt-1 text-xl font-black tracking-tight text-white">{calendarDate.monthDay}</span>
                    <span className="mt-0.5 text-sm font-semibold tracking-[0.18em] text-slate-300">{calendarDate.year}</span>
                  </>
                ) : (
                  <>
                    <span className="text-3xl font-black text-[var(--release-accent)]">?</span>
                    <span className="mt-1 text-sm font-bold text-white">Set release date</span>
                  </>
                )}
              </span>
              {saving && <span className="mt-1 text-xs text-slate-300">Saving...</span>}
            </button>

            {datePickerOpen && (
              <div className="absolute right-0 top-[calc(100%+0.75rem)] z-40 w-64 rounded-xl border border-white/15 bg-slate-950 p-4 shadow-[0_22px_60px_rgba(0,0,0,0.45)]">
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Release date</span>
                  <input
                    type="date"
                    value={release.release_date ?? ""}
                    disabled={saving}
                    onChange={(event) => onSelectDate(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none transition [color-scheme:dark] focus:border-[var(--release-accent)]"
                  />
                </label>
              </div>
            )}

            {(errorMessage || successMessage) && (
              <p className={`absolute right-0 top-[calc(100%+0.75rem)] w-64 text-right text-xs ${errorMessage ? "text-red-300" : "text-emerald-300"} ${datePickerOpen ? "translate-y-24" : ""}`}>
                {errorMessage || successMessage}
              </p>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        .release-banner {
          padding-top: calc(2rem - (2rem * var(--banner-progress)));
          padding-bottom: calc(2rem - (1.6875rem * var(--banner-progress)));
        }

        .release-art {
          width: calc(8rem - (3rem * var(--banner-progress)));
          height: calc(8rem - (3rem * var(--banner-progress)));
          transition: width 160ms linear, height 160ms linear;
        }

        .release-title {
          font-size: clamp(1.65rem, calc(3rem - (1rem * var(--banner-progress))), 3rem);
          line-height: 1.05;
          transition: font-size 160ms linear;
        }

        .release-calendar {
          width: calc(10rem - (2rem * var(--banner-progress)));
          height: calc(9rem - (2rem * var(--banner-progress)));
          padding: calc(1rem - (0.5rem * var(--banner-progress)));
          transition: width 160ms linear, height 160ms linear, padding 160ms linear, transform 300ms ease, box-shadow 300ms ease;
        }

        @media (min-width: 640px) {
          .release-banner {
            padding-top: calc(2.5rem - (2.5rem * var(--banner-progress)));
            padding-bottom: calc(2.5rem - (2.1875rem * var(--banner-progress)));
          }

          .release-art {
            width: calc(11rem - (4rem * var(--banner-progress)));
            height: calc(11rem - (4rem * var(--banner-progress)));
          }
        }

        .release-date-pulse {
          box-shadow: 0 10px 24px rgba(0, 0, 0, 0.24), 0 0 0 2px color-mix(in srgb, var(--release-accent) 24%, transparent);
        }

        .release-date-ring {
          animation: release-ring 1.8s ease-out infinite;
        }

        @keyframes release-ring {
          0% {
            transform: scale(0.94);
            opacity: 0.8;
          }
          100% {
            transform: scale(1.16);
            opacity: 0;
          }
        }
      `}</style>
    </header>
  )
}

type ReleaseVisualAsset = {
  id: string
  title: string
  description: string
  type: "image" | "video"
  previewUrl: string | null
  storagePath: string | null
  downloadUrl: string | null
  aspectClass: string
  emptyText: string
}

function ReleaseVisualsModal({
  release,
  tasks,
  artworkUrl,
  releaseBannerUrl,
  onClose,
}: {
  release: ReleaseProject
  tasks: ReleaseTask[]
  artworkUrl: string | null
  releaseBannerUrl: string | null
  onClose: () => void
}) {
  const [expandedAsset, setExpandedAsset] = useState<ReleaseVisualAsset | null>(null)
  const albumArtTask = tasks.find((task) => task.task_code === ALBUM_ART_TASK_CODE)
  const bannerTask = tasks.find((task) => task.task_code === BANNERS_TASK_CODE)
  const canvasTask = tasks.find((task) => isSpotifyCanvasTask(task))
  const userInputCanvasState = parseSpotifyCanvasState(canvasTask?.user_input ?? null)
  const aiOutputCanvasState = parseSpotifyCanvasState(canvasTask?.ai_output ?? null)
  const canvasState = userInputCanvasState.generatedCanvasItems.length > 0 ? userInputCanvasState : aiOutputCanvasState
  const selectedCanvas = canvasState.generatedCanvasItems.find((item) => item.taskId === canvasState.selectedGeneratedCanvasTaskId) ?? canvasState.generatedCanvasItems[0] ?? null
  const [signedCanvasPreview, setSignedCanvasPreview] = useState<{ storagePath: string; url: string } | null>(null)

  useEffect(() => {
    let active = true

    if (!selectedCanvas?.storagePath) {
      return () => {
        active = false
      }
    }

    const storagePath = selectedCanvas.storagePath
    supabase.storage
      .from(RELEASE_CANVAS_BUCKET)
      .createSignedUrl(storagePath, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return

        if (error) {
          console.error("Could not load Spotify Canvas preview:", error.message)
          return
        }

        setSignedCanvasPreview({
          storagePath,
          url: data.signedUrl,
        })
      })

    return () => {
      active = false
    }
  }, [selectedCanvas?.previewUrl, selectedCanvas?.storagePath])
  const canvasPreviewUrl = selectedCanvas?.storagePath && signedCanvasPreview?.storagePath === selectedCanvas.storagePath
    ? signedCanvasPreview.url
    : selectedCanvas?.previewUrl ?? null

  const assets: ReleaseVisualAsset[] = [
    {
      id: "album-art",
      title: "Album Art",
      description: "Selected cover artwork for this release.",
      type: "image",
      previewUrl: artworkUrl,
      storagePath: albumArtTask?.ai_output?.trim() || null,
      downloadUrl: albumArtTask?.ai_output?.trim()
        ? buildArtworkDownloadUrl(release.id, albumArtTask.ai_output.trim(), `${release.slug || release.title}-album-art.webp`)
        : null,
      aspectClass: "aspect-square",
      emptyText: "No album art selected yet.",
    },
    {
      id: "release-banner",
      title: "Release Banner",
      description: "Selected wide banner for release promotion.",
      type: "image",
      previewUrl: releaseBannerUrl,
      storagePath: bannerTask?.ai_output?.trim() || null,
      downloadUrl: bannerTask?.ai_output?.trim()
        ? buildArtworkDownloadUrl(release.id, bannerTask.ai_output.trim(), `${release.slug || release.title}-banner.webp`)
        : null,
      aspectClass: "aspect-video",
      emptyText: "No release banner selected yet.",
    },
    {
      id: "spotify-canvas",
      title: "Spotify Canvas",
      description: "Selected vertical Canvas video for Spotify.",
      type: "video",
      previewUrl: canvasPreviewUrl,
      storagePath: selectedCanvas?.storagePath ?? null,
      downloadUrl: selectedCanvas?.storagePath
        ? buildCanvasDownloadUrl(release.id, selectedCanvas.storagePath, `${release.slug || release.title}-canvas.mp4`)
        : null,
      aspectClass: "aspect-[9/16]",
      emptyText: selectedCanvas?.storagePath ? "Loading Spotify Canvas preview..." : "No Spotify Canvas selected yet.",
    },
  ]

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(90vh,840px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Visuals</p>
                <h2 className="mt-1 truncate text-2xl font-semibold text-white">{release.title}</h2>
                <p className="mt-2 text-sm text-slate-300">Chosen artwork, banner, and Spotify Canvas in one place.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="grid gap-5 lg:grid-cols-3">
              {assets.map((asset) => (
                <ReleaseVisualAssetCard
                  key={asset.id}
                  asset={asset}
                  onExpand={() => asset.previewUrl && setExpandedAsset(asset)}
                />
              ))}
            </div>
          </div>
        </section>
      </div>

      {expandedAsset && (
        <ReleaseVisualExpandedViewer
          asset={expandedAsset}
          onClose={() => setExpandedAsset(null)}
        />
      )}
    </div>
  )
}

function ReleaseVisualAssetCard({ asset, onExpand }: { asset: ReleaseVisualAsset; onExpand: () => void }) {
  return (
    <article className="rounded-2xl border border-white/12 bg-slate-950/70 p-4 shadow-[0_18px_50px_rgba(0,0,0,0.22)]">
      <div className={`group relative overflow-hidden rounded-xl border border-white/10 bg-black ${asset.aspectClass}`}>
        {asset.previewUrl ? (
          asset.type === "video" ? (
            <video src={asset.previewUrl} autoPlay muted loop playsInline className="h-full w-full object-cover" />
          ) : (
            <img src={asset.previewUrl} alt={asset.title} className="h-full w-full object-cover" />
          )
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6 text-center text-sm text-slate-500">
            {asset.emptyText}
          </div>
        )}

        {asset.previewUrl && (
          <div className="absolute inset-0 flex items-center justify-center gap-3 bg-slate-950/0 opacity-100 transition group-hover:bg-slate-950/45 sm:opacity-0 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={onExpand}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur transition hover:bg-slate-900"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              Full size
            </button>
            {asset.downloadUrl && (
              <a
                href={asset.downloadUrl}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur transition hover:bg-slate-900"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
              </a>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        <h3 className="text-lg font-semibold text-white">{asset.title}</h3>
        <p className="mt-1 text-sm leading-6 text-slate-300">{asset.description}</p>
      </div>
    </article>
  )
}

function ReleaseVisualExpandedViewer({ asset, onClose }: { asset: ReleaseVisualAsset; onClose: () => void }) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/88 p-4 backdrop-blur-md" onMouseDown={onClose}>
      <div className="max-h-[94vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-white/12 bg-[#090D18] p-4 shadow-[0_30px_90px_rgba(0,0,0,0.6)]" onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--release-accent)]">Full Size Preview</p>
            <h3 className="mt-1 text-xl font-semibold text-white">{asset.title}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {asset.downloadUrl && (
              <a
                href={asset.downloadUrl}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
              </a>
            )}
            <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
              Close
            </button>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl bg-black p-3">
          {asset.type === "video" ? (
            <video src={asset.previewUrl ?? ""} controls autoPlay muted loop playsInline className="max-h-[78vh] max-w-full rounded-xl object-contain" />
          ) : (
            <img src={asset.previewUrl ?? ""} alt={asset.title} className="max-h-[78vh] max-w-full rounded-xl object-contain" />
          )}
        </div>
      </div>
    </div>
  )
}

function SongAnalysisSnapshotModal({
  releaseTitle,
  analysis,
  audienceProfile,
  audienceProfileAvailable,
  loading,
  errorMessage,
  onClose,
  onReload,
  onRetryPlaylistMatching,
  playlistMatchingRetrying,
}: {
  releaseTitle: string
  analysis: TrackAnalysis | null
  audienceProfile: AudienceProfile
  audienceProfileAvailable: boolean
  loading: boolean
  errorMessage: string
  onClose: () => void
  onReload: () => void
  onRetryPlaylistMatching: () => void
  playlistMatchingRetrying: boolean
}) {
  const playlists = getPlaylistMatches(analysis?.playlist_matches).slice(0, 5)
  const instrumentGroups = getInstrumentPresenceGroups(analysis?.instrument_presence)
  const coreStats = [
    { label: "BPM", value: analysis?.bpm ? String(analysis.bpm) : "—" },
    { label: "Key", value: analysis?.musical_key || "—" },
    { label: "Energy", value: analysis?.energy_level || "—" },
    { label: "Era", value: analysis?.musical_era_tag || "—" },
  ]

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-5xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(90vh,820px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Song Intelligence Snapshot</p>
                <h2 className="mt-1 truncate text-2xl font-semibold text-white">{releaseTitle}</h2>
                <p className="mt-2 text-sm text-slate-300">Compact song analysis and audience profile summary.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {loading && <StatusPanel>Loading song analysis...</StatusPanel>}
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}

            {!loading && !analysis && (
              <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5">
                <h3 className="text-lg font-semibold text-white">No stored analysis yet</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">Retrieve track data first, then this snapshot will summarize the song and audience intelligence here.</p>
                <button
                  type="button"
                  onClick={onReload}
                  className="mt-4 rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-3 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
                >
                  Check again
                </button>
              </div>
            )}

            {analysis && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {coreStats.map((stat) => (
                    <SnapshotStat key={stat.label} label={stat.label} value={stat.value} />
                  ))}
                </div>

                <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                  <SnapshotSection title="Sound & Mood">
                    <SnapshotChipList label="Genres" items={[...(analysis.genre_tags ?? []), ...(analysis.subgenre_tags ?? [])]} />
                    <SnapshotChipList label="Moods" items={[...(analysis.mood_tags ?? []), ...(analysis.mood_advanced_tags ?? [])]} />
                    <SnapshotTextLine label="Caption" value={analysis.transformer_caption} />
                  </SnapshotSection>

                  <SnapshotSection title="Voice & Character">
                    <SnapshotTextLine label="Voice presence" value={analysis.voice_presence_profile} />
                    <SnapshotTextLine label="Voice gender" value={analysis.predominant_voice_gender} />
                    <SnapshotChipList label="Character" items={analysis.character_tags ?? []} />
                    <SnapshotChipList label="Movement" items={analysis.movement_tags ?? []} />
                  </SnapshotSection>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                  <SnapshotSection title="Instruments">
                    <div className="space-y-3">
                      {instrumentGroups.length > 0 ? instrumentGroups.map((group) => (
                        <InstrumentPresenceGroupView key={group.category} group={group} />
                      )) : (
                        <p className="text-sm text-slate-400">No active instruments detected.</p>
                      )}
                    </div>
                    <SnapshotChipList label="Instrument tags" items={analysis.instrument_tags ?? []} />
                  </SnapshotSection>

                  <SnapshotSection title="Playlist Matches">
                    {analysis.playlist_matching_status === "processing" || analysis.playlist_matching_status === "not_requested" ? (
                      <p className="text-sm text-slate-300">Finding playlist matches…</p>
                    ) : analysis.playlist_matching_status === "no_matches" ? (
                      <p className="text-sm text-slate-400">No playlist matches found for this track.</p>
                    ) : analysis.playlist_matching_status === "unavailable" ? (
                      <p className="text-sm text-slate-400">Playlist matching is unavailable for this track.</p>
                    ) : analysis.playlist_matching_status === "retryable_failure" ? (
                      <PlaylistMatchingRetryState
                        retrying={playlistMatchingRetrying}
                        onRetry={onRetryPlaylistMatching}
                      />
                    ) : playlists.length > 0 ? (
                      <div className="space-y-2">
                        {playlists.map((playlist, index) => (
                          <div key={`${playlist.name}-${index}`} className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                            <p className="text-sm font-semibold text-white">{playlist.name || "Untitled playlist"}</p>
                            {playlist.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-300">{playlist.description}</p>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-400">No playlist matches found for this track.</p>
                    )}
                  </SnapshotSection>
                </div>

                <SnapshotSection title="Audience Profile">
                  {audienceProfileAvailable ? (
                    <div className="space-y-4">
                      <SnapshotTextLine label="Summary" value={audienceProfile.audience_summary} />
                      <SnapshotTextLine label="Age range" value={audienceProfile.age_range} />
                      <SnapshotChipList label="Personality" items={audienceProfile.listener_personality} />
                      <SnapshotChipList label="Interests" items={audienceProfile.listener_interests} />
                      <SnapshotChipList label="Emotions" items={audienceProfile.listener_emotions} />
                      <SnapshotChipList label="Listening situations" items={audienceProfile.listening_situations} />
                      <SnapshotChipList label="Similar artists" items={audienceProfile.similar_artists} />
                      <SnapshotChipList label="Playlist keywords" items={audienceProfile.playlist_keywords} />
                    </div>
                  ) : (
                    <p className="text-sm leading-6 text-slate-400">Audience profile has not been generated yet.</p>
                  )}
                </SnapshotSection>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function SnapshotStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-2 text-lg font-semibold text-white">{value}</p>
    </div>
  )
}

function SnapshotSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.22)]">
      <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--release-accent)]">{title}</h3>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

function PlaylistMatchingRetryState({
  retrying,
  onRetry,
}: {
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <div className="rounded-xl border border-amber-300/20 bg-amber-400/8 p-4">
      <p className="text-sm text-amber-50/90">Playlist matching is temporarily unavailable.</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-3 rounded-lg border border-amber-200/35 bg-amber-300/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/15 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {retrying ? "Trying again…" : "Retry Playlist Matching"}
      </button>
    </div>
  )
}

function SnapshotTextLine({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <p className="text-sm leading-6 text-slate-300">
      <span className="font-semibold text-white">{label}:</span> {value?.trim() || "—"}
    </p>
  )
}

function SnapshotChipList({ label, items }: { label: string; items: string[] }) {
  const visibleItems = Array.from(
    new Map(
      items
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => [item.toLowerCase(), item])
    ).values()
  ).slice(0, 14)

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      {visibleItems.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {visibleItems.map((item, index) => (
            <span key={`${label}-${item}-${index}`} className="rounded-full border border-[var(--release-accent)]/25 bg-[color:var(--release-accent)]/10 px-3 py-1 text-xs font-medium text-slate-100">
              {item}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">—</p>
      )}
    </div>
  )
}

function SongAnalysisModal({
  releaseTitle,
  analysis,
  loading,
  saving,
  reviewTask,
  errorMessage,
  successMessage,
  onClose,
  onReload,
  onRetryPlaylistMatching,
  playlistMatchingRetrying,
  onSave,
  onRetryLyrics,
  lyricsRetrying,
  onReviewCompleted,
}: {
  releaseTitle: string
  analysis: TrackAnalysis | null
  loading: boolean
  saving: boolean
  lyricsRetrying: boolean
  reviewTask: ReleaseTask | null
  errorMessage: string
  successMessage: string
  onClose: () => void
  onReload: () => void
  onRetryPlaylistMatching: () => void
  playlistMatchingRetrying: boolean
  onSave: (updates: TrackAnalysisEditableValues) => void
  onRetryLyrics: () => void
  onReviewCompleted: () => void
}) {
  const [form, setForm] = useState(() => buildTrackAnalysisForm(analysis))
  const [allInstrumentsOpen, setAllInstrumentsOpen] = useState(false)
  const [copiedKey, setCopiedKey] = useState("")

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setForm(buildTrackAnalysisForm(analysis))
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [analysis])

  const playlists = getPlaylistMatches(analysis?.playlist_matches)
  const allInstrumentGroups = getInstrumentPresenceGroups(analysis?.instrument_presence)
  const visibleInstrumentGroups = limitInstrumentPresenceGroups(allInstrumentGroups, 12)
  const allInstrumentCount = countInstrumentPresence(allInstrumentGroups)
  const visibleInstrumentCount = countInstrumentPresence(visibleInstrumentGroups)

  const copyText = async (key: string, value: string) => {
    if (!value) return

    await navigator.clipboard.writeText(value)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((current) => current === key ? "" : current), 1400)
  }

  const handleSave = () => {
    onSave({
      bpm: parseNullableNumber(form.bpm),
      musical_key: parseNullableString(form.musical_key),
      energy_level: parseNullableString(form.energy_level),
      genre_tags: parseTagInput(form.genre_tags),
      subgenre_tags: parseTagInput(form.subgenre_tags),
      mood_tags: parseTagInput(form.mood_tags),
      mood_advanced_tags: parseTagInput(form.mood_advanced_tags),
      voice_presence_profile: parseNullableString(form.voice_presence_profile),
      predominant_voice_gender: parseNullableString(form.predominant_voice_gender),
      character_tags: parseTagInput(form.character_tags),
      movement_tags: parseTagInput(form.movement_tags),
      musical_era_tag: parseNullableString(form.musical_era_tag),
      transformer_caption: parseNullableString(form.transformer_caption),
      lyrics_formatted: parseNullableString(form.lyrics_formatted),
    })
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Song Analysis</p>
                <h2 className="mt-1 truncate text-2xl font-semibold text-white">{releaseTitle}</h2>
                {!analysis && !loading && (
                  <p className="mt-2 text-sm text-slate-300">Analysis has not been retrieved yet.</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {loading && <StatusPanel>Loading song analysis...</StatusPanel>}
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            {!loading && !analysis && (
              <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5">
                <h3 className="text-lg font-semibold text-white">No stored analysis yet</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  Retrieve track data first, then this workspace will show the normalized song metadata and playlist matches.
                </p>
                <button
                  type="button"
                  onClick={onReload}
                  className="mt-4 rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-3 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
                >
                  Check again
                </button>
              </div>
            )}

            {analysis && (
              <div className="space-y-5">
                <ModalSection title="Overview">
                  <div className="grid gap-3 md:grid-cols-3">
                    <EditableField label="BPM" value={form.bpm} onChange={(value) => setForm({ ...form, bpm: value })} />
                    <EditableField label="Key" value={form.musical_key} onChange={(value) => setForm({ ...form, musical_key: value })} />
                    <EditableField label="Energy Level" value={form.energy_level} onChange={(value) => setForm({ ...form, energy_level: value })} />
                  </div>
                  <CopyableTextarea label="Genre Tags" value={form.genre_tags} copied={copiedKey === "genre"} onCopy={() => copyText("genre", form.genre_tags)} onChange={(value) => setForm({ ...form, genre_tags: value })} />
                  <CopyableTextarea label="Subgenre Tags" value={form.subgenre_tags} copied={copiedKey === "subgenre"} onCopy={() => copyText("subgenre", form.subgenre_tags)} onChange={(value) => setForm({ ...form, subgenre_tags: value })} />
                  <CopyableTextarea label="Mood Tags" value={form.mood_tags} copied={copiedKey === "mood"} onCopy={() => copyText("mood", form.mood_tags)} onChange={(value) => setForm({ ...form, mood_tags: value })} />
                  <CopyableTextarea label="Advanced Mood Tags" value={form.mood_advanced_tags} copied={copiedKey === "advanced-mood"} onCopy={() => copyText("advanced-mood", form.mood_advanced_tags)} onChange={(value) => setForm({ ...form, mood_advanced_tags: value })} />
                </ModalSection>

                <div className="grid gap-5 lg:grid-cols-2">
                  <ModalSection title="Voice">
                    <EditableField label="Voice Presence" value={form.voice_presence_profile} onChange={(value) => setForm({ ...form, voice_presence_profile: value })} />
                    <EditableField label="Voice Gender" value={form.predominant_voice_gender} onChange={(value) => setForm({ ...form, predominant_voice_gender: value })} />
                  </ModalSection>

                  <ModalSection title="Character">
                    <CopyableTextarea label="Character Tags" value={form.character_tags} copied={copiedKey === "character"} onCopy={() => copyText("character", form.character_tags)} onChange={(value) => setForm({ ...form, character_tags: value })} />
                    <CopyableTextarea label="Movement Tags" value={form.movement_tags} copied={copiedKey === "movement"} onCopy={() => copyText("movement", form.movement_tags)} onChange={(value) => setForm({ ...form, movement_tags: value })} />
                    <EditableField label="Musical Era" value={form.musical_era_tag} onChange={(value) => setForm({ ...form, musical_era_tag: value })} />
                  </ModalSection>
                </div>

                <ModalSection title="Instruments">
                  <CopyableTextarea label="Instrument Tags" value={joinTags(analysis.instrument_tags)} copied={copiedKey === "instruments"} onCopy={() => copyText("instruments", joinTags(analysis.instrument_tags))} readOnly />
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold text-white">Instrument Presence</h4>
                      {allInstrumentCount > visibleInstrumentCount && (
                        <button type="button" onClick={() => setAllInstrumentsOpen((open) => !open)} className="text-xs font-semibold text-[var(--release-accent)]">
                          {allInstrumentsOpen ? "Show less" : "Show all"}
                        </button>
                      )}
                    </div>
                    <div className="mt-3 space-y-3">
                      {(allInstrumentsOpen ? allInstrumentGroups : visibleInstrumentGroups).map((group) => (
                        <InstrumentPresenceGroupView key={group.category} group={group} />
                      ))}
                      {allInstrumentCount === 0 && (
                        <p className="text-sm text-slate-400">No active instruments detected.</p>
                      )}
                    </div>
                  </div>
                </ModalSection>

                <ModalSection title="Playlist Matches">
                  {analysis.playlist_matching_status === "processing" || analysis.playlist_matching_status === "not_requested" ? (
                    <p className="text-sm text-slate-300">Finding playlist matches…</p>
                  ) : analysis.playlist_matching_status === "no_matches" ? (
                    <p className="text-sm text-slate-400">No playlist matches found for this track.</p>
                  ) : analysis.playlist_matching_status === "unavailable" ? (
                    <p className="text-sm text-slate-400">Playlist matching is unavailable for this track.</p>
                  ) : analysis.playlist_matching_status === "retryable_failure" ? (
                    <PlaylistMatchingRetryState
                      retrying={playlistMatchingRetrying}
                      onRetry={onRetryPlaylistMatching}
                    />
                  ) : playlists.length === 0 ? (
                    <p className="text-sm text-slate-400">No playlist matches found for this track.</p>
                  ) : (
                    <div className="grid gap-3">
                      {playlists.map((playlist, index) => (
                      <div key={`${playlist.url}-${index}`} className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h4 className="font-semibold text-white">{playlist.name || "Untitled playlist"}</h4>
                            {playlist.description && <p className="mt-1 text-sm leading-6 text-slate-300">{playlist.description}</p>}
                            {playlist.url && (
                              <a href={playlist.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-semibold text-[var(--release-accent)] hover:underline">
                                Open Spotify
                              </a>
                            )}
                          </div>
                          {playlist.url && (
                            <button type="button" onClick={() => copyText(`playlist-${index}`, playlist.url ?? "")} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                              {copiedKey === `playlist-${index}` ? "Copied" : "Copy URL"}
                            </button>
                          )}
                        </div>
                      </div>
                      ))}
                    </div>
                  )}
                </ModalSection>

                <ModalSection title="Caption">
                  <CopyableTextarea label="Transformer Caption" value={form.transformer_caption} copied={copiedKey === "caption"} onCopy={() => copyText("caption", form.transformer_caption)} onChange={(value) => setForm({ ...form, transformer_caption: value })} minRows={4} />
                </ModalSection>

                <ModalSection title="Lyrics">
                  {analysis.lyrics_status === "completed" ? (
                    <CopyableTextarea
                      label="Formatted Lyrics"
                      value={form.lyrics_formatted}
                      copied={copiedKey === "lyrics"}
                      onCopy={() => copyText("lyrics", form.lyrics_formatted)}
                      onChange={(value) => setForm({ ...form, lyrics_formatted: value })}
                      minRows={12}
                    />
                  ) : analysis.lyrics_status === "skipped_no_vocals" ? (
                    <p className="text-sm text-slate-300">No vocals detected.</p>
                  ) : analysis.lyrics_status === "extracting" || analysis.lyrics_status === "formatting" ? (
                    <StatusPanel>{analysis.lyrics_status === "formatting" ? "Formatting lyrics..." : "Extracting lyrics..."}</StatusPanel>
                  ) : analysis.lyrics_status === "failed" ? (
                    <div className="rounded-xl border border-amber-300/25 bg-amber-400/10 p-4">
                      <p className="text-sm font-semibold text-amber-100">Lyrics extraction needs another try.</p>
                      <p className="mt-2 text-sm leading-6 text-amber-50/85">{analysis.lyrics_error || "Something went wrong while extracting lyrics."}</p>
                      <button
                        type="button"
                        onClick={onRetryLyrics}
                        disabled={lyricsRetrying}
                        className="mt-4 rounded-lg border border-amber-200/35 bg-amber-300/10 px-3 py-2 text-sm font-semibold text-amber-100 transition hover:bg-amber-300/15 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {lyricsRetrying ? "Retrying..." : "Retry lyrics extraction"}
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                      <p className="text-sm text-slate-300">Lyrics extraction has not started yet.</p>
                      <button
                        type="button"
                        onClick={onRetryLyrics}
                        disabled={lyricsRetrying}
                        className="mt-4 rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-3 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {lyricsRetrying ? "Starting..." : "Extract lyrics"}
                      </button>
                    </div>
                  )}
                </ModalSection>

              </div>
            )}
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Edits save to stored song analysis only.</p>
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button type="button" onClick={handleSave} disabled={saving || loading} className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
                {saving ? "Saving..." : "Save"}
              </button>
              {reviewTask && (
                <button
                  type="button"
                  onClick={onReviewCompleted}
                  disabled={saving || loading || reviewTask.status === "completed"}
                  className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {reviewTask.status === "completed" ? "Reviewed" : "Review completed"}
                </button>
              )}
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function SpotifyCanvasModal({
  task,
  release,
  tasks,
  artworkUrl,
  bannerUrl,
  artistPhotoUrl,
  saving,
  errorMessage,
  successMessage,
  onClose,
  onSave,
  onPersist,
  onComplete,
}: {
  task: ReleaseTask
  release: ReleaseProject
  tasks: ReleaseTask[]
  artworkUrl: string | null
  bannerUrl: string | null
  artistPhotoUrl: string | null
  saving: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onSave: (state: SpotifyCanvasState) => Promise<ReleaseTask | null>
  onPersist: (state: SpotifyCanvasState) => Promise<ReleaseTask | null>
  onComplete: (state: SpotifyCanvasState) => void
}) {
  const initialState = parseSpotifyCanvasState(task.user_input)
  const initialGenerationActive = isSpotifyCanvasGenerationActive(initialState.currentGeneration)
  const [activeScreen, setActiveScreen] = useState<SpotifyCanvasState["activeScreen"]>(initialState.activeScreen)
  const [sourceType, setSourceType] = useState<SpotifyCanvasSourceType>(initialState.sourceType)
  const [selectedAsset, setSelectedAsset] = useState<SpotifyCanvasSelectedAsset>(initialState.selectedAsset)
  const [generatedMotionIdeas, setGeneratedMotionIdeas] = useState<SpotifyCanvasMotionIdea[]>(initialState.generatedMotionIdeas)
  const [selectedMotionIdeaId, setSelectedMotionIdeaId] = useState<string | null>(initialState.selectedMotionIdeaId)
  const [motionDirection, setMotionDirection] = useState(initialState.motionDirection)
  const [canvasCropPlan, setCanvasCropPlan] = useState<SpotifyCanvasCropPlan | null>(initialState.canvasCropPlan)
  const [sourcePickerOpen, setSourcePickerOpen] = useState(!initialState.canvasCropPlan || initialState.sourceType === "text_prompt")
  const [selectedGeneratedCanvasTaskId, setSelectedGeneratedCanvasTaskId] = useState<string | null>(initialState.selectedGeneratedCanvasTaskId)
  const [generatedCanvasItems, setGeneratedCanvasItems] = useState<SpotifyCanvasGeneratedItem[]>(initialState.generatedCanvasItems)
  const [generatedCanvasPreviewUrls, setGeneratedCanvasPreviewUrls] = useState<Record<string, string>>({})
  const [currentGeneration, setCurrentGeneration] = useState<SpotifyCanvasCurrentGeneration | null>(initialState.currentGeneration)
  const [promptGenerating, setPromptGenerating] = useState(false)
  const [promptGenerationError, setPromptGenerationError] = useState("")
  const [generationMessage, setGenerationMessage] = useState("")
  const [klingPayloadPreviewing, setKlingPayloadPreviewing] = useState(false)
  const [klingPayloadPreviewError, setKlingPayloadPreviewError] = useState("")
  const [klingPayloadPreview, setKlingPayloadPreview] = useState<unknown>(null)
  const [klingSubmissionDebug, setKlingSubmissionDebug] = useState<unknown>(null)
  const [canvasAttemptsUsed, setCanvasAttemptsUsed] = useState(Math.min(initialState.generatedCanvasItems.length, 5))
  const [canvasGenerating, setCanvasGenerating] = useState(initialGenerationActive)
  const [canvasGenerationError, setCanvasGenerationError] = useState("")
  const [canvasTaskId, setCanvasTaskId] = useState<string | null>(initialGenerationActive ? initialState.currentGeneration?.taskId ?? null : null)
  const [canvasProgress, setCanvasProgress] = useState<number | null>(null)
  const [generatedCanvasUrl, setGeneratedCanvasUrl] = useState<string | null>(() => initialState.generatedCanvasItems.at(-1)?.previewUrl ?? null)
  const [statusClock, setStatusClock] = useState(() => Date.now())
  const canvasStatusPollInFlight = useRef(false)
  const abandonedCanvasTaskIds = useRef(new Set<string>())
  // Keep the debug preview implementation available, but do not expose it in the product UI.
  const showKlingPayloadPreview = false
  const showKlingDiagnostics = false
  const sourceCards = useMemo(() => buildSpotifyCanvasSourceCards({
    tasks,
    artworkUrl,
    bannerUrl,
    artistPhotoUrl,
  }), [artistPhotoUrl, artworkUrl, bannerUrl, tasks])
  const sourceAssets = useMemo(() => buildSpotifyCanvasSourceAssets({
    sourceType,
    tasks,
    artworkUrl,
    bannerUrl,
    artistPhotoUrl,
  }), [artistPhotoUrl, artworkUrl, bannerUrl, sourceType, tasks])
  const effectiveSelectedAsset = useMemo(() => {
    if (sourceType === "text_prompt") return emptySpotifyCanvasAsset()

    const selectedAssetStillAvailable = sourceAssets.some((asset) => (
      asset.type === selectedAsset.type &&
      asset.id === selectedAsset.id &&
      asset.storagePath === selectedAsset.storagePath
    ))

    return selectedAssetStillAvailable
      ? selectedAsset
      : sourceAssets[0]
        ? toSpotifyCanvasSelectedAsset(sourceAssets[0])
        : emptySpotifyCanvasAsset()
  }, [selectedAsset, sourceAssets, sourceType])
  const selectedSourceCard = useMemo(() => (
    sourceCards.find((card) => card.sourceType === sourceType) ?? null
  ), [sourceCards, sourceType])
  const canvasGenerationReady = (sourceType === "text_prompt" || Boolean(effectiveSelectedAsset.url || effectiveSelectedAsset.storagePath)) &&
    Boolean(motionDirection.trim()) &&
    !canvasGenerating &&
    canvasAttemptsUsed < 5
  const currentState: SpotifyCanvasState = {
    activeScreen,
    manualConfirmed: true,
    sourceType,
    selectedAsset: effectiveSelectedAsset,
    generatedMotionIdeas,
    selectedMotionIdeaId,
    motionDirection,
    canvasCropPlan,
    selectedGeneratedCanvasTaskId,
    generatedCanvasItems,
    currentGeneration,
  }
  const buildCanvasState = useCallback((overrides: Partial<SpotifyCanvasState> = {}): SpotifyCanvasState => ({
    activeScreen,
    manualConfirmed: true,
    sourceType,
    selectedAsset: effectiveSelectedAsset,
    generatedMotionIdeas,
    selectedMotionIdeaId,
    motionDirection,
    canvasCropPlan,
    selectedGeneratedCanvasTaskId,
    generatedCanvasItems,
    currentGeneration,
    ...overrides,
  }), [
    activeScreen,
    canvasCropPlan,
    currentGeneration,
    effectiveSelectedAsset,
    generatedCanvasItems,
    generatedMotionIdeas,
    motionDirection,
    selectedGeneratedCanvasTaskId,
    selectedMotionIdeaId,
    sourceType,
  ])

  const handleSelectSource = (nextSourceType: SpotifyCanvasSourceType) => {
    setSourceType(nextSourceType)
    setSelectedAsset(emptySpotifyCanvasAsset())
    setGeneratedMotionIdeas([])
    setSelectedMotionIdeaId(null)
    setCanvasCropPlan(null)
    setSourcePickerOpen(true)
    setPromptGenerationError("")
    setGenerationMessage("")
  }

  const appendCanvasChip = (chip: string) => {
    setMotionDirection((currentDirection) => {
      if (!currentDirection.trim()) return chip
      if (currentDirection.split(",").map((part) => part.trim()).includes(chip)) return currentDirection
      return `${currentDirection.trim()}, ${chip}`
    })
  }

  const handleGeneratePrompt = async () => {
    if (sourceType === "text_prompt") return

    setPromptGenerating(true)
    setPromptGenerationError("")
    setGenerationMessage("")

    const response = await fetch("/api/release/canvas/generate-prompt", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        sourceType,
        selectedAsset: effectiveSelectedAsset,
      }),
    })
    const result = await response.json().catch(() => null)

    setPromptGenerating(false)

    if (!response.ok || !result?.success || !Array.isArray(result.motionIdeas)) {
      setPromptGenerationError(result?.error ?? "Could not suggest motion ideas.")
      return
    }

    const nextMotionIdeas = result.motionIdeas as SpotifyCanvasMotionIdea[]
    const nextCropPlan = parseSpotifyCanvasCropPlan(result.canvasCropPlan)
    setGeneratedMotionIdeas(nextMotionIdeas)
    setCanvasCropPlan(nextCropPlan)
    setSelectedMotionIdeaId(null)
    if (nextCropPlan) setSourcePickerOpen(false)
    setGenerationMessage(nextCropPlan ? "Canvas ideas and crop plan generated." : "Canvas ideas suggested.")
    await onPersist(buildCanvasState({
      generatedMotionIdeas: nextMotionIdeas,
      selectedMotionIdeaId: null,
      canvasCropPlan: nextCropPlan,
    }))
  }

  const handleSelectMotionIdea = (motionIdea: SpotifyCanvasMotionIdea) => {
    setSelectedMotionIdeaId(motionIdea.id)
    setMotionDirection(motionIdea.motionIdea)
  }

  useEffect(() => {
    let active = true
    const refreshSignedUrls = async () => {
      const nextUrls: Record<string, string> = {}

      await Promise.all(generatedCanvasItems.map(async (item) => {
        if (item.storagePath) {
          const { data, error } = await supabase.storage
            .from(RELEASE_CANVAS_BUCKET)
            .createSignedUrl(item.storagePath, 60 * 60)

          if (error) {
            console.error("Could not refresh Canvas video signed URL:", error.message)
            return
          }

          nextUrls[item.taskId] = data.signedUrl
          return
        }

        if (item.previewUrl) {
          nextUrls[item.taskId] = item.previewUrl
        }
      }))

      if (!active) return

      setGeneratedCanvasPreviewUrls(nextUrls)
      const selectedTaskId = selectedGeneratedCanvasTaskId ?? generatedCanvasItems[0]?.taskId ?? null
      setGeneratedCanvasUrl(selectedTaskId ? nextUrls[selectedTaskId] ?? null : null)
    }

    refreshSignedUrls()

    return () => {
      active = false
    }
  }, [generatedCanvasItems, selectedGeneratedCanvasTaskId])

  const pollCanvasStatusRequest = useCallback(async (taskId: string) => {
    console.log("[Canvas generation status] Checking Kling task.", { taskId, sourceType })
    const response = await fetch(`/api/release/canvas/status?id=${encodeURIComponent(taskId)}&releaseId=${encodeURIComponent(release.id)}&sourceType=${encodeURIComponent(sourceType)}`)
    const result = await response.json().catch(() => null)
    const checkedAt = new Date().toISOString()

    if (abandonedCanvasTaskIds.current.has(taskId)) return

    console.log("[Canvas generation status]", {
      taskId,
      httpStatus: response.status,
      status: result?.status ?? null,
      progress: result?.progress ?? null,
      videoReady: Boolean(result?.signedUrl || result?.videoUrl),
      storageError: result?.storageError ?? null,
    })

    if (!response.ok || !result?.success) {
      if (result?.rawResponse) {
        const previousGeneration = currentGeneration?.taskId === taskId ? currentGeneration : null
        const failedRefreshGeneration: SpotifyCanvasCurrentGeneration = {
          taskId,
          status: typeof result.status === "string" ? result.status : previousGeneration?.status ?? "unknown",
          startedAt: previousGeneration?.startedAt ?? checkedAt,
          lastCheckedAt: checkedAt,
          lastStatusChangeAt: previousGeneration?.lastStatusChangeAt ?? checkedAt,
          rawStatus: result.rawResponse,
          sourceType: previousGeneration?.sourceType ?? sourceType,
          selectedAsset: previousGeneration?.selectedAsset ?? effectiveSelectedAsset,
          motionDirection: previousGeneration?.motionDirection ?? motionDirection,
          sourcePreparedPath: previousGeneration?.sourcePreparedPath ?? (typeof result.sourcePreparedPath === "string" ? result.sourcePreparedPath : null),
          originalImageDimensions: previousGeneration?.originalImageDimensions ?? parseSpotifyCanvasImageDimensions(result.originalImageDimensions),
          preparedSourceDimensions: previousGeneration?.preparedSourceDimensions ?? parseSpotifyCanvasImageDimensions(result.preparedSourceDimensions),
        }

        setCurrentGeneration(failedRefreshGeneration)
        await onPersist(buildCanvasState({ currentGeneration: failedRefreshGeneration }))
      }

      setCanvasGenerationError(result?.error ?? "Could not load Canvas generation status.")
      return
    }

    setCanvasGenerationError("")
    const nextStatus = typeof result.status === "string" ? result.status : null
    const previousGeneration = currentGeneration?.taskId === taskId ? currentGeneration : null
    const startedAt = previousGeneration?.startedAt ?? checkedAt
    const statusChanged = previousGeneration?.status !== nextStatus
    const nextGenerationBase: SpotifyCanvasCurrentGeneration = {
      taskId,
      status: nextStatus,
      startedAt,
      lastCheckedAt: checkedAt,
      lastStatusChangeAt: statusChanged ? checkedAt : previousGeneration?.lastStatusChangeAt ?? checkedAt,
      rawStatus: result.rawResponse ?? null,
      sourceType: previousGeneration?.sourceType ?? sourceType,
      selectedAsset: previousGeneration?.selectedAsset ?? effectiveSelectedAsset,
      motionDirection: previousGeneration?.motionDirection ?? motionDirection,
      sourcePreparedPath: previousGeneration?.sourcePreparedPath ?? (typeof result.sourcePreparedPath === "string" ? result.sourcePreparedPath : null),
      originalImageDimensions: previousGeneration?.originalImageDimensions ?? parseSpotifyCanvasImageDimensions(result.originalImageDimensions),
      preparedSourceDimensions: previousGeneration?.preparedSourceDimensions ?? parseSpotifyCanvasImageDimensions(result.preparedSourceDimensions),
    }

    setCanvasProgress(typeof result.progress === "number" ? result.progress : null)

    if (isKlingFailureStatus(result.status)) {
      const failedGeneration = {
        ...nextGenerationBase,
        status: nextStatus ?? "failed",
      }

      setCurrentGeneration(failedGeneration)
      setCanvasGenerating(false)
      setCanvasGenerationError("Canvas generation failed in Kling.")
      await onPersist(buildCanvasState({ currentGeneration: failedGeneration }))
      return
    }

    const previewUrl = typeof result.signedUrl === "string" && result.signedUrl
      ? result.signedUrl
      : typeof result.videoUrl === "string" && result.videoUrl
        ? result.videoUrl
        : null

    if (typeof result.storageError === "string" && result.storageError) {
      console.error("[Kling canvas] Generated video could not be copied to temporary storage.", {
        taskId,
        storageError: result.storageError,
      })
      setCanvasGenerationError("Canvas generated, but ReleaseBud could not save a permanent copy. Please try generating it again.")
    }

    if (isKlingCompletedStatus(nextStatus) && !previewUrl) {
      const completedWithoutUrl = {
        ...nextGenerationBase,
        status: nextStatus ?? "completed",
      }

      setCurrentGeneration(completedWithoutUrl)
      setCanvasGenerating(false)
      setCanvasGenerationError("Kling completed, but video URL was not found. Check raw response.")
      await onPersist(buildCanvasState({ currentGeneration: completedWithoutUrl }))
      return
    }

    if (previewUrl) {
      const generatedItem: SpotifyCanvasGeneratedItem = {
        taskId,
        storagePath: typeof result.storagePath === "string" ? result.storagePath : null,
        sourcePreparedPath: nextGenerationBase.sourcePreparedPath,
        previewUrl: typeof result.storagePath === "string" ? null : previewUrl,
        sourceType: nextGenerationBase.sourceType,
        selectedAsset: nextGenerationBase.selectedAsset,
        motionDirection: nextGenerationBase.motionDirection,
        createdAt: new Date().toISOString(),
      }
      const completedGeneration = {
        ...nextGenerationBase,
        status: nextStatus ?? "completed",
      }
      const nextItems = generatedCanvasItems.some((item) => item.taskId === taskId)
        ? generatedCanvasItems.map((item) => item.taskId === taskId ? generatedItem : item)
        : [...generatedCanvasItems, generatedItem]
      const nextSelectedCanvasTaskId = selectedGeneratedCanvasTaskId ?? taskId

      setGeneratedCanvasItems(nextItems)
      setSelectedGeneratedCanvasTaskId(nextSelectedCanvasTaskId)
      setGeneratedCanvasPreviewUrls((currentUrls) => ({
        ...currentUrls,
        [taskId]: previewUrl,
      }))
      setCurrentGeneration(completedGeneration)
      setGeneratedCanvasUrl(previewUrl)
      setCanvasGenerating(false)
      setGenerationMessage("Canvas video generated.")
      await onPersist(buildCanvasState({
        generatedCanvasItems: nextItems,
        selectedGeneratedCanvasTaskId: nextSelectedCanvasTaskId,
        currentGeneration: completedGeneration,
      }))
      return
    }

    setCurrentGeneration(nextGenerationBase)
    await onPersist(buildCanvasState({ currentGeneration: nextGenerationBase }))
  }, [
    buildCanvasState,
    currentGeneration,
    effectiveSelectedAsset,
    generatedCanvasItems,
    motionDirection,
    onPersist,
    release.id,
    selectedGeneratedCanvasTaskId,
    sourceType,
  ])

  const pollCanvasStatus = useCallback(async (taskId: string) => {
    if (canvasStatusPollInFlight.current) return

    canvasStatusPollInFlight.current = true
    try {
      await pollCanvasStatusRequest(taskId)
    } catch (error) {
      console.error("[Canvas generation status] Polling request failed.", {
        taskId,
        error,
      })
      setCanvasGenerationError("Canvas generation is still pending, but ReleaseBud could not refresh its status. Retrying automatically…")
    } finally {
      canvasStatusPollInFlight.current = false
    }
  }, [pollCanvasStatusRequest])

  const handleGenerateCanvas = async () => {
    if (!canvasGenerationReady) return

    setCanvasGenerating(true)
    setCanvasGenerationError("")
    setGenerationMessage("")
    setCanvasTaskId(null)
    setCanvasProgress(null)
    setGeneratedCanvasUrl(null)
    setKlingSubmissionDebug(null)

    const response = await fetch("/api/release/canvas/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        sourceType,
        selectedAsset: effectiveSelectedAsset,
        motionDirection,
        canvasCropPlan,
      }),
    })
    const result = await response.json().catch(() => null)

    if (!response.ok || !result?.success || !result.taskId) {
      setCanvasGenerating(false)
      setCanvasGenerationError(result?.error ?? "Could not submit Canvas generation.")
      setKlingSubmissionDebug(result?.klingRequestDebug ?? result ?? null)
      return
    }

    setKlingSubmissionDebug(result.klingRequestDebug ?? null)
    setCanvasAttemptsUsed((attempts) => attempts + 1)
    setCanvasTaskId(result.taskId)
    const startedAt = new Date().toISOString()
    const acceptedGeneration: SpotifyCanvasCurrentGeneration = {
      taskId: result.taskId,
      status: "submitted",
      startedAt,
      lastCheckedAt: startedAt,
      lastStatusChangeAt: startedAt,
      rawStatus: result.rawResponse ?? null,
      sourceType,
      selectedAsset: effectiveSelectedAsset,
      motionDirection,
      sourcePreparedPath: typeof result.sourcePreparedPath === "string" ? result.sourcePreparedPath : null,
      originalImageDimensions: parseSpotifyCanvasImageDimensions(result.originalImageDimensions),
      preparedSourceDimensions: parseSpotifyCanvasImageDimensions(result.preparedSourceDimensions),
    }

    setCurrentGeneration(acceptedGeneration)
    setGenerationMessage("Canvas generation submitted.")
    await onPersist(buildCanvasState({ currentGeneration: acceptedGeneration }))
    await pollCanvasStatus(result.taskId)
  }

  useEffect(() => {
    if (!canvasTaskId || !canvasGenerating || generatedCanvasUrl) return

    const interval = window.setInterval(() => {
      pollCanvasStatus(canvasTaskId)
    }, 5000)

    return () => {
      window.clearInterval(interval)
    }
  }, [canvasGenerating, canvasTaskId, generatedCanvasUrl, pollCanvasStatus])

  useEffect(() => {
    if (!currentGeneration) return

    const interval = window.setInterval(() => {
      setStatusClock(Date.now())
    }, 30000)

    return () => {
      window.clearInterval(interval)
    }
  }, [currentGeneration])

  const handleManualRefreshStatus = async () => {
    const taskId = canvasTaskId ?? currentGeneration?.taskId
    if (!taskId) return

    await pollCanvasStatus(taskId)
  }

  const handleStopWaitingForCanvas = async () => {
    const taskId = canvasTaskId ?? currentGeneration?.taskId
    if (!taskId) return

    abandonedCanvasTaskIds.current.add(taskId)
    const stoppedAt = new Date().toISOString()
    const abandonedGeneration: SpotifyCanvasCurrentGeneration = {
      ...(currentGeneration ?? {
        taskId,
        startedAt: stoppedAt,
        lastCheckedAt: stoppedAt,
        lastStatusChangeAt: stoppedAt,
        rawStatus: null,
        sourceType,
        selectedAsset: effectiveSelectedAsset,
        motionDirection,
        sourcePreparedPath: null,
        originalImageDimensions: null,
        preparedSourceDimensions: null,
      }),
      status: "abandoned",
      lastCheckedAt: stoppedAt,
      lastStatusChangeAt: stoppedAt,
    }

    setCanvasGenerating(false)
    setCanvasTaskId(null)
    setCanvasProgress(null)
    setCurrentGeneration(abandonedGeneration)
    setCanvasGenerationError("")
    setGenerationMessage("Stopped waiting for the previous Canvas. You can start a new generation.")
    await onPersist(buildCanvasState({ currentGeneration: abandonedGeneration }))
  }

  const handlePreviewKlingPayload = async () => {
    if (sourceType === "text_prompt") return

    setKlingPayloadPreviewing(true)
    setKlingPayloadPreviewError("")
    setKlingPayloadPreview(null)

    const response = await fetch("/api/release/canvas/preview-kling-payload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        releaseId: release.id,
        imageUrl: effectiveSelectedAsset.url,
        sourceType,
        motionDirection,
      }),
    })
    const result = await response.json().catch(() => null)

    setKlingPayloadPreviewing(false)

    if (!response.ok || !result?.success) {
      setKlingPayloadPreviewError(result?.error ?? "Could not preview Kling payload.")
      return
    }

    console.log("[Kling canvas preview]", result.payload)
    setKlingPayloadPreview(result.payload)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(94vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Spotify Canvas</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveScreen("guide")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  activeScreen === "guide"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Canvas Guide
              </button>
              <button
                type="button"
                onClick={() => setActiveScreen("ai")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  activeScreen === "ai"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Generate
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            {activeScreen === "guide" ? (
              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <h3 className="text-lg font-semibold text-white">Canvas Guide</h3>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  Spotify Canvas is a short vertical looping visual for your track. Recommended format: 3–8 seconds, vertical 9:16, MP4, no audio, designed to loop smoothly.
                </p>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  You create or export the Canvas outside ReleaseBud, then upload it in Spotify for Artists for the matching track. Keep it simple, readable at phone size, and avoid key visual details near the edges where Spotify may crop or overlay controls.
                </p>
                <div className="mt-6 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-white/12 bg-white/[0.04] p-4">
                    <h4 className="text-sm font-semibold text-white">Ways to create one</h4>
                    <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
                      <li>Animate your album art in Canva, CapCut, After Effects, or Premiere Rush.</li>
                      <li>Film a simple vertical phone video: performance detail, studio moment, lyric texture, or moving light.</li>
                      <li>Create a looping visual in Runway, Pika, Kaiber, or a similar video tool, then trim it to 3-8 seconds.</li>
                    </ul>
                  </div>
                  <div className="rounded-xl border border-white/12 bg-white/[0.04] p-4">
                    <h4 className="text-sm font-semibold text-white">Upload in Spotify for Artists</h4>
                    <ol className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
                      <li>Open Spotify for Artists and choose the release track.</li>
                      <li>Go to the Canvas section for that song.</li>
                      <li>Upload a vertical MP4 with no audio, preview the loop, then save it.</li>
                    </ol>
                  </div>
                </div>
              </section>
            ) : (
              <section className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-[0.95fr_1.35fr]">
                  <div className="space-y-4 rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-lg font-semibold text-white">Generation Source</h3>
                        {!sourcePickerOpen && (
                          <button
                            type="button"
                            onClick={() => setSourcePickerOpen(true)}
                            className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06]"
                          >
                            Select different generation source
                          </button>
                        )}
                      </div>
                      {sourcePickerOpen ? (
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          {sourceCards.map((card) => {
                            const selected = sourceType === card.sourceType

                            return (
                              <button
                                key={card.sourceType}
                                type="button"
                                onClick={() => {
                                  handleSelectSource(card.sourceType)
                                  setSelectedAsset(toSpotifyCanvasSelectedAsset(card))
                                }}
                                className={`overflow-hidden rounded-xl border bg-white/[0.04] text-left transition ${
                                  selected
                                    ? "border-[var(--release-accent)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--release-accent)_28%,transparent)]"
                                    : "border-white/12 hover:border-white/25"
                                }`}
                              >
                                <div className="aspect-[4/3] bg-white/[0.04]">
                                  {card.url ? (
                                    <img
                                      src={card.url}
                                      alt={card.label}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_35%_25%,color-mix(in_srgb,var(--release-accent)_24%,transparent),transparent_45%),linear-gradient(135deg,rgba(255,255,255,0.09),rgba(255,255,255,0.02))] text-sm font-semibold text-slate-300">
                                      {card.sourceType === "text_prompt" ? "Prompt" : "No image"}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2 p-3">
                                  <span className={`text-sm font-semibold ${selected ? "text-[var(--release-accent)]" : "text-white"}`}>{card.label}</span>
                                  {selected && <span className="rounded-full border border-[var(--release-accent)]/40 px-2 py-0.5 text-[11px] font-semibold text-[var(--release-accent)]">Selected</span>}
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="mt-3 rounded-xl border border-white/12 bg-white/[0.03] p-3">
                          <div className="flex items-center gap-3">
                            {selectedSourceCard?.url ? (
                              <img
                                src={selectedSourceCard.url}
                                alt={selectedSourceCard.label}
                                className="h-14 w-14 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/[0.06] text-xs font-semibold text-slate-400">
                                Source
                              </div>
                            )}
                            <div>
                              <p className="text-sm font-semibold text-white">{selectedSourceCard?.label ?? "Selected source"}</p>
                              <p className="mt-1 text-xs text-slate-400">Using this source for the 9:16 crop below.</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {sourceType !== "text_prompt" && (
                      <div className="rounded-xl border border-white/12 bg-white/[0.03] p-4">
                        <button
                          type="button"
                          onClick={handleGeneratePrompt}
                          disabled={promptGenerating || (!effectiveSelectedAsset.url && !effectiveSelectedAsset.storagePath)}
                          className="w-full rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {promptGenerating ? "Suggesting Ideas..." : "Generate Canvas Ideas"}
                        </button>
                        {promptGenerationError && <p className="mt-3 text-sm text-red-300">{promptGenerationError}</p>}
                        {generationMessage && <p className="mt-3 text-sm font-semibold text-[var(--release-accent)]">{generationMessage}</p>}
                      </div>
                    )}

                    {sourceType !== "text_prompt" && effectiveSelectedAsset.url && (
                      <div className="rounded-xl border border-white/12 bg-white/[0.03] p-4">
                        <h4 className="text-sm font-semibold text-white">Canvas first frame</h4>
                        <CanvasCropEditor
                          imageUrl={effectiveSelectedAsset.url}
                          cropPlan={canvasCropPlan}
                          onChange={setCanvasCropPlan}
                        />
                        <p className="mt-3 text-sm leading-6 text-slate-300">Reposition or zoom the image to remove cropped words and choose exactly what Kling will animate.</p>
                        <p className="mt-1 text-xs leading-5 text-slate-400">Text left inside the frame may be animated or distorted.</p>
                      </div>
                    )}

                  </div>

                  <div className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                    {sourceType === "text_prompt" && (
                      <div className="mb-5 border-b border-white/10 pb-5">
                        <h4 className="text-sm font-semibold text-white">Prompt Builder</h4>
                        <div className="mt-3 space-y-4">
                          {SPOTIFY_CANVAS_PROMPT_GROUPS.map((group) => (
                            <div key={group.label}>
                              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{group.label}</p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {group.chips.map((chip) => {
                                  const selected = motionDirection.split(",").map((part) => part.trim()).includes(chip)

                                  return (
                                    <button
                                      key={chip}
                                      type="button"
                                      onClick={() => appendCanvasChip(chip)}
                                      className={`rounded-full border px-3 py-2 text-sm font-semibold transition ${
                                        selected
                                          ? "border-[var(--release-accent)] bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                                          : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white"
                                      }`}
                                    >
                                      {chip}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <h3 className="text-lg font-semibold text-white">Motion Direction</h3>
                    {generatedMotionIdeas.length > 0 && (
                      <div className="mt-4">
                        <p className="mb-3 text-sm font-semibold text-slate-300">Canvas Motion Ideas</p>
                        <div className="mt-4 grid gap-3 md:grid-cols-3">
                        {generatedMotionIdeas.map((motionIdea) => (
                          <button
                            key={motionIdea.id}
                            type="button"
                            onClick={() => handleSelectMotionIdea(motionIdea)}
                            className={`min-h-40 rounded-xl border p-3 text-left transition ${
                              selectedMotionIdeaId === motionIdea.id
                                ? "border-[var(--release-accent)] bg-[color:var(--release-accent)]/12 shadow-[0_0_0_2px_color-mix(in_srgb,var(--release-accent)_24%,transparent)]"
                                : "border-white/12 bg-white/[0.04] hover:border-white/25"
                            }`}
                          >
                            <p className="text-sm font-semibold text-white">{motionIdea.title}</p>
                            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--release-accent)]">
                              Loop Style: {motionIdea.loopStyle}
                            </p>
                            <p className="mt-2 line-clamp-5 text-sm leading-6 text-slate-300">{motionIdea.motionIdea}</p>
                          </button>
                        ))}
                        </div>
                      </div>
                    )}
                    <textarea
                      value={motionDirection}
                      onChange={(event) => setMotionDirection(event.target.value)}
                      placeholder="Describe how the image or scene should move, what the camera should do, what mood it should create, and what should stay unchanged."
                      className="mt-3 min-h-[360px] w-full resize-none rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--release-accent)]"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-white/12 bg-slate-950/70 p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-white">Canvas Generations Used</h3>
                      <p className="mt-1 text-sm text-slate-400">{canvasAttemptsUsed} / 5</p>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08] sm:max-w-xs">
                      <div className="h-full w-0 rounded-full bg-[var(--release-accent)]" />
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateCanvas}
                      disabled={!canvasGenerationReady}
                      className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {canvasGenerating ? "Generating Canvas..." : "Generate Canvas"}
                    </button>
                    {showKlingPayloadPreview && sourceType !== "text_prompt" && (
                      <button
                        type="button"
                        onClick={handlePreviewKlingPayload}
                        disabled={klingPayloadPreviewing || !effectiveSelectedAsset.url || !motionDirection.trim()}
                        className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {klingPayloadPreviewing ? "Building Preview..." : "Preview Kling Payload"}
                      </button>
                    )}
                  </div>
                  {generationMessage && <p className="mt-3 text-sm font-semibold text-[var(--release-accent)]">{generationMessage}</p>}
                  {canvasGenerationError && <p className="mt-3 text-sm text-red-300">{canvasGenerationError}</p>}
                  {currentGeneration && canvasGenerating && isLongRunningGeneration(currentGeneration.startedAt, statusClock) && (
                    <div className="mt-4 rounded-xl border border-amber-300/25 bg-amber-400/10 p-4">
                      <p className="text-sm font-semibold text-amber-100">This Canvas is taking longer than expected.</p>
                      <p className="mt-2 text-sm leading-6 text-amber-100/75">
                        You can keep waiting, check Kling again now, or stop waiting to unlock a new generation. Stopping does not cancel or refund the job already submitted to Kling.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={handleManualRefreshStatus}
                          className="rounded-lg border border-amber-200/30 px-3 py-2 text-sm font-semibold text-amber-100 transition hover:bg-amber-200/10"
                        >
                          Check again
                        </button>
                        <button
                          type="button"
                          onClick={handleStopWaitingForCanvas}
                          className="rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]"
                        >
                          Stop waiting
                        </button>
                      </div>
                    </div>
                  )}
                  {showKlingDiagnostics && klingSubmissionDebug ? (
                    <details className="mt-4 rounded-xl border border-red-300/20 bg-red-950/20 p-4" open>
                      <summary className="cursor-pointer text-sm font-semibold text-red-100">Kling submission debug</summary>
                      <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-black/35 p-3 text-xs leading-5 text-red-100/85">
                        {JSON.stringify(klingSubmissionDebug, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                  {showKlingDiagnostics && currentGeneration && (
                    <div className="mt-4 rounded-xl border border-white/12 bg-white/[0.03] p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <h4 className="text-sm font-semibold text-white">Kling generation status</h4>
                        <button
                          type="button"
                          onClick={handleManualRefreshStatus}
                          className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06]"
                        >
                          Refresh Status
                        </button>
                      </div>
                      <div className="mt-3 grid gap-2 text-xs text-slate-300 md:grid-cols-2">
                        <span className="rounded-lg border border-white/10 px-3 py-2">Task ID: {currentGeneration.taskId}</span>
                        <span className="rounded-lg border border-white/10 px-3 py-2">Status: {currentGeneration.status ?? "Unknown"}</span>
                        <span className="rounded-lg border border-white/10 px-3 py-2">Elapsed: {formatElapsedTime(currentGeneration.startedAt, statusClock)}</span>
                        <span className="rounded-lg border border-white/10 px-3 py-2">Since status change: {formatElapsedTime(currentGeneration.lastStatusChangeAt, statusClock)}</span>
                        <span className="rounded-lg border border-white/10 px-3 py-2">Last checked: {formatStatusTimestamp(currentGeneration.lastCheckedAt)}</span>
                        {canvasProgress !== null && <span className="rounded-lg border border-white/10 px-3 py-2">Progress: {canvasProgress}%</span>}
                        {currentGeneration.sourcePreparedPath && (
                          <span className="rounded-lg border border-white/10 px-3 py-2 md:col-span-2">Prepared source path: {currentGeneration.sourcePreparedPath}</span>
                        )}
                        {currentGeneration.originalImageDimensions && (
                          <span className="rounded-lg border border-white/10 px-3 py-2">
                            Original image: {currentGeneration.originalImageDimensions.width}x{currentGeneration.originalImageDimensions.height}
                          </span>
                        )}
                        {currentGeneration.preparedSourceDimensions && (
                          <span className="rounded-lg border border-white/10 px-3 py-2">
                            Prepared source: {currentGeneration.preparedSourceDimensions.width}x{currentGeneration.preparedSourceDimensions.height}
                          </span>
                        )}
                        {canvasCropPlan && (
                          <>
                            <span className="rounded-lg border border-white/10 px-3 py-2">Crop focus X: {canvasCropPlan.focusX.toFixed(2)}</span>
                            <span className="rounded-lg border border-white/10 px-3 py-2">Crop focus Y: {canvasCropPlan.focusY.toFixed(2)}</span>
                            <span className="rounded-lg border border-white/10 px-3 py-2 md:col-span-2">Crop reason: {canvasCropPlan.reason}</span>
                          </>
                        )}
                      </div>
                      {getKlingRawStatusSummary(currentGeneration.rawStatus) && (
                        <p className="mt-3 text-xs leading-5 text-slate-400">
                          Raw status: {getKlingRawStatusSummary(currentGeneration.rawStatus)}
                        </p>
                      )}
                      {currentGeneration.rawStatus ? (
                        <details className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <summary className="cursor-pointer text-xs font-semibold text-slate-300">Raw Kling response</summary>
                          <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap text-xs leading-5 text-slate-400">
                            {JSON.stringify(currentGeneration.rawStatus, null, 2)}
                          </pre>
                        </details>
                      ) : null}
                      {isLongRunningGeneration(currentGeneration.startedAt, statusClock) && isSpotifyCanvasGenerationActive(currentGeneration) && (
                        <p className="mt-3 text-sm font-semibold text-amber-200">
                          Still processing. You can keep waiting or click Refresh Status.
                        </p>
                      )}
                    </div>
                  )}
                  {klingPayloadPreviewError && <p className="mt-3 text-sm text-red-300">{klingPayloadPreviewError}</p>}
                  {showKlingPayloadPreview && klingPayloadPreview ? (
                    <details className="mt-4 rounded-xl border border-white/12 bg-slate-950/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-slate-200">Kling payload preview</summary>
                      <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-black/35 p-3 text-xs leading-5 text-slate-300">
                        {JSON.stringify(klingPayloadPreview, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </div>

                <div className="rounded-2xl border border-white/12 bg-slate-950/70 p-5">
                  <h3 className="text-lg font-semibold text-white">Generated Canvases</h3>
                  {canvasGenerating || generatedCanvasItems.length > 0 ? (
                    <div className="mt-4 flex flex-wrap justify-center gap-4">
                      {canvasGenerating && (
                        <div className="w-full max-w-[220px] rounded-2xl border border-[var(--release-accent)]/30 bg-white/[0.03] p-2 shadow-[0_0_35px_color-mix(in_srgb,var(--release-accent)_12%,transparent)]">
                          <div className="canvas-generation-placeholder relative flex aspect-[9/16] w-full items-center justify-center overflow-hidden rounded-xl">
                            <div className="absolute left-[12%] top-[18%] h-28 w-28 animate-pulse rounded-full bg-[var(--release-accent)]/20 blur-3xl" />
                            <div className="absolute bottom-[18%] right-[8%] h-32 w-32 animate-pulse rounded-full bg-[var(--release-secondary)]/25 blur-3xl [animation-delay:700ms]" />
                            <div className="relative flex flex-col items-center px-5 text-center">
                              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--release-accent)] shadow-[0_0_18px_var(--release-accent)]" />
                              <p className="mt-4 text-sm font-semibold text-white">Generation in progress</p>
                              <p className="mt-2 text-xs leading-5 text-slate-300">Your Canvas will appear here when it is ready.</p>
                            </div>
                          </div>
                          <div className="px-2 py-3 text-center text-xs font-semibold text-slate-400">Creating Canvas…</div>
                        </div>
                      )}
                      {[...generatedCanvasItems].map((item, originalIndex) => ({ item, originalIndex })).reverse().map(({ item, originalIndex }) => {
                        const previewUrl = generatedCanvasPreviewUrls[item.taskId] ?? item.previewUrl
                        const selected = selectedGeneratedCanvasTaskId === item.taskId || (!selectedGeneratedCanvasTaskId && originalIndex === 0)

                        return (
                          <div
                            key={item.taskId}
                            className={`group w-full max-w-[220px] rounded-2xl border bg-white/[0.03] p-2 text-left transition ${
                              selected
                                ? "border-[var(--release-accent)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--release-accent)_28%,transparent)]"
                                : "border-white/12 hover:border-white/25"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGeneratedCanvasTaskId(item.taskId)
                                if (previewUrl) setGeneratedCanvasUrl(previewUrl)
                              }}
                              className="block w-full"
                            >
                              {previewUrl ? (
                                <video
                                  src={previewUrl}
                                  autoPlay
                                  muted
                                  loop
                                  playsInline
                                  className="aspect-[9/16] w-full rounded-xl bg-black object-cover"
                                />
                              ) : (
                                <div className="flex aspect-[9/16] w-full items-center justify-center rounded-xl bg-black text-sm text-slate-400">
                                  Loading preview
                                </div>
                              )}
                            </button>
                            <div className="flex items-center justify-between gap-2 px-2 py-3">
                              <span className="text-sm font-semibold text-white">Canvas {originalIndex + 1}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedGeneratedCanvasTaskId(item.taskId)
                                  if (previewUrl) setGeneratedCanvasUrl(previewUrl)
                                }}
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                                selected
                                  ? "border-[var(--release-accent)]/50 text-[var(--release-accent)]"
                                  : "border-white/12 text-slate-400 hover:border-white/30 hover:text-white"
                              }`}
                              >
                                {selected ? "Selected" : "Select"}
                              </button>
                            </div>
                            {item.storagePath ? (
                              <a
                                href={buildCanvasDownloadUrl(release.id, item.storagePath, `${release.slug || release.title}-canvas-${originalIndex + 1}.mp4`)}
                                className="mx-2 mb-2 inline-flex w-[calc(100%-1rem)] justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                              >
                                Download
                              </a>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center">
                      <p className="text-sm text-slate-400">No Canvas videos generated yet.</p>
                      <p className="mt-2 text-xs text-slate-500">Generated Canvas previews will appear here for selection.</p>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Mark this complete once your Canvas plan is clear or uploaded in Spotify for Artists.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSave(currentState)}
                disabled={saving}
                className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(currentState)}
                disabled={saving}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Completed
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function CanvasCropEditor({
  imageUrl,
  cropPlan,
  onChange,
}: {
  imageUrl: string
  cropPlan: SpotifyCanvasCropPlan | null
  onChange: (cropPlan: SpotifyCanvasCropPlan) => void
}) {
  const [dimensions, setDimensions] = useState<SpotifyCanvasImageDimensions | null>(null)
  const dragRef = useRef<{ x: number; y: number; crop: SpotifyCanvasCropPlan } | null>(null)
  const normalizedCrop = clampCanvasCrop(cropPlan)
  const effectiveCrop: SpotifyCanvasCropPlan = {
    ...normalizedCrop,
    reason: cropPlan?.reason ?? "Centered crop. Adjust it to choose the exact first frame.",
    preserve: cropPlan?.preserve ?? [],
  }

  const updateCrop = (next: Partial<SpotifyCanvasCropPlan>) => {
    const clamped = clampCanvasCrop({ ...effectiveCrop, ...next })
    onChange({ ...effectiveCrop, ...clamped })
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !dimensions) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const region = calculateCanvasCropRegion({ width: dimensions.width, height: dimensions.height, crop: dragRef.current.crop })
    const scale = bounds.width / region.width
    const availableX = dimensions.width - region.width
    const availableY = dimensions.height - region.height
    const deltaX = event.clientX - dragRef.current.x
    const deltaY = event.clientY - dragRef.current.y
    updateCrop({
      focusX: availableX > 0 ? dragRef.current.crop.focusX - deltaX / (scale * availableX) : 0.5,
      focusY: availableY > 0 ? dragRef.current.crop.focusY - deltaY / (scale * availableY) : 0.5,
    })
  }

  const region = dimensions
    ? calculateCanvasCropRegion({ width: dimensions.width, height: dimensions.height, crop: effectiveCrop })
    : null
  const imageStyle = region && dimensions
    ? {
        width: `${(dimensions.width / region.width) * 100}%`,
        height: `${(dimensions.height / region.height) * 100}%`,
        left: `${(-region.left / region.width) * 100}%`,
        top: `${(-region.top / region.height) * 100}%`,
      }
    : undefined

  return (
    <div className="mt-3">
      <div
        className="relative aspect-[9/16] w-full touch-none overflow-hidden rounded-xl border border-[var(--release-accent)]/45 bg-black outline-none focus-visible:ring-2 focus-visible:ring-[var(--release-accent)]"
        role="application"
        tabIndex={0}
        aria-label="Canvas crop editor. Drag the image to reposition it."
        onPointerDown={(event) => {
          if (!dimensions) return
          event.currentTarget.setPointerCapture(event.pointerId)
          dragRef.current = { x: event.clientX, y: event.clientY, crop: effectiveCrop }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={() => { dragRef.current = null }}
        onPointerCancel={() => { dragRef.current = null }}
      >
        <img
          src={imageUrl}
          alt="Editable Canvas first frame"
          onLoad={(event) => {
            setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
            if (!cropPlan) onChange({ ...effectiveCrop })
          }}
          className="absolute max-w-none select-none"
          draggable={false}
          style={imageStyle}
        />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex min-w-52 flex-1 items-center gap-3 text-xs font-semibold text-slate-300">
          Zoom
          <input
            type="range"
            min={CANVAS_MIN_ZOOM}
            max={CANVAS_MAX_ZOOM}
            step="0.05"
            value={effectiveCrop.zoom}
            onChange={(event) => updateCrop({ zoom: Number(event.target.value) })}
            className="accent-[var(--release-accent)]"
          />
          <span className="w-9 text-right text-slate-400">{effectiveCrop.zoom.toFixed(2)}×</span>
        </label>
        <button
          type="button"
          onClick={() => onChange({ focusX: 0.5, focusY: 0.5, zoom: 1, reason: "Centered crop.", preserve: [] })}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06]"
        >
          Reset crop
        </button>
      </div>
    </div>
  )
}

function AlbumArtModal({
  task,
  release,
  saving,
  generating,
  errorMessage,
  successMessage,
  onClose,
  onLoadSignedUrl,
  onUpload,
  onGenerate,
  onComplete,
}: {
  task: ReleaseTask
  release: ReleaseProject
  saving: boolean
  generating: boolean
  errorMessage: string
  successMessage: string
  onClose: (tempStoragePaths: string[]) => void
  onLoadSignedUrl: (storagePath: string) => Promise<string | null>
  onUpload: (file: File, promptText: string) => Promise<AlbumArtworkOption | null>
  onGenerate: (promptText: string, selectedChips: string[]) => Promise<AlbumArtworkGenerationResult>
  onComplete: (promptText: string, selectedStoragePath: string, tempStoragePaths: string[]) => void
}) {
  const [mode, setMode] = useState<"upload" | "generate">("generate")
  const [promptText, setPromptText] = useState(task.user_input ?? "")
  const [selectedChips, setSelectedChips] = useState<string[]>(() => (
    ALBUM_ART_CHIPS.filter((chip) => (task.user_input ?? "").includes(chip))
  ))
  const [selectedArtwork, setSelectedArtwork] = useState<AlbumArtworkOption | null>(null)
  const [generatedOptions, setGeneratedOptions] = useState<AlbumArtworkOption[]>([])
  const [currentArtworkUrl, setCurrentArtworkUrl] = useState<string | null>(null)
  const [attemptsRemaining, setAttemptsRemaining] = useState(() => getGenerationAttemptsRemaining(task.generation_attempt_log))

  useEffect(() => {
    let active = true

    if (!task.ai_output) return

    onLoadSignedUrl(task.ai_output).then((signedUrl) => {
      if (!active) return

      setCurrentArtworkUrl(signedUrl)
      if (signedUrl) {
        setSelectedArtwork({
          storagePath: task.ai_output ?? "",
          signedUrl,
        })
      }
    })

    return () => {
      active = false
    }
  }, [onLoadSignedUrl, task.ai_output])

  const tempStoragePaths = generatedOptions.map((option) => option.storagePath)

  const toggleChip = (chip: string) => {
    const nextSelected = selectedChips.includes(chip)
      ? selectedChips.filter((selectedChip) => selectedChip !== chip)
      : [...selectedChips, chip]

    setSelectedChips(nextSelected)
    setPromptText((current) => selectedChips.includes(chip)
      ? removeChipFromPrompt(current, chip)
      : appendChipToPrompt(current, chip)
    )
  }

  const handleGenerate = async () => {
    const result = await onGenerate(promptText, selectedChips)
    const options = result.options

    if (result.attemptsRemaining !== null) {
      setAttemptsRemaining(result.attemptsRemaining)
    }

    if (options.length > 0) {
      setGeneratedOptions((current) => [...current, ...options].slice(-10))
      setSelectedArtwork(options[0])
    }
  }

  const handleUpload = async (file: File | null) => {
    if (!file) return

    const uploadedArtwork = await onUpload(file, promptText)

    if (uploadedArtwork) {
      setCurrentArtworkUrl(uploadedArtwork.signedUrl)
      setSelectedArtwork(uploadedArtwork)
    }
  }

  const handleClose = () => {
    onClose(tempStoragePaths)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(94vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Album Art</h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            {currentArtworkUrl && (
              <section className="mb-5 rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <h3 className="text-lg font-semibold text-white">Selected Artwork</h3>
                <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end">
                  <img
                    src={currentArtworkUrl}
                    alt={`${release.title} album art`}
                    className="aspect-square w-48 rounded-xl border border-white/12 object-cover shadow-[0_18px_45px_rgba(0,0,0,0.35)]"
                  />
                  <div className="max-w-lg">
                    <p className="text-sm leading-6 text-slate-300">
                      This is the current selected artwork. You can upload a replacement or generate new options below.
                    </p>
                    <a
                      href={buildArtworkDownloadUrl(
                        release.id,
                        selectedArtwork?.storagePath ?? task.ai_output,
                        `${release.slug || release.title}-album-art.${getExtensionFromPath(selectedArtwork?.storagePath ?? task.ai_output ?? "")}`
                      )}
                      className="mt-4 inline-flex rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
                    >
                      Download artwork
                    </a>
                  </div>
                </div>
              </section>
            )}

            <div className="mb-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMode("upload")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  mode === "upload"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Upload your own image
              </button>
              <button
                type="button"
                onClick={() => setMode("generate")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  mode === "generate"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Generate new artwork
              </button>
            </div>

            {mode === "upload" && (
              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <h3 className="text-lg font-semibold text-white">Upload your own image</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">Upload a square PNG, JPEG, or WebP image. It will become the selected final artwork for this release.</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving}
                  onChange={(event) => handleUpload(event.target.files?.[0] ?? null)}
                  className="mt-4 block w-full rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-slate-200 file:mr-4 file:rounded-lg file:border-0 file:bg-[var(--release-accent)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-950"
                />
              </section>
            )}

            {mode === "generate" && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                  <h3 className="text-lg font-semibold text-white">Do you have an idea of what should be on the album art of your release?</h3>
                  <div className="mt-4 grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
                    <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.025] p-3 lg:h-80">
                      {ALBUM_ART_CHIPS.map((chip) => {
                        const selected = selectedChips.includes(chip)

                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => toggleChip(chip)}
                            className={`w-full rounded-xl border px-3 py-2 text-left text-sm leading-5 transition ${
                              selected
                                ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/14 text-white shadow-[0_0_22px_color-mix(in_srgb,var(--release-accent)_18%,transparent)]"
                                : "border-white/12 bg-white/[0.04] text-slate-200 hover:border-[var(--release-accent)]/50 hover:bg-[color:var(--release-accent)]/10 hover:text-white"
                            }`}
                          >
                            {chip}
                          </button>
                        )
                      })}
                    </div>
                    <textarea
                      value={promptText}
                      onChange={(event) => setPromptText(event.target.value)}
                      className="h-80 resize-none overflow-y-auto rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                      placeholder="Share your idea or skip if you want it to be built based on what we already know about the release"
                    />
                  </div>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {attemptsRemaining}/5 generations left today
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={generating || attemptsRemaining <= 0}
                      className="rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {generating ? "Generating..." : "Generate 2 options"}
                    </button>
                  </div>
                </section>

                {generatedOptions.length > 0 && (
                  <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                    <h3 className="text-lg font-semibold text-white">Generated Options</h3>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {generatedOptions.map((option, index) => (
                        <div key={option.storagePath} className={`group relative overflow-hidden rounded-xl border bg-white/[0.03] ${
                          selectedArtwork?.storagePath === option.storagePath ? "border-[var(--release-accent)]" : "border-white/12"
                        }`}>
                          <button type="button" onClick={() => setSelectedArtwork(option)} className="block w-full">
                            <img src={option.signedUrl} alt={`Generated album art option ${index + 1}`} className="aspect-square w-full object-cover" />
                          </button>
                          <a
                            href={buildArtworkDownloadUrl(release.id, option.storagePath, `album-art-option-${index + 1}.${getExtensionFromPath(option.storagePath)}`)}
                            className="absolute right-3 top-3 rounded-lg border border-white/20 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-lg backdrop-blur transition group-hover:opacity-100"
                          >
                            Download
                          </a>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Complete saves the selected artwork and marks this task Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => selectedArtwork && onComplete(promptText, selectedArtwork.storagePath, tempStoragePaths)}
                disabled={saving || generating || !selectedArtwork}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Complete
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function BannersModal({
  task,
  release,
  saving,
  generating,
  errorMessage,
  successMessage,
  onClose,
  onLoadSignedUrl,
  onUpload,
  onGenerate,
  onComplete,
}: {
  task: ReleaseTask
  release: ReleaseProject
  saving: boolean
  generating: boolean
  errorMessage: string
  successMessage: string
  onClose: (tempStoragePaths: string[]) => void
  onLoadSignedUrl: (storagePath: string) => Promise<string | null>
  onUpload: (file: File, promptText: string) => Promise<BannerOption | null>
  onGenerate: (promptText: string, selectedChips: string[]) => Promise<BannerGenerationResult>
  onComplete: (promptText: string, selectedStoragePath: string, tempStoragePaths: string[]) => void
}) {
  const [mode, setMode] = useState<"upload" | "generate">("generate")
  const [promptText, setPromptText] = useState(task.user_input ?? "")
  const [selectedChips, setSelectedChips] = useState<string[]>(() => (
    BANNER_CHIPS.filter((chip) => (task.user_input ?? "").includes(chip))
  ))
  const [selectedBanner, setSelectedBanner] = useState<BannerOption | null>(null)
  const [generatedOptions, setGeneratedOptions] = useState<BannerOption[]>([])
  const [currentBannerUrl, setCurrentBannerUrl] = useState<string | null>(null)
  const [attemptsRemaining, setAttemptsRemaining] = useState(() => getGenerationAttemptsRemaining(task.generation_attempt_log))

  useEffect(() => {
    let active = true

    if (!task.ai_output) return

    onLoadSignedUrl(task.ai_output).then((signedUrl) => {
      if (!active) return

      setCurrentBannerUrl(signedUrl)
      if (signedUrl) {
        setSelectedBanner({
          storagePath: task.ai_output ?? "",
          signedUrl,
        })
      }
    })

    return () => {
      active = false
    }
  }, [onLoadSignedUrl, task.ai_output])

  const tempStoragePaths = generatedOptions.map((option) => option.storagePath)

  const toggleChip = (chip: string) => {
    const alreadySelected = selectedChips.includes(chip)
    let nextSelected = alreadySelected
      ? selectedChips.filter((selectedChip) => selectedChip !== chip)
      : [...selectedChips, chip]

    if (chip === "No text, visual only" && !alreadySelected) {
      nextSelected = nextSelected.filter((selectedChip) => !selectedChip.startsWith("Must include"))
    }

    setSelectedChips(nextSelected)
    setPromptText((current) => alreadySelected
      ? removeChipFromPrompt(current, chip)
      : appendChipToPrompt(current, chip)
    )
  }

  const handleGenerate = async () => {
    const result = await onGenerate(promptText, selectedChips)
    const options = result.options

    if (result.attemptsRemaining !== null) {
      setAttemptsRemaining(result.attemptsRemaining)
    }

    if (options.length > 0) {
      setGeneratedOptions((current) => [...current, ...options].slice(-10))
      setSelectedBanner(options[0])
    }
  }

  const handleUpload = async (file: File | null) => {
    if (!file) return

    const uploadedBanner = await onUpload(file, promptText)

    if (uploadedBanner) {
      setCurrentBannerUrl(uploadedBanner.signedUrl)
      setSelectedBanner(uploadedBanner)
    }
  }

  const handleClose = () => {
    onClose(tempStoragePaths)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(94vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Release Banners</h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            {currentBannerUrl && (
              <section className="mb-5 rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <h3 className="text-lg font-semibold text-white">Selected Banner</h3>
                <div className="mt-4 flex flex-col gap-4">
                  <img
                    src={currentBannerUrl}
                    alt={`${release.title} release banner`}
                    className="aspect-video w-full max-w-3xl rounded-xl border border-white/12 object-cover shadow-[0_18px_45px_rgba(0,0,0,0.35)]"
                  />
                  <div className="max-w-3xl">
                    <p className="text-sm leading-6 text-slate-300">
                      This is the current selected banner. You can upload a replacement or generate new options below.
                    </p>
                    <a
                      href={buildArtworkDownloadUrl(
                        release.id,
                        selectedBanner?.storagePath ?? task.ai_output,
                        `${release.slug || release.title}-banner.${getExtensionFromPath(selectedBanner?.storagePath ?? task.ai_output ?? "")}`
                      )}
                      className="mt-4 inline-flex rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
                    >
                      Download banner
                    </a>
                  </div>
                </div>
              </section>
            )}

            <div className="mb-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMode("upload")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  mode === "upload"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Upload your own banner
              </button>
              <button
                type="button"
                onClick={() => setMode("generate")}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  mode === "generate"
                    ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)]"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                Generate new banner
              </button>
            </div>

            {mode === "upload" && (
              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <h3 className="text-lg font-semibold text-white">Upload your own banner</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">Upload a wide PNG, JPEG, or WebP banner.</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving}
                  onChange={(event) => handleUpload(event.target.files?.[0] ?? null)}
                  className="mt-4 block w-full rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-slate-200 file:mr-4 file:rounded-lg file:border-0 file:bg-[var(--release-accent)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-950"
                />
              </section>
            )}

            {mode === "generate" && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                  <h3 className="text-lg font-semibold text-white">Do you have an idea for the release banner?</h3>
                  <div className="mt-4 grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
                    <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.025] p-3 lg:h-80">
                      {BANNER_CHIPS.map((chip) => {
                        const selected = selectedChips.includes(chip)

                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => toggleChip(chip)}
                            className={`w-full rounded-xl border px-3 py-2 text-left text-sm leading-5 transition ${
                              selected
                                ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/14 text-white shadow-[0_0_22px_color-mix(in_srgb,var(--release-accent)_18%,transparent)]"
                                : "border-white/12 bg-white/[0.04] text-slate-200 hover:border-[var(--release-accent)]/50 hover:bg-[color:var(--release-accent)]/10 hover:text-white"
                            }`}
                          >
                            {chip}
                          </button>
                        )
                      })}
                    </div>
                    <textarea
                      value={promptText}
                      onChange={(event) => setPromptText(event.target.value)}
                      className="h-80 resize-none overflow-y-auto rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                      placeholder="Share your idea or skip if you want it to be built based on your release, artwork, and artist branding"
                    />
                  </div>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {attemptsRemaining}/5 generations left today
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={generating || attemptsRemaining <= 0}
                      className="rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {generating ? "Generating..." : "Generate 2 options"}
                    </button>
                  </div>
                </section>

                {generatedOptions.length > 0 && (
                  <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                    <h3 className="text-lg font-semibold text-white">Generated Options</h3>
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      {generatedOptions.map((option, index) => (
                        <div key={option.storagePath} className={`group relative overflow-hidden rounded-xl border bg-white/[0.03] transition ${
                          selectedBanner?.storagePath === option.storagePath
                            ? "border-[var(--release-accent)] ring-4 ring-[var(--release-accent)]/45 shadow-[0_0_38px_color-mix(in_srgb,var(--release-accent)_26%,transparent)]"
                            : "border-white/12 hover:border-white/25"
                        }`}>
                          <button type="button" onClick={() => setSelectedBanner(option)} className="block w-full">
                            <img src={option.signedUrl} alt={`Generated banner option ${index + 1}`} className="aspect-video w-full object-cover" />
                          </button>
                          {selectedBanner?.storagePath === option.storagePath && (
                            <span className="absolute left-3 top-3 rounded-full border border-[var(--release-accent)]/50 bg-slate-950/85 px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--release-accent)] shadow-lg backdrop-blur">
                              Selected
                            </span>
                          )}
                          <a
                            href={buildArtworkDownloadUrl(release.id, option.storagePath, `release-banner-option-${index + 1}.${getExtensionFromPath(option.storagePath)}`)}
                            className="absolute right-3 top-3 rounded-lg border border-white/20 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-lg backdrop-blur transition group-hover:opacity-100"
                          >
                            Download
                          </a>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Complete saves the selected banner and marks this task Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => selectedBanner && onComplete(promptText, selectedBanner.storagePath, tempStoragePaths)}
                disabled={saving || generating || !selectedBanner}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Complete
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function AudienceProfileModal({
  task,
  saving,
  generating,
  errorMessage,
  successMessage,
  onClose,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  saving: boolean
  generating: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onSave: (profile: AudienceProfile) => Promise<ReleaseTask | null>
  onComplete: (profile: AudienceProfile) => void
}) {
  const [profile, setProfile] = useState<AudienceProfile>(() => parseAudienceProfile(task.ai_output))

  const updateField = (field: keyof AudienceProfile, value: string | string[]) => {
    setProfile((current) => ({
      ...current,
      [field]: value,
    }))
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,920px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Audience Profile</h2>
                <p className="mt-1 text-sm text-slate-400">People most likely to connect with this release.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}
            {generating && <StatusPanel>Generating audience profile...</StatusPanel>}

            <section className="rounded-2xl border border-[var(--release-accent)]/20 bg-[color:var(--release-accent)]/8 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <label className="block min-w-0 flex-1">
                  <span className="flex items-center gap-3">
                    <AudienceSectionIcon icon={<Target className="h-6 w-6" aria-hidden="true" />} />
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--release-accent)]">Audience Summary</span>
                  </span>
                  <textarea
                    value={profile.audience_summary}
                    onChange={(event) => updateField("audience_summary", event.target.value)}
                    rows={4}
                    className="mt-3 w-full resize-y rounded-xl border border-white/12 bg-slate-950/60 px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                    placeholder="Audience summary will appear here."
                  />
                </label>
                <label className="w-full rounded-2xl border border-[var(--release-accent)]/30 bg-slate-950/70 p-4 lg:w-56">
                  <span className="flex items-center justify-center gap-3">
                    <AudienceSectionIcon icon={<Users className="h-6 w-6" aria-hidden="true" />} />
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Age Range</span>
                  </span>
                  <input
                    value={profile.age_range}
                    onChange={(event) => updateField("age_range", event.target.value)}
                    className="mt-3 w-full rounded-full border border-[var(--release-accent)]/35 bg-[color:var(--release-accent)]/10 px-4 py-2 text-center text-sm font-semibold text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--release-accent)]"
                    placeholder="18-34"
                  />
                </label>
              </div>
            </section>

            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <AudienceChipSection icon={<Brain className="h-6 w-6" aria-hidden="true" />} title="Listener Personality" items={profile.listener_personality} onChange={(items) => updateField("listener_personality", items)} />
              <AudienceChipSection icon={<Sparkles className="h-6 w-6" aria-hidden="true" />} title="Listener Interests" items={profile.listener_interests} onChange={(items) => updateField("listener_interests", items)} />
              <AudienceChipSection icon={<Heart className="h-6 w-6" aria-hidden="true" />} title="Listener Values" items={profile.listener_values} onChange={(items) => updateField("listener_values", items)} />
              <AudienceChipSection icon={<Smile className="h-6 w-6" aria-hidden="true" />} title="Listener Emotions" items={profile.listener_emotions} onChange={(items) => updateField("listener_emotions", items)} />
              <AudienceChipSection icon={<Activity className="h-6 w-6" aria-hidden="true" />} title="Activities" items={profile.activities} onChange={(items) => updateField("activities", items)} />
              <AudienceChipSection icon={<Music className="h-6 w-6" aria-hidden="true" />} title="Similar Artists" items={profile.similar_artists} onChange={(items) => updateField("similar_artists", items)} />
              <AudienceChipSection icon={<ListChecks className="h-6 w-6" aria-hidden="true" />} title="Playlist Categories" items={profile.playlist_categories} onChange={(items) => updateField("playlist_categories", items)} />
              <AudienceChipSection icon={<Search className="h-6 w-6" aria-hidden="true" />} title="Playlist Keywords" items={profile.playlist_keywords} onChange={(items) => updateField("playlist_keywords", items)} />
              <AudienceCardListSection icon={<Headphones className="h-6 w-6" aria-hidden="true" />} title="Listening Situations" items={profile.listening_situations} onChange={(items) => updateField("listening_situations", items)} />
              <AudienceCardListSection icon={<Megaphone className="h-6 w-6" aria-hidden="true" />} title="Social Content Angles" items={profile.social_content_angles} onChange={(items) => updateField("social_content_angles", items)} />
            </div>
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Save keeps this profile editable. Complete saves it and marks the task Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSave(profile)}
                disabled={saving || generating}
                className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(profile)}
                disabled={saving || generating}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Complete
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function AudienceSectionIcon({ icon }: { icon: ReactNode }) {
  return (
    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--release-accent)]/30 bg-[color:var(--release-accent)]/12 text-[var(--release-accent)] shadow-[0_0_24px_color-mix(in_srgb,var(--release-accent)_16%,transparent)]">
      {icon}
    </span>
  )
}

function AudienceChipSection({ icon, title, items, onChange }: { icon: ReactNode; title: string; items: string[]; onChange: (items: string[]) => void }) {
  const updateItem = (index: number, value: string) => {
    onChange(items.map((item, itemIndex) => itemIndex === index ? value : item))
  }

  const removeItem = (index: number) => {
    onChange(items.filter((_, itemIndex) => itemIndex !== index))
  }

  const addItem = () => {
    onChange([...items, ""])
  }

  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AudienceSectionIcon icon={icon} />
          <h3 className="text-lg font-semibold text-white">{title}</h3>
        </div>
        <button
          type="button"
          onClick={addItem}
          className="rounded-lg border border-[var(--release-accent)]/35 bg-[color:var(--release-accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
        >
          Add
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {items.length === 0 && <p className="text-sm text-slate-500">No items yet.</p>}
        {items.map((item, index) => (
          <span key={`${title}-${index}`} className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--release-accent)]/28 bg-[color:var(--release-accent)]/10 px-3 py-2">
            <input
              value={item}
              onChange={(event) => updateItem(index, event.target.value)}
              className="min-w-0 bg-transparent text-sm font-medium text-slate-100 outline-none placeholder:text-slate-500"
              placeholder="Add detail"
            />
            <button
              type="button"
              onClick={() => removeItem(index)}
              className="text-xs font-semibold text-slate-400 transition hover:text-white"
              aria-label={`Remove ${item || "item"}`}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </section>
  )
}

function AudienceCardListSection({ icon, title, items, onChange }: { icon: ReactNode; title: string; items: string[]; onChange: (items: string[]) => void }) {
  const updateItem = (index: number, value: string) => {
    onChange(items.map((item, itemIndex) => itemIndex === index ? value : item))
  }

  const removeItem = (index: number) => {
    onChange(items.filter((_, itemIndex) => itemIndex !== index))
  }

  const addItem = () => {
    onChange([...items, ""])
  }

  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AudienceSectionIcon icon={icon} />
          <h3 className="text-lg font-semibold text-white">{title}</h3>
        </div>
        <button
          type="button"
          onClick={addItem}
          className="rounded-lg border border-[var(--release-accent)]/35 bg-[color:var(--release-accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
        >
          Add
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {items.length === 0 && <p className="text-sm text-slate-500">No items yet.</p>}
        {items.map((item, index) => (
          <div key={`${title}-${index}`} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-start gap-3">
              <textarea
                value={item}
                onChange={(event) => updateItem(index, event.target.value)}
                rows={2}
                className="min-h-16 flex-1 resize-y bg-transparent text-sm leading-6 text-white outline-none placeholder:text-slate-600"
                placeholder="Add audience insight"
              />
              <button
                type="button"
                onClick={() => removeItem(index)}
                className="rounded-md border border-white/12 px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function SpotifyEditorialPitchModal({
  task,
  trackAnalysis,
  saving,
  generating,
  errorMessage,
  successMessage,
  onClose,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  trackAnalysis: TrackAnalysis | null
  saving: boolean
  generating: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onSave: (pitch: SpotifyEditorialPitch) => Promise<ReleaseTask | null>
  onComplete: (pitch: SpotifyEditorialPitch) => void
}) {
  const [pitch, setPitch] = useState<SpotifyEditorialPitch>(() => parseSpotifyEditorialPitch(task.ai_output))
  const [copied, setCopied] = useState(false)
  const playlists = getPlaylistMatches(trackAnalysis?.playlist_matches)
  const characterCount = pitch.pitch_text.length
  const overLimit = characterCount > 500
  const approachingLimit = characterCount >= 450 && !overLimit

  const updatePitchText = (value: string) => {
    setPitch((current) => ({
      ...current,
      pitch_text: value,
    }))
  }

  const copyPitch = async () => {
    if (!pitch.pitch_text.trim()) return

    await navigator.clipboard.writeText(pitch.pitch_text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,940px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Playlist Pitching</h2>
                <p className="mt-1 text-sm text-slate-400">Prepare your Spotify editorial pitch and review independent playlist opportunities.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}
            {generating && <StatusPanel>Generating Spotify editorial pitch...</StatusPanel>}

            <div className="space-y-5">
              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <div className="flex items-start gap-4">
                  <AudienceSectionIcon icon={<Headphones className="h-6 w-6" aria-hidden="true" />} />
                  <div>
                    <h3 className="text-xl font-semibold text-white">Spotify Editorial Pitch</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      Pitch your unreleased track directly to Spotify’s editorial team. Spotify recommends submitting your pitch at least 7 days before release.
                    </p>
                    <p className="mt-2 text-sm leading-6 text-slate-400">
                      Open Spotify for Artists, navigate to the Music tab, select this release, and click ‘Pitch a Song’. Use the recommendations below when completing Spotify’s editorial pitching form.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  <ReadOnlyPitchField label="Hometown" value={pitch.hometown} />
                  <ReadOnlyPitchField label="Currently Based" value={pitch.currently_based} />
                  <ReadOnlyPitchField label="Genres" value={pitch.genres.join(", ")} />
                  <ReadOnlyPitchField label="Music Cultures" value={pitch.music_cultures.join(", ")} />
                  <ReadOnlyPitchField label="Moods" value={pitch.moods.join(", ")} />
                  <ReadOnlyPitchField label="Song Styles" value={pitch.song_styles.join(", ")} />
                </div>

                <div className="mt-5 rounded-2xl border border-[var(--release-accent)]/20 bg-white/[0.035] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h4 className="text-lg font-semibold text-white">Pitch Text</h4>
                      <p className="mt-1 text-sm text-slate-400">This is the only editable Spotify editorial field.</p>
                    </div>
                    <button
                      type="button"
                      onClick={copyPitch}
                      disabled={!pitch.pitch_text.trim()}
                      className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <textarea
                    value={pitch.pitch_text}
                    onChange={(event) => updatePitchText(event.target.value)}
                    rows={8}
                    className={`mt-4 w-full resize-y rounded-xl border bg-slate-950/70 px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 ${
                      overLimit
                        ? "border-red-400/70 focus:border-red-300"
                        : approachingLimit
                          ? "border-amber-300/70 focus:border-amber-200"
                          : "border-white/12 focus:border-[var(--release-accent)]"
                    }`}
                    placeholder="Spotify editorial pitch will appear here."
                  />
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className={`text-sm ${
                      overLimit ? "text-red-200" : approachingLimit ? "text-amber-200" : "text-slate-400"
                    }`}>
                      {characterCount} / 500 characters
                    </p>
                    {approachingLimit && <p className="text-sm text-amber-200">You are approaching Spotify’s 500-character limit.</p>}
                    {overLimit && <p className="text-sm text-red-200">This exceeds Spotify’s 500-character limit. Trim before submitting.</p>}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <div className="flex items-start gap-4">
                  <AudienceSectionIcon icon={<ListChecks className="h-6 w-6" aria-hidden="true" />} />
                  <div>
                    <h3 className="text-xl font-semibold text-white">Playlist Outreach Opportunities</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      In addition to Spotify editorial pitching, consider reaching out to independent playlist curators. Review playlist descriptions for contact details and submission instructions.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 lg:grid-cols-2">
                  {playlists.length === 0 && (
                    <p className="rounded-xl border border-white/10 bg-white/[0.035] px-4 py-4 text-sm text-slate-400">
                      No playlist recommendations available for this release.
                    </p>
                  )}
                  {playlists.map((playlist, index) => (
                    <a
                      key={`${playlist.url ?? playlist.name ?? "playlist"}-${index}`}
                      href={playlist.url ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                      aria-disabled={!playlist.url}
                      className={`rounded-xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-[var(--release-accent)]/45 hover:bg-white/[0.06] ${
                        playlist.url ? "" : "pointer-events-none opacity-70"
                      }`}
                    >
                      <h4 className="font-semibold text-white">{playlist.name || "Untitled playlist"}</h4>
                      {playlist.description && <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-300">{playlist.description}</p>}
                      {playlist.url && <p className="mt-3 break-all text-xs font-semibold text-[var(--release-accent)]">{playlist.url}</p>}
                    </a>
                  ))}
                </div>
              </section>
            </div>
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Save keeps this pitch editable. Complete saves it and marks the task Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSave(pitch)}
                disabled={saving || generating}
                className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(pitch)}
                disabled={saving || generating}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Complete
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function ReadOnlyPitchField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-2 text-sm font-semibold text-slate-100">{value || "No recommendation"}</p>
    </div>
  )
}

function SongDescriptionModal({
  task,
  saving,
  generating,
  errorMessage,
  successMessage,
  onClose,
  onGenerate,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  saving: boolean
  generating: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onGenerate: (currentText?: string, styleInstruction?: string) => Promise<string | null>
  onSave: (description: string) => Promise<ReleaseTask | null>
  onComplete: (description: string) => void
}) {
  const initialDescription = firstNonEmptyText(task.user_input, task.ai_output)
  const [description, setDescription] = useState(initialDescription)
  const [copied, setCopied] = useState(false)
  const requestedInitialGeneration = useRef(false)

  useEffect(() => {
    if (description.trim() || requestedInitialGeneration.current) return

    requestedInitialGeneration.current = true
    onGenerate().then((generatedDescription) => {
      if (generatedDescription) {
        setDescription(generatedDescription)
      }
    })
  }, [description, onGenerate])

  const reviseDescription = async (styleInstruction: string) => {
    const revisedDescription = await onGenerate(description, styleInstruction)

    if (revisedDescription) {
      setDescription(revisedDescription)
    }
  }

  const copyDescription = async () => {
    if (!description) return

    await navigator.clipboard.writeText(description)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-4xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,820px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Song Description</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-lg font-semibold text-white">Generated Description</h3>
                <button
                  type="button"
                  onClick={copyDescription}
                  disabled={!description}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={10}
                className="mt-4 w-full resize-y rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                placeholder={generating ? "Generating song description..." : "Song description will appear here."}
              />
              {generating && <p className="mt-3 text-sm text-slate-400">Working on the description...</p>}

              <div className="mt-5">
                <p className="text-sm font-semibold text-slate-300">Make it ...</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {SONG_DESCRIPTION_STYLE_OPTIONS.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => reviseDescription(option.instruction)}
                      disabled={generating || !description.trim()}
                      className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-[var(--release-accent)]/50 hover:bg-[color:var(--release-accent)]/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Save keeps this task open. Completed saves and marks it Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSave(description)}
                disabled={saving || generating}
                className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(description)}
                disabled={saving || generating}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Completed
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function TrackStoryModal({
  task,
  artistPerspective,
  saving,
  refining,
  errorMessage,
  successMessage,
  onClose,
  onRefine,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  artistPerspective: ArtistPerspective
  saving: boolean
  refining: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onRefine: (rawText: string, selectedChips: string[]) => Promise<string | null>
  onSave: (userInput: string, aiOutput: string) => Promise<ReleaseTask | null>
  onComplete: (userInput: string, aiOutput: string) => void
}) {
  const [userInput, setUserInput] = useState(task.user_input ?? "")
  const [aiOutput, setAiOutput] = useState(task.ai_output ?? "")
  const [selectedPrompts, setSelectedPrompts] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const prompts = artistPerspective === "band" ? BAND_TRACK_STORY_PROMPTS : SOLO_TRACK_STORY_PROMPTS

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUserInput(task.user_input ?? "")
      setAiOutput(task.ai_output ?? "")
      setSelectedPrompts(prompts.filter((prompt) => (task.user_input ?? "").includes(prompt)))
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [prompts, task])

  const appendPrompt = (prompt: string) => {
    const nextPrompt = `${prompt} `
    setUserInput((current) => current.trim().length > 0 ? `${current}\n\n${nextPrompt}` : nextPrompt)
    setSelectedPrompts((current) => current.includes(prompt) ? current : [...current, prompt])
  }

  const handleRefine = async () => {
    const refinedStory = await onRefine(userInput, selectedPrompts)

    if (refinedStory) {
      setAiOutput(refinedStory)
    }
  }

  const copyRefinedStory = async () => {
    if (!aiOutput) return

    await navigator.clipboard.writeText(aiOutput)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-5xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,920px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">Track Story</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}

            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-stretch">
                <section className="flex rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)] lg:h-[560px] lg:min-h-0 lg:flex-col">
                  <h3 className="text-lg font-semibold text-white">Prompt Chips</h3>
                  <div className="mt-4 flex max-h-72 flex-col gap-2 overflow-y-auto pr-1 lg:max-h-none lg:min-h-0 lg:flex-1">
                    {prompts.map((prompt) => {
                      const selected = selectedPrompts.includes(prompt) || userInput.includes(prompt)

                      return (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => appendPrompt(prompt)}
                          className={`w-full rounded-xl border px-3 py-2 text-left text-sm leading-5 transition ${
                            selected
                              ? "border-[var(--release-accent)]/70 bg-[color:var(--release-accent)]/14 text-white shadow-[0_0_22px_color-mix(in_srgb,var(--release-accent)_18%,transparent)]"
                              : "border-white/12 bg-white/[0.04] text-slate-200 hover:border-[var(--release-accent)]/50 hover:bg-[color:var(--release-accent)]/10 hover:text-white"
                          }`}
                        >
                          {prompt}
                        </button>
                      )
                    })}
                  </div>
                </section>

                <section className="flex rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)] lg:h-[560px] lg:min-h-0 lg:flex-col">
                  <label className="flex min-h-0 flex-1 flex-col">
                    <span className="text-lg font-semibold text-white">Artist Notes</span>
                    <textarea
                      value={userInput}
                      onChange={(event) => setUserInput(event.target.value)}
                      className="mt-4 min-h-[360px] flex-1 resize-none overflow-y-auto rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)] lg:min-h-0"
                      placeholder="Write the story behind this track..."
                    />
                  </label>
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={handleRefine}
                      disabled={refining || !userInput.trim()}
                      className="rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {refining ? "Refining..." : "Proofread & Refine"}
                    </button>
                  </div>
                </section>
              </div>

              <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-white">Refined Story</h3>
                  <button
                    type="button"
                    onClick={copyRefinedStory}
                    disabled={!aiOutput}
                    className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <textarea
                  value={aiOutput}
                  onChange={(event) => setAiOutput(event.target.value)}
                  rows={9}
                  className="mt-4 w-full resize-y rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                  placeholder="Refined story will appear here."
                />
              </section>
            </div>
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Save keeps the task open. Complete saves the latest version and marks it Done.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSave(userInput, aiOutput)}
                disabled={saving || refining}
                className="rounded-lg bg-[var(--release-accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(userInput, aiOutput)}
                disabled={saving || refining}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Complete
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function SocialPublishingTaskModal({
  task,
  tasks,
  release,
  artistName,
  artistPhotoUrl,
  saving,
  generating,
  generatingMockups,
  errorMessage,
  successMessage,
  onClose,
  onGenerate,
  onGenerateMockups,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  tasks: ReleaseTask[]
  release: ReleaseProject
  artistName: string
  artistPhotoUrl: string | null
  saving: boolean
  generating: boolean
  generatingMockups: boolean
  errorMessage: string
  successMessage: string
  onClose: () => void
  onGenerate: (args: { userNotes: string; preferredFormat: string }) => Promise<{ userInput: SocialPublishingUserInput; aiOutput: SocialPublishingOutput } | null>
  onGenerateMockups: () => Promise<{ aiOutput: SocialPublishingOutput; mockups: SocialPublishingMockup[] } | null>
  onSave: (userInput: SocialPublishingUserInput, aiOutput: SocialPublishingOutput) => Promise<ReleaseTask | null>
  onComplete: (userInput: SocialPublishingUserInput, aiOutput: SocialPublishingOutput) => void
}) {
  const selectedIdea = useMemo(() => getSocialPublishingSelectedIdea(tasks, task), [tasks, task])
  const [userInput, setUserInput] = useState<SocialPublishingUserInput>(() => parseSocialPublishingUserInput(task.user_input, selectedIdea, task))
  const [aiOutput, setAiOutput] = useState<SocialPublishingOutput>(() => parseSocialPublishingOutput(task.ai_output))
  const [copiedKey, setCopiedKey] = useState("")
  const [expandedMockup, setExpandedMockup] = useState<SocialPublishingMockup | null>(null)
  const autoGenerationRequested = useRef(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUserInput(parseSocialPublishingUserInput(task.user_input, selectedIdea, task))
      setAiOutput(parseSocialPublishingOutput(task.ai_output))
      setExpandedMockup(null)
      autoGenerationRequested.current = false
    }, 0)

    return () => window.clearTimeout(timer)
  }, [task, selectedIdea])

  const hasGeneratedContent = Boolean(
    aiOutput.creativeBrief.goal ||
    aiOutput.script.caption ||
    aiOutput.visualDirection.ideogramPromptDraft
  )
  const canGenerateMockups = hasGeneratedContent && Boolean(
    aiOutput.script.sceneSuggestions ||
    aiOutput.visualDirection.ideogramPromptDraft ||
    aiOutput.visualDirection.style
  )
  const resolvedMockupFormat = aiOutput.mockupFormat ?? normalizeSocialContentFormat(aiOutput.creativeBrief.format, splitSocialPublishingLines(aiOutput.script.sceneSuggestions))

  useEffect(() => {
    if (!expandedMockup) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpandedMockup(null)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [expandedMockup])

  const handleGenerate = async () => {
    const generated = await onGenerate({
      userNotes: userInput.userNotes,
      preferredFormat: userInput.preferredFormat,
    })
    if (!generated) return

    const nextAiOutput = {
      ...generated.aiOutput,
      mockupVersion: aiOutput.mockupVersion,
      mockupFormat: aiOutput.mockupFormat,
      mockupPrompts: aiOutput.mockupPrompts,
      mockups: aiOutput.mockups,
    }
    setUserInput(generated.userInput)
    setAiOutput(nextAiOutput)
    await onSave(generated.userInput, nextAiOutput)
  }

  useEffect(() => {
    if (autoGenerationRequested.current) return
    if (hasGeneratedContent || generating || saving) return

    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      autoGenerationRequested.current = true
      handleGenerate()
    }, 0)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGeneratedContent, generating, saving, task.id])

  const handleSave = async () => {
    const updatedTask = await onSave(userInput, aiOutput)
    if (!updatedTask) return
    setUserInput(parseSocialPublishingUserInput(updatedTask.user_input, selectedIdea, updatedTask))
    setAiOutput(parseSocialPublishingOutput(updatedTask.ai_output))
  }

  const handleGenerateMockups = async () => {
    const generated = await onGenerateMockups()
    if (!generated) return
    setAiOutput(generated.aiOutput)
  }

  const copyText = async (key: string, value: string) => {
    if (!value) return
    await navigator.clipboard.writeText(value)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((current) => current === key ? "" : current), 1400)
  }

  const headerTitle = selectedIdea.title || task.title
  const subtitlePrefix = getSocialPublishingContentLabel(task.task_code)
  const subtitleDescription = selectedIdea.description || task.description || "Prepare the actual social content for this timeline task."

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Social Publishing Task</p>
                <h2 className="mt-1 truncate text-2xl font-semibold text-white">{headerTitle}</h2>
                <p className="mt-2 text-sm text-slate-300">{subtitlePrefix} · {subtitleDescription}</p>
              </div>
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white">
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}
            {generating && <StatusPanel>Generating script, caption, and visual direction...</StatusPanel>}

            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <CompactPanel title="Creative Brief">
                  <div className="space-y-2 text-sm leading-6 text-slate-200">
                    <p><span className="font-semibold text-white">Goal:</span> {aiOutput.creativeBrief.goal || "—"}</p>
                    <p><span className="font-semibold text-white">Format:</span> {aiOutput.creativeBrief.format || "—"}</p>
                    <p><span className="font-semibold text-white">Hook:</span> {aiOutput.creativeBrief.hook || "—"}</p>
                    <p><span className="font-semibold text-white">Audience:</span> {aiOutput.creativeBrief.audienceAngle || "—"}</p>
                    <p><span className="font-semibold text-white">Emotion:</span> {aiOutput.creativeBrief.emotion || "—"}</p>
                    <p><span className="font-semibold text-white">CTA:</span> {aiOutput.creativeBrief.cta || "—"}</p>
                  </div>
                </CompactPanel>

                <CompactPanel title="Script & Caption">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Scene / image plan</p>
                    <ol className="mt-2 space-y-2">
                      {splitSocialPublishingLines(aiOutput.script.sceneSuggestions).map((line, index) => (
                        <li key={`${line}-${index}`} className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.035] p-3 text-sm leading-6 text-slate-200">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--release-accent)]/15 text-xs font-bold text-[var(--release-accent)]">{index + 1}</span>
                          <span>{line}</span>
                        </li>
                      ))}
                      {splitSocialPublishingLines(aiOutput.script.sceneSuggestions).length === 0 && <EmptyCompactValue />}
                    </ol>
                  </div>

                  <CompactCopyBlock
                    label="Caption"
                    value={aiOutput.script.caption}
                    copied={copiedKey === "caption"}
                    onCopy={() => copyText("caption", aiOutput.script.caption)}
                  />

                  {aiOutput.script.hashtags.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Hashtags</p>
                        <button type="button" onClick={() => copyText("hashtags", aiOutput.script.hashtags.join(" "))} className="text-xs font-semibold text-[var(--release-accent)]">
                          {copiedKey === "hashtags" ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {aiOutput.script.hashtags.map((tag) => (
                          <span key={tag} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-200">{tag}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  <CompactText label="On-screen text" value={aiOutput.script.onScreenText} />
                  <CompactText label="Voiceover" value={aiOutput.script.voiceover} />
                  <CompactText label="Posting notes" value={aiOutput.script.postingNotes} />
                </CompactPanel>
              </div>

              <CompactPanel
                title={(
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <span>Visual Direction</span>
                    <button
                      type="button"
                      onClick={handleGenerateMockups}
                      disabled={!canGenerateMockups || saving || generating || generatingMockups}
                      className="rounded-lg border border-fuchsia-300/35 bg-fuchsia-400/10 px-3 py-2 text-xs font-semibold normal-case tracking-normal text-fuchsia-100 transition hover:bg-fuchsia-400/15 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-transparent disabled:text-slate-500 disabled:opacity-60"
                    >
                      {generatingMockups ? "Generating..." : aiOutput.mockups.length > 0 ? "Regenerate Mockups" : "Generate Mockups"}
                    </button>
                  </div>
                )}
              >
                {aiOutput.mockups.length > 0 && (
                  <div>
                    <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Generated Mockups · {resolvedMockupFormat === "post" ? "Post" : "Reel"}</p>
                    <div className="grid gap-4 md:grid-cols-3">
                      {aiOutput.mockups.map((mockup) => (
                        <article key={mockup.id} className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.035]">
                          <div className="group relative bg-slate-950">
                            <SocialMockupPreview
                              mockup={mockup}
                              format={getSocialPublishingMockupFormat(mockup, resolvedMockupFormat)}
                              artistName={artistName}
                              artistPhotoUrl={artistPhotoUrl}
                              releaseTitle={release.title}
                              caption={aiOutput.script.caption}
                              hashtags={aiOutput.script.hashtags}
                              onScreenText={aiOutput.script.onScreenText}
                            />
                            <div className="absolute right-2 top-2 flex gap-2 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => setExpandedMockup(mockup)}
                                title="View larger"
                                aria-label="View larger"
                                className="rounded-full border border-white/20 bg-slate-950/75 p-2 text-white shadow-lg backdrop-blur transition hover:bg-slate-900"
                              >
                                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <a
                                href={buildContentMockupDownloadUrl(release.id, mockup.imagePath, `${release.slug || release.title}-${getSocialPublishingMockupFileLabel(mockup)}-mockup.${getExtensionFromPath(mockup.imagePath)}`)}
                                title="Download artwork"
                                aria-label="Download artwork"
                                className="rounded-full border border-white/20 bg-slate-950/75 p-2 text-white shadow-lg backdrop-blur transition hover:bg-slate-900"
                              >
                                <Download className="h-4 w-4" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                          <div className="space-y-2 p-3">
                            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--release-accent)]">{getSocialPublishingMockupLabel(mockup, resolvedMockupFormat)}</p>
                            <p className="text-xs leading-5 text-slate-300">{mockup.sceneSource}</p>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                  <div className="space-y-2 text-sm leading-6 text-slate-200">
                    <p><span className="font-semibold text-white">Asset:</span> {aiOutput.visualDirection.assetRecommendation || "—"}</p>
                    <p><span className="font-semibold text-white">Composition:</span> {aiOutput.visualDirection.composition || "—"}</p>
                    <p><span className="font-semibold text-white">Text placement:</span> {aiOutput.visualDirection.textPlacement || "—"}</p>
                    <p><span className="font-semibold text-white">Style:</span> {aiOutput.visualDirection.style || "—"}</p>
                    <p><span className="font-semibold text-white">Colors:</span> {aiOutput.visualDirection.colors || "—"}</p>
                    {aiOutput.visualDirection.ideogramPromptDraft && (
                      <p><span className="font-semibold text-white">Mockup prompt basis:</span> {truncateSocialPublishingText(aiOutput.visualDirection.ideogramPromptDraft, 180)}</p>
                    )}
                  </div>
                </CompactPanel>
            </div>
          </div>

          <footer className="flex flex-wrap justify-end gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:px-6">
              <button type="button" onClick={handleGenerate} disabled={saving || generating || generatingMockups} className="rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-60">
                {generating ? "Generating..." : "Regenerate"}
              </button>
              <button type="button" onClick={handleSave} disabled={saving || generating || generatingMockups} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-60">
                {saving ? "Saving..." : "Save"}
              </button>
              <button type="button" onClick={() => onComplete(userInput, aiOutput)} disabled={saving || generating || generatingMockups} className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60">
                Mark Complete
              </button>
          </footer>
        </section>
      </div>
      {expandedMockup && (
        <SocialMockupExpandedPreview
          mockup={expandedMockup}
          format={getSocialPublishingMockupFormat(expandedMockup, resolvedMockupFormat)}
          artistName={artistName}
          artistPhotoUrl={artistPhotoUrl}
          release={release}
          caption={aiOutput.script.caption}
          hashtags={aiOutput.script.hashtags}
          onScreenText={aiOutput.script.onScreenText}
          onClose={() => setExpandedMockup(null)}
        />
      )}
    </div>
  )
}

function SocialMockupPreview({
  mockup,
  format,
  artistName,
  artistPhotoUrl,
  releaseTitle,
  caption,
  hashtags,
  onScreenText,
}: {
  mockup: SocialPublishingMockup
  format: SocialMockupFormat
  artistName: string
  artistPhotoUrl: string | null
  releaseTitle: string
  caption: string
  hashtags: string[]
  onScreenText: string
}) {
  return format === "post" ? (
    <InstagramPostPreview
      imageUrl={mockup.imageUrl}
      artistName={artistName}
      artistPhotoUrl={artistPhotoUrl}
      caption={caption}
      hashtags={hashtags}
    />
  ) : (
    <InstagramReelPreview
      imageUrl={mockup.imageUrl}
      artistName={artistName}
      artistPhotoUrl={artistPhotoUrl}
      releaseTitle={releaseTitle}
      caption={caption}
      onScreenText={onScreenText}
    />
  )
}

function SocialMockupExpandedPreview({
  mockup,
  format,
  artistName,
  artistPhotoUrl,
  release,
  caption,
  hashtags,
  onScreenText,
  onClose,
}: {
  mockup: SocialPublishingMockup
  format: SocialMockupFormat
  artistName: string
  artistPhotoUrl: string | null
  release: ReleaseProject
  caption: string
  hashtags: string[]
  onScreenText: string
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/88 p-4 backdrop-blur-md" onMouseDown={onClose}>
      <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/12 bg-[#090D18] p-4 shadow-[0_30px_90px_rgba(0,0,0,0.6)]" onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--release-accent)]">{getSocialPublishingMockupLabel(mockup, format)}</p>
            <p className="mt-1 text-sm text-slate-300">{format === "post" ? "Instagram Post preview" : "Instagram Reel preview"}</p>
          </div>
          <div className="flex gap-2">
            <a
              href={buildContentMockupDownloadUrl(release.id, mockup.imagePath, `${release.slug || release.title}-${getSocialPublishingMockupFileLabel(mockup)}-mockup.${getExtensionFromPath(mockup.imagePath)}`)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download
            </a>
            <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">
              Close
            </button>
          </div>
        </div>

        <div className="mx-auto max-w-[min(78vw,430px)]">
          <SocialMockupPreview
            mockup={mockup}
            format={format}
            artistName={artistName}
            artistPhotoUrl={artistPhotoUrl}
            releaseTitle={release.title}
            caption={caption}
            hashtags={hashtags}
            onScreenText={onScreenText}
          />
        </div>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-300">{mockup.sceneSource}</p>
      </div>
    </div>
  )
}

function InstagramReelPreview({
  imageUrl,
  artistName,
  artistPhotoUrl,
  releaseTitle,
  caption,
  onScreenText,
}: {
  imageUrl: string
  artistName: string
  artistPhotoUrl: string | null
  releaseTitle: string
  caption: string
  onScreenText: string
}) {
  const shortCaption = truncateSocialPublishingText(caption, 58)
  const shortText = truncateSocialPublishingText(onScreenText, 26)

  return (
    <div className="relative aspect-[9/16] overflow-hidden rounded-xl bg-slate-950 text-white shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
      <img src={imageUrl} alt="Generated Reel artwork" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/82 via-black/30 to-transparent" />
      {shortText && (
        <div className="absolute left-3 top-4 max-w-[62%] rounded-lg bg-black/40 px-2.5 py-1.5 text-xs font-bold leading-4 shadow-lg backdrop-blur-sm">
          {shortText}
        </div>
      )}
      <div className="absolute bottom-4 left-3 right-12">
        <div className="flex items-center gap-2">
          <AvatarBubble artistName={artistName} artistPhotoUrl={artistPhotoUrl} sizeClass="h-7 w-7" />
          <span className="text-sm font-bold drop-shadow">{artistName}</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-4 text-white/92 drop-shadow">{shortCaption || "New music is on the way."}</p>
        <p className="mt-1 truncate text-[11px] font-semibold text-white/80">♪ {releaseTitle}</p>
      </div>
      <div className="absolute bottom-20 right-3 flex flex-col items-center gap-4 text-white drop-shadow">
        <Heart className="h-5 w-5 fill-white" aria-hidden="true" />
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
        <Send className="h-5 w-5" aria-hidden="true" />
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </div>
    </div>
  )
}

function InstagramPostPreview({
  imageUrl,
  artistName,
  artistPhotoUrl,
  caption,
  hashtags,
}: {
  imageUrl: string
  artistName: string
  artistPhotoUrl: string | null
  caption: string
  hashtags: string[]
}) {
  const tagText = hashtags.slice(0, 5).join(" ")

  return (
    <div className="overflow-hidden rounded-xl bg-slate-50 text-slate-950 shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <AvatarBubble artistName={artistName} artistPhotoUrl={artistPhotoUrl} sizeClass="h-7 w-7" />
          <span className="text-xs font-bold">{artistName}</span>
        </div>
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="aspect-[4/5] bg-slate-200">
        <img src={imageUrl} alt="Generated post artwork" className="h-full w-full object-cover" />
      </div>
      <div className="space-y-2 px-3 py-3">
        <div className="flex items-center justify-between">
          <div className="flex gap-3">
            <Heart className="h-5 w-5" aria-hidden="true" />
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
            <Send className="h-5 w-5" aria-hidden="true" />
          </div>
          <Bookmark className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-xs leading-5"><span className="font-bold">{artistName}</span> {truncateSocialPublishingText(caption, 140)}</p>
        {tagText && <p className="text-xs leading-5 text-blue-700">{tagText}</p>}
      </div>
    </div>
  )
}

function AvatarBubble({ artistName, artistPhotoUrl, sizeClass }: { artistName: string; artistPhotoUrl: string | null; sizeClass: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-cyan-300 via-amber-200 to-fuchsia-300 text-[10px] font-black text-slate-950 ${sizeClass}`}>
      {artistPhotoUrl ? <img src={artistPhotoUrl} alt={`${artistName} avatar`} className="h-full w-full object-cover" /> : artistName.slice(0, 1).toUpperCase()}
    </span>
  )
}

function SocialContentIdeasModal({
  task,
  tasks,
  release,
  saving,
  generatingKey,
  errorMessage,
  successMessage,
  onClose,
  onGenerateOptions,
  onSave,
  onComplete,
}: {
  task: ReleaseTask
  tasks: ReleaseTask[]
  release: ReleaseProject
  saving: boolean
  generatingKey: string | null
  errorMessage: string
  successMessage: string
  onClose: () => void
  onGenerateOptions: (args: { state: SocialContentIdeasState; item: SocialContentIdeaItem; optionIndex: number; optionCount?: number }) => Promise<SocialContentOption[]>
  onSave: (state: SocialContentIdeasState) => Promise<ReleaseTask | null>
  onComplete: (state: SocialContentIdeasState) => void
}) {
  const futureTasks = useMemo(() => getFutureSocialContentTasks(tasks, task), [tasks, task])
  const [state, setState] = useState<SocialContentIdeasState>(() => buildSocialContentIdeasState(task, futureTasks, release))
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setState(buildSocialContentIdeasState(task, futureTasks, release))
      setInitialized(false)
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [task, futureTasks, release])

  useEffect(() => {
    if (initialized) return
    if (futureTasks.length === 0) {
      const timer = window.setTimeout(() => {
        setInitialized(true)
      }, 0)
      return () => {
        window.clearTimeout(timer)
      }
    }

    if (state.items.some((item) => item.options.length < 3)) {
      let cancelled = false

      const fillMissingOptions = async () => {
        let workingState: SocialContentIdeasState = {
          version: 1,
          items: state.items.map((item) => ({
            ...item,
            options: [...item.options],
          })),
        }

        let generatedAny = false

        for (const item of workingState.items) {
          const missingIndexes = [0, 1, 2].filter((optionIndex) => !item.options[optionIndex])
          if (missingIndexes.length === 0) continue
          if (cancelled) return

          const options = await onGenerateOptions({
            state: workingState,
            item,
            optionIndex: missingIndexes[0],
            optionCount: missingIndexes.length,
          })
          if (cancelled || options.length === 0) continue

          let nextOptions = item.options
          options.slice(0, missingIndexes.length).forEach((option, resultIndex) => {
            nextOptions = replaceSocialOption(nextOptions, missingIndexes[resultIndex], option)
          })

          workingState = {
            ...workingState,
            items: workingState.items.map((currentItem) => (
              currentItem.timeline_task_id === item.timeline_task_id
                ? {
                    ...currentItem,
                    options: nextOptions,
                  }
                : currentItem
            )),
          }
          generatedAny = true
          setState(workingState)
        }

        if (!cancelled && generatedAny) {
          await onSave(workingState)
        }

        if (!cancelled) setInitialized(true)
      }

      fillMissingOptions()

      return () => {
        cancelled = true
      }
    }

    const timer = window.setTimeout(() => {
      setInitialized(true)
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized, futureTasks.length])

  const updateItem = (timelineTaskId: string, updater: (item: SocialContentIdeaItem) => SocialContentIdeaItem) => {
    setState((currentState) => ({
      ...currentState,
      items: currentState.items.map((item) => item.timeline_task_id === timelineTaskId ? updater(item) : item),
    }))
  }

  const refreshOption = async (item: SocialContentIdeaItem, optionIndex: number) => {
    const [option] = await onGenerateOptions({ state, item, optionIndex, optionCount: 1 })
    if (!option) return

    updateItem(item.timeline_task_id, (currentItem) => ({
      ...currentItem,
      options: replaceSocialOption(currentItem.options, optionIndex, option),
      selectedOptionIndex: currentItem.selectedOptionIndex === optionIndex ? optionIndex : currentItem.selectedOptionIndex,
    }))
  }

  const handleSave = async () => {
    const updatedTask = await onSave(state)
    if (updatedTask) setState(buildSocialContentIdeasState(updatedTask, futureTasks, release))
  }

  const hasSections = state.items.length > 0

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-6xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,980px)] sm:rounded-2xl sm:border">
          <header className="border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
                <h2 className="mt-1 truncate text-2xl font-semibold text-white">{task.title}</h2>
                <p className="mt-2 text-sm text-slate-300">Choose one campaign idea for each upcoming social content piece.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Close
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {errorMessage && <StatusPanel tone="error">{errorMessage}</StatusPanel>}
            {successMessage && <StatusPanel tone="success">{successMessage}</StatusPanel>}
            {generatingKey && <StatusPanel>Generating a social content idea...</StatusPanel>}

            {!hasSections && (
              <StatusPanel>No future social content creation tasks were found for this release timeline.</StatusPanel>
            )}

            <div className="space-y-5">
              {state.items.map((item) => {
                const customOptionVisible = item.selectedType === "custom" || item.customText.trim().length > 0

                return (
                  <ModalSection
                    key={item.timeline_task_id}
                    title={(
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>{item.sectionTitle}</span>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300">{item.purpose}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateItem(item.timeline_task_id, (currentItem) => ({
                            ...currentItem,
                            selectedType: "custom",
                            selectedOptionIndex: null,
                          }))}
                          className="rounded-lg border border-[var(--release-accent)]/35 bg-[color:var(--release-accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15"
                        >
                          {customOptionVisible ? "Edit your own idea" : "+ Add your own idea"}
                        </button>
                      </div>
                    )}
                  >
                    <div className="grid gap-3 lg:grid-cols-3">
                      {[0, 1, 2].map((optionIndex) => {
                      const option = item.options[optionIndex]
                      const selected = item.selectedType === "generated" && item.selectedOptionIndex === optionIndex
                      const key = `${item.timeline_task_id}:${optionIndex}`

                      return (
                        <button
                          key={optionIndex}
                          type="button"
                          onClick={() => updateItem(item.timeline_task_id, (currentItem) => ({
                            ...currentItem,
                            selectedType: "generated",
                            selectedOptionIndex: optionIndex,
                          }))}
                          disabled={!option}
                          className={`flex h-full flex-col justify-start rounded-2xl border p-4 text-left align-top transition disabled:cursor-not-allowed disabled:opacity-55 ${
                            selected
                              ? "border-[var(--release-accent)] bg-[color:var(--release-accent)]/10 ring-2 ring-[var(--release-accent)]/35"
                              : "border-white/12 bg-white/[0.04] hover:border-[var(--release-accent)]/50 hover:bg-white/[0.07]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Option {optionIndex + 1}</p>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(event) => {
                                event.stopPropagation()
                                refreshOption(item, optionIndex)
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault()
                                  event.stopPropagation()
                                  refreshOption(item, optionIndex)
                                }
                              }}
                              className="rounded-md border border-white/12 px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06]"
                            >
                              {generatingKey === key ? "Refreshing..." : "Refresh"}
                            </span>
                          </div>
                          {option ? (
                            <div className="mt-3 space-y-3">
                              <div>
                                <h4 className="text-base font-semibold text-white">{option.title}</h4>
                                <p className="mt-1 text-sm leading-6 text-slate-300">{option.description}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Execution</p>
                                <p className="mt-1 text-sm leading-6 text-slate-300">{option.proposedScript}</p>
                              </div>
                            </div>
                          ) : (
                            <p className="mt-3 text-sm text-slate-400">Generating...</p>
                          )}
                        </button>
                      )
                    })}
                  </div>

                    {customOptionVisible && (
                      <label className={`block rounded-2xl border p-4 transition ${
                        item.selectedType === "custom"
                          ? "border-[var(--release-accent)] bg-[color:var(--release-accent)]/10 ring-2 ring-[var(--release-accent)]/35"
                          : "border-white/12 bg-white/[0.04]"
                      }`}>
                        <span className="text-sm font-semibold text-white">Custom option</span>
                        <textarea
                          value={item.customText}
                          onFocus={() => updateItem(item.timeline_task_id, (currentItem) => ({
                            ...currentItem,
                            selectedType: "custom",
                            selectedOptionIndex: null,
                          }))}
                          onChange={(event) => updateItem(item.timeline_task_id, (currentItem) => ({
                            ...currentItem,
                            selectedType: "custom",
                            selectedOptionIndex: null,
                            customText: event.target.value,
                          }))}
                          rows={4}
                          className="mt-2 w-full resize-y rounded-lg border border-white/12 bg-slate-950/65 px-3 py-2 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
                          placeholder="Write your own content idea exactly as you want it saved."
                        />
                      </label>
                    )}
                  </ModalSection>
                )
              })}
            </div>
          </div>

          <footer className="border-t border-white/10 bg-slate-950/90 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-lg border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-4 py-2 text-sm font-semibold text-[var(--release-accent)] transition hover:bg-[color:var(--release-accent)]/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => onComplete(state)}
                disabled={saving || !hasSections}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Completed
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function ModalSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.25)]">
      <div className="text-lg font-semibold text-white">{title}</div>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  )
}

function DistributorGuideModal({
  task,
  updating,
  onMarkComplete,
  onClose,
}: {
  task: ReleaseTask
  updating: boolean
  onMarkComplete: () => Promise<void>
  onClose: () => void
}) {
  const completed = task.status === "completed"
  const distributors = [
    { name: "TuneCore", url: "https://www.tunecore.com/pricing", note: "Annual unlimited plans and pay-per-release options." },
    { name: "CD Baby", url: "https://cdbaby.com/music-distribution/", note: "One-time pricing per single or album." },
    { name: "Ditto Music", url: "https://dittomusic.com/en/pricing", note: "Annual distribution plans for independent artists and labels." },
    { name: "LANDR", url: "https://www.landr.com/digital-distribution", note: "Distribution alongside mastering and collaboration tools." },
  ]

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-md">
      <div className="flex min-h-screen items-stretch justify-center p-0 sm:p-4 lg:p-8">
        <section className="flex h-screen w-full max-w-4xl flex-col overflow-hidden border-white/12 bg-[#090D18] shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:h-[min(92vh,900px)] sm:rounded-2xl sm:border">
          <header className="flex items-start justify-between gap-4 border-b border-white/10 bg-gradient-to-r from-[color:var(--release-primary)]/20 via-slate-950 to-[color:var(--release-accent)]/16 px-5 py-5 sm:px-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--release-accent)]">Release Task</p>
              <h2 className="mt-1 text-2xl font-semibold text-white">Submit to Distributor</h2>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white">
              Close
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5">
              <h3 className="text-lg font-semibold text-white">What does a music distributor do?</h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                A digital music distributor delivers your audio, artwork, release metadata, and identifiers to services such as Spotify, Apple Music, YouTube Music, Amazon Music, Deezer, and TIDAL. It also collects the recording royalties those services report and makes them available through your distributor account.
              </p>
              <p className="mt-3 text-sm leading-6 text-slate-400">
                Upload early enough for store review, artist-profile matching, and playlist pitching. Distribution is separate from music publishing administration and performing-rights registration.
              </p>
            </section>

            <section className="overflow-hidden rounded-2xl border border-[var(--release-accent)]/35 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--release-primary)_26%,#020617),color-mix(in_srgb,var(--release-secondary)_20%,#020617),#020617)] p-6 shadow-[0_22px_60px_color-mix(in_srgb,var(--release-accent)_12%,transparent)]">
              <span className="rounded-full border border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--release-accent)]">ReleaseBud recommendation</span>
              <h3 className="mt-4 text-2xl font-semibold text-white">DistroKid</h3>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200">
                Our straightforward pick for independent artists who want simple setup, unlimited song and album uploads, broad store coverage, royalty splits, and useful release tools for one annual subscription.
              </p>
              <div className="mt-5 rounded-xl border border-white/12 bg-black/20 p-4">
                <p className="text-lg font-semibold text-white">Get 7% off with this referral link</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  Based on the current $24.99 Musician plan, the discounted first-year price is approximately <span className="font-semibold text-white">$23.24 for unlimited releases</span>. Taxes, currency conversion, eligibility, renewal pricing, and optional extras may change the final amount.
                </p>
              </div>
              <a
                href="https://distrokid.com/vip/seven/3945190"
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-[var(--release-accent)] px-6 py-4 text-base font-bold text-slate-950 shadow-[0_14px_35px_color-mix(in_srgb,var(--release-accent)_25%,transparent)] transition hover:brightness-110 sm:w-auto"
              >
                Sign Up with DistroKid — Save 7%
              </a>
              <p className="mt-3 text-xs leading-5 text-slate-500">Referral disclosure: ReleaseBud may receive a benefit if you sign up through this link.</p>
            </section>

            <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5">
              <h3 className="text-lg font-semibold text-white">Other distributors to compare</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {distributors.map((distributor) => (
                  <a
                    key={distributor.name}
                    href={distributor.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-white/12 bg-white/[0.035] p-4 transition hover:border-white/25 hover:bg-white/[0.06]"
                  >
                    <span className="text-sm font-semibold text-white">{distributor.name} ↗</span>
                    <p className="mt-2 text-xs leading-5 text-slate-400">{distributor.note}</p>
                  </a>
                ))}
              </div>
            </section>
          </div>

          <footer className="flex flex-col gap-3 border-t border-white/10 bg-slate-950/85 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-400">Compare current fees and terms before choosing a distributor.</p>
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">Close</button>
              <button
                type="button"
                onClick={onMarkComplete}
                disabled={updating}
                className="rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {updating ? "Updating…" : completed ? "Completed" : "Mark Complete"}
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}

function StatusPanel({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "error" | "success" }) {
  const toneClass = tone === "error"
    ? "border-red-400/30 bg-red-500/10 text-red-200"
    : tone === "success"
      ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
      : "border-white/12 bg-white/[0.04] text-slate-300"

  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${toneClass}`}>{children}</div>
}

function CompactPanel({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-4 shadow-[0_18px_50px_rgba(0,0,0,0.22)]">
      <div className="text-sm font-semibold uppercase tracking-[0.14em] text-white">{title}</div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

function CompactText({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-1 rounded-xl border border-white/10 bg-white/[0.035] p-3 text-sm leading-6 text-slate-200">{value || "—"}</p>
    </div>
  )
}

function CompactCopyBlock({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
        <button
          type="button"
          onClick={onCopy}
          disabled={!value}
          className="rounded-md border border-white/12 px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="mt-2 whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.035] p-3 text-sm leading-6 text-slate-200">
        {value || "—"}
      </div>
    </div>
  )
}

function EmptyCompactValue() {
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.035] p-3 text-sm leading-6 text-slate-400">
      —
    </li>
  )
}

function EditableField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)]"
        placeholder="Not analyzed yet"
      />
    </label>
  )
}

function CopyableTextarea({
  label,
  value,
  copied,
  onCopy,
  onChange,
  readOnly = false,
  minRows = 2,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: () => void
  onChange?: (value: string) => void
  readOnly?: boolean
  minRows?: number
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</span>
        <button
          type="button"
          onClick={onCopy}
          disabled={!value}
          className="rounded-md border border-white/12 px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </span>
      <textarea
        value={value}
        readOnly={readOnly}
        rows={minRows}
        onChange={(event) => onChange?.(event.target.value)}
        className="mt-2 w-full resize-y rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-[var(--release-accent)] read-only:text-slate-300"
        placeholder="Not analyzed yet"
      />
    </label>
  )
}

function ReleaseTimeline({
  releaseId,
  tasks,
  loading,
  errorMessage,
  actionMessage,
  updatingTaskId,
  audioAvailable,
  cyaniteJob,
  cyaniteJobLoading,
  onStartAnalysis,
  onTaskToggle,
  onTaskCheckboxToggle,
}: {
  releaseId: string
  tasks: ReleaseTask[]
  loading: boolean
  errorMessage: string
  actionMessage: string
  updatingTaskId: string | null
  audioAvailable: boolean
  cyaniteJob: CyaniteAnalysisJob | null
  cyaniteJobLoading: boolean
  onStartAnalysis: (task: ReleaseTask) => void
  onTaskToggle: (task: ReleaseTask) => void
  onTaskCheckboxToggle: (task: ReleaseTask) => void
}) {
  const timelineItems = useMemo(() => buildTimelineItems(tasks), [tasks])
  const taskByCode = useMemo(() => buildTaskCodeMap(tasks), [tasks])
  const socialContentDisplayOverrides = useMemo(() => getSocialContentDisplayOverrides(tasks), [tasks])
  const hasAutoScrolledRef = useRef(false)
  const nextAvailableTask = useMemo(() => getNextAvailableTimelineTask(tasks, taskByCode), [tasks, taskByCode])
  const shouldScrollToNextTask = tasks.some((task) => task.status === "completed") && Boolean(nextAvailableTask)
  const nextAvailableTaskRowKey = shouldScrollToNextTask && nextAvailableTask
    ? timelineItems.find((item) => item.type === "task-row" && (item.leftTask?.id === nextAvailableTask.id || item.rightTask?.id === nextAvailableTask.id))?.key ?? null
    : null
  const nextAvailableTaskRowRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (loading || errorMessage || hasAutoScrolledRef.current) return

    const showFromTopKey = `release-project-show-top:${releaseId}`
    if (sessionStorage.getItem(showFromTopKey) === "true") {
      sessionStorage.removeItem(showFromTopKey)
      hasAutoScrolledRef.current = true
      window.scrollTo({ top: 0, behavior: "auto" })
      return
    }

    if (!nextAvailableTaskRowKey) return

    hasAutoScrolledRef.current = true
    const timer = window.setTimeout(() => {
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      nextAvailableTaskRowRef.current?.scrollIntoView({
        block: "center",
        behavior: prefersReducedMotion ? "auto" : "smooth",
      })
    }, 180)

    return () => window.clearTimeout(timer)
  }, [errorMessage, loading, nextAvailableTaskRowKey, releaseId])

  return (
    <section className="relative mx-auto mt-10 min-h-[760px] max-w-5xl pb-16">
      <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-white/25 to-transparent" />
      <div className="absolute left-1/2 top-0 h-full w-8 -translate-x-1/2 bg-[radial-gradient(circle,color-mix(in_srgb,var(--release-primary)_18%,transparent)_0%,transparent_65%)] opacity-60" />

      <div className="relative pt-4">
        {loading && (
          <div className="mx-auto max-w-md rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-center text-sm text-slate-300">
            Loading timeline tasks...
          </div>
        )}

        {!loading && errorMessage && (
          <div className="mx-auto max-w-md rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-center text-sm text-red-200">
            {errorMessage}
          </div>
        )}

        {!loading && !errorMessage && actionMessage && (
          <div className="mx-auto mb-6 max-w-md rounded-xl border border-[var(--release-accent)]/30 bg-[color:var(--release-accent)]/10 px-4 py-3 text-center text-sm text-slate-100">
            {actionMessage}
          </div>
        )}

        {!loading && !errorMessage && timelineItems.length === 0 && (
          <div className="mx-auto max-w-md rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-center text-sm text-slate-300">
            No timeline tasks yet.
          </div>
        )}

        {!loading && !errorMessage && timelineItems.length > 0 && (
          <div className="space-y-8">
            {timelineItems.map((item) => (
              item.type === "milestone" ? (
                <div key={item.key} className="relative grid grid-cols-[minmax(0,1fr)_128px_minmax(0,1fr)] items-center gap-3 sm:gap-6">
                  <div className="col-start-2 flex justify-center">
                    <TimelineMilestoneMarker
                      milestoneNumber={item.milestoneNumber}
                      milestoneName={item.milestoneName}
                    />
                  </div>
                </div>
              ) : (
                <div key={item.key} ref={item.key === nextAvailableTaskRowKey ? nextAvailableTaskRowRef : null} className="scroll-mt-36">
                  <TimelineTaskRow
                    item={item}
                    taskByCode={taskByCode}
                    displayOverrides={socialContentDisplayOverrides}
                    updatingTaskId={updatingTaskId}
                    nextAvailableTaskId={shouldScrollToNextTask && nextAvailableTask ? nextAvailableTask.id : null}
                    audioAvailable={audioAvailable}
                    cyaniteJob={cyaniteJob}
                    cyaniteJobLoading={cyaniteJobLoading}
                    onStartAnalysis={onStartAnalysis}
                    onTaskToggle={onTaskToggle}
                    onTaskCheckboxToggle={onTaskCheckboxToggle}
                  />
                </div>
              )
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function TimelineTaskRow({
  item,
  taskByCode,
  displayOverrides,
  updatingTaskId,
  nextAvailableTaskId,
  audioAvailable,
  cyaniteJob,
  cyaniteJobLoading,
  onStartAnalysis,
  onTaskToggle,
  onTaskCheckboxToggle,
}: {
  item: Extract<TimelineItem, { type: "task-row" }>
  taskByCode: Map<string, ReleaseTask>
  displayOverrides: Map<string, SocialContentDisplayOverride>
  updatingTaskId: string | null
  nextAvailableTaskId: string | null
  audioAvailable: boolean
  cyaniteJob: CyaniteAnalysisJob | null
  cyaniteJobLoading: boolean
  onStartAnalysis: (task: ReleaseTask) => void
  onTaskToggle: (task: ReleaseTask) => void
  onTaskCheckboxToggle: (task: ReleaseTask) => void
}) {
  const { leftTask, rightTask, leftDate, rightDate } = item
  const leftDependency = leftTask ? getTaskDependencyState(leftTask, taskByCode) : null
  const rightDependency = rightTask ? getTaskDependencyState(rightTask, taskByCode) : null
  const leftDisplayOverride = leftTask ? displayOverrides.get(leftTask.id) ?? null : null
  const rightDisplayOverride = rightTask ? displayOverrides.get(rightTask.id) ?? null : null

  return (
    <div className="relative grid min-h-28 grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] items-start gap-3 sm:gap-6">
      <div className="hidden sm:col-start-1 sm:block">
        {leftTask && (
          <ReleaseTaskCard
            task={leftTask}
            displayTitle={leftDisplayOverride?.title}
            displayDescription={leftDisplayOverride?.description}
            updating={updatingTaskId === leftTask.id}
            lockedByDependency={leftDependency?.locked ?? false}
            dependencyTitle={leftDependency?.dependencyTitle ?? null}
            isNextAvailable={nextAvailableTaskId === leftTask.id}
            audioAvailable={audioAvailable}
            cyaniteJob={cyaniteJob}
            cyaniteJobLoading={cyaniteJobLoading}
            onStartAnalysis={() => onStartAnalysis(leftTask)}
            onToggle={() => onTaskToggle(leftTask)}
            onCheckboxToggle={() => onTaskCheckboxToggle(leftTask)}
          />
        )}
      </div>

      <div className="col-start-2 hidden flex-col items-center gap-3 pt-1 sm:flex">
        <div className="h-2 w-2 rounded-full bg-white/25" />
        {leftDate && <TimelineDateMarker date={leftDate} />}
        {rightDate && rightDate !== leftDate && <TimelineDateMarker date={rightDate} />}
      </div>

      <div className="hidden sm:col-start-3 sm:block">
        {rightTask && (
          <ReleaseTaskCard
            task={rightTask}
            displayTitle={rightDisplayOverride?.title}
            displayDescription={rightDisplayOverride?.description}
            updating={updatingTaskId === rightTask.id}
            lockedByDependency={rightDependency?.locked ?? false}
            dependencyTitle={rightDependency?.dependencyTitle ?? null}
            isNextAvailable={nextAvailableTaskId === rightTask.id}
            audioAvailable={audioAvailable}
            cyaniteJob={cyaniteJob}
            cyaniteJobLoading={cyaniteJobLoading}
            onStartAnalysis={() => onStartAnalysis(rightTask)}
            onToggle={() => onTaskToggle(rightTask)}
            onCheckboxToggle={() => onTaskCheckboxToggle(rightTask)}
          />
        )}
      </div>

      <div className="col-span-3 space-y-3 sm:hidden">
        {leftTask && (
          <>
            {leftDate && <div className="flex justify-center"><TimelineDateMarker date={leftDate} /></div>}
            <ReleaseTaskCard
              task={leftTask}
              displayTitle={leftDisplayOverride?.title}
              displayDescription={leftDisplayOverride?.description}
              updating={updatingTaskId === leftTask.id}
              lockedByDependency={leftDependency?.locked ?? false}
              dependencyTitle={leftDependency?.dependencyTitle ?? null}
              isNextAvailable={nextAvailableTaskId === leftTask.id}
              audioAvailable={audioAvailable}
              cyaniteJob={cyaniteJob}
              cyaniteJobLoading={cyaniteJobLoading}
              onStartAnalysis={() => onStartAnalysis(leftTask)}
              onToggle={() => onTaskToggle(leftTask)}
              onCheckboxToggle={() => onTaskCheckboxToggle(leftTask)}
            />
          </>
        )}
        {rightTask && (
          <>
            {rightDate && <div className="flex justify-center"><TimelineDateMarker date={rightDate} /></div>}
            <ReleaseTaskCard
              task={rightTask}
              displayTitle={rightDisplayOverride?.title}
              displayDescription={rightDisplayOverride?.description}
              updating={updatingTaskId === rightTask.id}
              lockedByDependency={rightDependency?.locked ?? false}
              dependencyTitle={rightDependency?.dependencyTitle ?? null}
              isNextAvailable={nextAvailableTaskId === rightTask.id}
              audioAvailable={audioAvailable}
              cyaniteJob={cyaniteJob}
              cyaniteJobLoading={cyaniteJobLoading}
              onStartAnalysis={() => onStartAnalysis(rightTask)}
              onToggle={() => onTaskToggle(rightTask)}
              onCheckboxToggle={() => onTaskCheckboxToggle(rightTask)}
            />
          </>
        )}
      </div>
    </div>
  )
}

function TimelineMilestoneMarker({
  milestoneNumber,
  milestoneName,
}: {
  milestoneNumber: number | null
  milestoneName: string | null
}) {
  const label = milestoneNumber
    ? `${milestoneNumber}. ${milestoneName || "Release Tasks"}`
    : milestoneName || "Release Tasks"
  const isReleaseDayMilestone = milestoneNumber === 6 || (milestoneName ?? "").toLowerCase().includes("release day")

  if (isReleaseDayMilestone) {
    return (
      <div className="relative isolate flex h-32 w-32 items-center justify-center rounded-full bg-[conic-gradient(from_130deg,#ff3d81,#ffb703,#00f5ff,#a855f7,#ff3d81)] p-[3px] shadow-[0_24px_70px_rgba(255,61,129,0.42),0_0_55px_rgba(255,183,3,0.42),0_0_95px_rgba(0,245,255,0.28)] before:absolute before:inset-[-14px] before:-z-10 before:rounded-full before:bg-[conic-gradient(from_130deg,rgba(255,61,129,0.0),rgba(255,61,129,0.55),rgba(255,183,3,0.6),rgba(0,245,255,0.5),rgba(255,61,129,0.0))] before:blur-xl">
        <div className="flex h-full w-full items-center justify-center rounded-full border border-[var(--release-accent)]/80 bg-black px-4 text-center text-sm font-black leading-tight text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),0_0_28px_color-mix(in_srgb,var(--release-accent)_28%,transparent)]">
          <span className="drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">{label}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-28 w-28 items-center justify-center rounded-full border border-[var(--release-accent)]/70 bg-slate-950 px-3 text-center text-sm font-semibold leading-tight text-white shadow-[0_18px_45px_rgba(0,0,0,0.38),0_0_28px_color-mix(in_srgb,var(--release-accent)_22%,transparent)]">
      {label}
    </div>
  )
}

function TimelineDateMarker({ date }: { date: string }) {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-slate-950 px-2 text-center text-[11px] font-semibold leading-tight text-slate-100 shadow-[0_12px_30px_rgba(0,0,0,0.32)]">
      {formatTimelineCompletionDate(date)}
    </div>
  )
}

function isReviewSongAnalysisTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return task.task_code === "review_song_analysis" ||
    task.task_code === "review_track_analysis" ||
    (normalizedTitle.includes("review") && normalizedTitle.includes("analysis"))
}

function isRetrieveTrackDataTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return task.task_code === "retrieve_track_data" ||
    (normalizedTitle.includes("retrieve") && normalizedTitle.includes("data"))
}

function isTrackStoryTask(task: ReleaseTask): boolean {
  return task.task_code === TRACK_STORY_TASK_CODE
}

function isSongDescriptionTask(task: ReleaseTask): boolean {
  return task.task_code === SONG_DESCRIPTION_TASK_CODE
}

function isAudienceProfileTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? AUDIENCE_PROFILE_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("audience") && normalizedTitle.includes("profile"))
  )
}

function isPlaylistPitchingTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? PLAYLIST_PITCHING_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("spotify") && normalizedTitle.includes("editorial") && normalizedTitle.includes("pitch")) ||
    (normalizedTitle.includes("playlist") && normalizedTitle.includes("pitch"))
  )
}

function isAlbumArtTask(task: ReleaseTask): boolean {
  return task.task_code === ALBUM_ART_TASK_CODE
}

function isBannersTask(task: ReleaseTask): boolean {
  return task.task_code === BANNERS_TASK_CODE
}

function isSpotifyCanvasTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? SPOTIFY_CANVAS_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("spotify") && normalizedTitle.includes("canvas"))
  )
}

function isSubmitToDistributorTask(task: ReleaseTask): boolean {
  const text = `${task.task_code ?? ""} ${task.title}`.toLowerCase().replace(/[_-]+/g, " ")
  return text.includes("distributor") && (text.includes("submit") || text.includes("distribution"))
}

function isSocialContentIdeasTask(task: ReleaseTask): boolean {
  const normalizedTitle = task.title.toLowerCase()

  return (
    (task.task_code ? SOCIAL_CONTENT_IDEAS_TASK_CODES.includes(task.task_code) : false) ||
    (normalizedTitle.includes("social") && normalizedTitle.includes("content") && normalizedTitle.includes("idea"))
  )
}

function isSocialPublishingTask(task: ReleaseTask): boolean {
  return Boolean(task.task_code && SOCIAL_PUBLISHING_TASK_CODES.includes(task.task_code))
}

function isSocialContentCreationTask(task: ReleaseTask): boolean {
  if (isSocialContentIdeasTask(task)) return false
  if (task.status === "completed") return false
  if (task.task_type && task.task_type !== "manual") return false

  const normalizedPool = normalizeSocialContentPool(task.content_pool_type)
  if (!normalizedPool) return false

  if (
    isAudienceProfileTask(task) ||
    isPlaylistPitchingTask(task) ||
    isTrackStoryTask(task) ||
    isSongDescriptionTask(task) ||
    isAlbumArtTask(task) ||
    isBannersTask(task) ||
    isSpotifyCanvasTask(task) ||
    isSubmitToDistributorTask(task) ||
    isReviewSongAnalysisTask(task)
  ) {
    return false
  }

  const text = `${task.task_code ?? ""} ${task.title} ${task.description ?? ""} ${task.content_pool_type ?? ""}`.toLowerCase()
  const helperCue = [
    "idea",
    "plan",
    "strategy",
    "profile",
    "playlist",
    "pitch",
    "album art",
    "banner",
    "canvas",
    "song description",
    "track story",
    "distributor",
    "analysis",
    "analyze",
  ].some((cue) => text.includes(cue))

  return !helperCue
}

function normalizeSocialContentPool(value: string | null | undefined): SocialContentPhase | null {
  const normalized = (value ?? "").toLowerCase().replace(/[\s-]+/g, "_")
  if (normalized === "prerelease" || normalized === "pre_release") return "pre_release"
  if (normalized === "release_day") return "release_day"
  if (normalized === "postrelease" || normalized === "post_release") return "post_release"
  return null
}

function getFutureSocialContentTasks(tasks: ReleaseTask[], planningTask: ReleaseTask): ReleaseTask[] {
  const planningTime = parseTimelineDate(planningTask.due_date)?.getTime() ?? Number.NEGATIVE_INFINITY

  return tasks
    .filter((task) => task.id !== planningTask.id)
    .filter(isSocialContentCreationTask)
    .filter((task) => (parseTimelineDate(task.due_date)?.getTime() ?? planningTime) >= planningTime)
    .sort((a, b) => {
      const dateA = parseTimelineDate(a.due_date)?.getTime() ?? 0
      const dateB = parseTimelineDate(b.due_date)?.getTime() ?? 0
      return dateA - dateB || a.sort_order - b.sort_order
    })
}

function parseTimelineDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

function buildSocialContentIdeasState(task: ReleaseTask, futureTasks: ReleaseTask[], release: ReleaseProject): SocialContentIdeasState {
  const savedState = parseSocialContentIdeasState(task.ai_output)
  const phases = futureTasks.map((futureTask) => inferSocialContentPhase(futureTask, release))
  const phaseTotals = phases.reduce<Record<SocialContentPhase, number>>((totals, phase) => {
    totals[phase] += 1
    return totals
  }, {
    pre_release: 0,
    release_day: 0,
    post_release: 0,
  })
  const phaseCounts: Record<SocialContentPhase, number> = {
    pre_release: 0,
    release_day: 0,
    post_release: 0,
  }

  return {
    version: 1,
    items: futureTasks.map((futureTask, index) => {
      const savedItem = savedState.items.find((item) => item.timeline_task_id === futureTask.id)
      const phase = phases[index]
      phaseCounts[phase] += 1
      const phaseIndex = phaseCounts[phase]
      const phaseTotal = phaseTotals[phase]

      return {
        slot: index + 1,
        timeline_task_id: futureTask.id,
        timeline_task_title: futureTask.title,
        sectionTitle: buildSocialSectionTitle(phase, phaseIndex, phaseTotal),
        phase,
        purpose: inferSocialContentPurpose(phase, phaseIndex, phaseTotal),
        selectedType: savedItem?.selectedType ?? null,
        selectedOptionIndex: savedItem?.selectedOptionIndex ?? null,
        customText: savedItem?.customText ?? "",
        options: normalizeSocialOptions(savedItem?.options),
      }
    }),
  }
}

function emptySocialPublishingOutput(): SocialPublishingOutput {
  return {
    creativeBrief: {
      goal: "",
      format: "",
      hook: "",
      audienceAngle: "",
      emotion: "",
      cta: "",
    },
    script: {
      sceneSuggestions: "",
      caption: "",
      onScreenText: "",
      voiceover: "",
      hashtags: [],
      postingNotes: "",
    },
    visualDirection: {
      assetRecommendation: "",
      composition: "",
      textPlacement: "",
      style: "",
      colors: "",
      ideogramPromptDraft: "",
    },
    mockupVersion: null,
    mockupFormat: null,
    mockupPrompts: [],
    mockups: [],
  }
}

function getSocialPublishingContentLabel(taskCode: string | null | undefined): string {
  switch (taskCode) {
    case "content_1":
      return "Content piece #1"
    case "content_2":
      return "Content piece #2"
    case "content_3":
      return "Content piece #3"
    case "content_4":
      return "Content piece #4"
    case "content_5":
      return "Content piece #5"
    case "content_6":
      return "Content piece #6"
    case "release_content":
      return "Release day content"
    case "post_release_1":
      return "Post-release content #1"
    case "post_release_2":
      return "Post-release content #2"
    case "post_release_3":
      return "Post-release content #3"
    default:
      return "Social content"
  }
}

function splitSocialPublishingLines(value: string): string[] {
  return value
    .replace(/\s+(?=(?:\d+\s*[–-]\s*\d+\s*s|\d+:\d{2}\s*[–-]\s*\d+:\d{2}|(?:scene|shot)\s+\d+)\s*:)/gi, "\n")
    .replace(/\s+(?=\d+[\).]\s+\S)/g, "\n")
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[\).])\s*/, "").trim())
    .filter(Boolean)
}

function parseSocialPublishingUserInput(
  value: string | null,
  selectedIdea: SocialPublishingUserInput["selectedIdea"],
  task: ReleaseTask
): SocialPublishingUserInput {
  try {
    const parsed = value ? JSON.parse(value) : null
    if (isRecord(parsed) && parsed.source === "social_publishing_modal") {
      return {
        source: "social_publishing_modal",
        selectedIdea: normalizeSocialPublishingSelectedIdea(parsed.selectedIdea, selectedIdea),
        userNotes: typeof parsed.userNotes === "string" ? parsed.userNotes : "",
        preferredFormat: typeof parsed.preferredFormat === "string" ? parsed.preferredFormat : "auto",
      }
    }
  } catch {
    // Fall back below.
  }

  return {
    source: "social_publishing_modal",
    selectedIdea: selectedIdea.title ? selectedIdea : {
      title: task.title,
      description: task.description ?? "",
      contentType: "",
      goal: "",
    },
    userNotes: "",
    preferredFormat: "auto",
  }
}

function parseSocialPublishingOutput(value: string | null): SocialPublishingOutput {
  try {
    const parsed = value ? JSON.parse(value) : null
    if (!isRecord(parsed)) return emptySocialPublishingOutput()

    return {
      creativeBrief: {
        goal: getRecordString(parsed.creativeBrief, "goal"),
        format: getRecordString(parsed.creativeBrief, "format"),
        hook: getRecordString(parsed.creativeBrief, "hook"),
        audienceAngle: getRecordString(parsed.creativeBrief, "audienceAngle"),
        emotion: getRecordString(parsed.creativeBrief, "emotion"),
        cta: getRecordString(parsed.creativeBrief, "cta"),
      },
      script: {
        sceneSuggestions: getRecordString(parsed.script, "sceneSuggestions"),
        caption: getRecordString(parsed.script, "caption"),
        onScreenText: getRecordString(parsed.script, "onScreenText"),
        voiceover: getRecordString(parsed.script, "voiceover"),
        hashtags: isRecord(parsed.script) && Array.isArray(parsed.script.hashtags)
          ? parsed.script.hashtags.filter((tag): tag is string => typeof tag === "string")
          : [],
        postingNotes: getRecordString(parsed.script, "postingNotes"),
      },
      visualDirection: {
        assetRecommendation: getRecordString(parsed.visualDirection, "assetRecommendation"),
        composition: getRecordString(parsed.visualDirection, "composition"),
        textPlacement: getRecordString(parsed.visualDirection, "textPlacement"),
        style: getRecordString(parsed.visualDirection, "style"),
        colors: getRecordString(parsed.visualDirection, "colors"),
        ideogramPromptDraft: getRecordString(parsed.visualDirection, "ideogramPromptDraft"),
      },
      mockupVersion: typeof parsed.mockupVersion === "number" ? parsed.mockupVersion : null,
      mockupFormat: parsed.mockupFormat === "post" || parsed.mockupFormat === "reel" ? parsed.mockupFormat : null,
      mockupPrompts: Array.isArray(parsed.mockupPrompts)
        ? parsed.mockupPrompts.flatMap((prompt): SocialPublishingMockupPrompt[] => normalizeSocialPublishingMockupPrompt(prompt))
        : [],
      mockups: Array.isArray(parsed.mockups)
        ? parsed.mockups.flatMap((mockup): SocialPublishingMockup[] => normalizeSocialPublishingMockup(mockup))
        : [],
    }
  } catch {
    return emptySocialPublishingOutput()
  }
}

function normalizeSocialPublishingMockupPrompt(value: unknown): SocialPublishingMockupPrompt[] {
  if (!isRecord(value)) return []
  const type = typeof value.type === "string" && ["opening", "middle", "closing", "option_1", "option_2", "option_3"].includes(value.type)
    ? value.type as SocialPublishingMockupPrompt["type"]
    : null
  const prompt = typeof value.prompt === "string" ? value.prompt : ""
  if (!type || !prompt) return []

  return [{
    type,
    sourceScene: typeof value.sourceScene === "string" ? value.sourceScene : "",
    prompt,
    includeText: typeof value.includeText === "boolean" ? value.includeText : false,
    textOverlay: typeof value.textOverlay === "string" ? value.textOverlay : null,
    assetReference: typeof value.assetReference === "string" ? value.assetReference : null,
  }]
}

function normalizeSocialPublishingMockup(value: unknown): SocialPublishingMockup[] {
  if (!isRecord(value)) return []
  const previewType = value.previewType === "post" || value.previewType === "reel" ? value.previewType : "reel"
  const shotType = typeof value.shotType === "string" && ["opening", "middle", "closing"].includes(value.shotType)
    ? value.shotType as SocialPublishingMockup["shotType"]
    : undefined
  const optionNumber = typeof value.optionNumber === "number" ? value.optionNumber : undefined
  const imagePath = typeof value.imagePath === "string" ? value.imagePath : ""
  const imageUrl = typeof value.imageUrl === "string" ? value.imageUrl : ""

  if (!imagePath || !imageUrl) return []

  return [{
    id: typeof value.id === "string" ? value.id : `${shotType ?? optionNumber ?? previewType}-${imagePath}`,
    previewType,
    shotType,
    optionNumber,
    sceneSource: typeof value.sceneSource === "string" ? value.sceneSource : "",
    prompt: typeof value.prompt === "string" ? value.prompt : "",
    imagePath,
    imageUrl,
    createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
  }]
}

function normalizeSocialPublishingSelectedIdea(value: unknown, fallback: SocialPublishingUserInput["selectedIdea"]): SocialPublishingUserInput["selectedIdea"] {
  if (!isRecord(value)) return fallback
  return {
    title: typeof value.title === "string" ? value.title : fallback.title,
    description: typeof value.description === "string" ? value.description : fallback.description,
    contentType: typeof value.contentType === "string" ? value.contentType : fallback.contentType,
    goal: typeof value.goal === "string" ? value.goal : fallback.goal,
  }
}

function getRecordString(value: unknown, key: string): string {
  if (!isRecord(value)) return ""
  const recordValue = value[key]
  return typeof recordValue === "string" ? recordValue : ""
}

function getSocialPublishingSelectedIdea(tasks: ReleaseTask[], publishingTask: ReleaseTask): SocialPublishingUserInput["selectedIdea"] {
  const ideasTask = tasks.find((task) => isSocialContentIdeasTask(task) && task.status === "completed")
  if (!ideasTask?.ai_output?.trim()) {
    return {
      title: publishingTask.title,
      description: publishingTask.description ?? "",
      contentType: "",
      goal: "",
    }
  }

  const ideasState = parseSocialContentIdeasState(ideasTask.ai_output)
  const item = ideasState.items.find((stateItem) => stateItem.timeline_task_id === publishingTask.id)
  if (!item) {
    return {
      title: publishingTask.title,
      description: publishingTask.description ?? "",
      contentType: "",
      goal: "",
    }
  }

  if (item.selectedType === "generated" && typeof item.selectedOptionIndex === "number") {
    const selectedOption = item.options[item.selectedOptionIndex]
    if (selectedOption) {
      return {
        title: selectedOption.title,
        description: selectedOption.description || selectedOption.proposedScript,
        contentType: selectedOption.type,
        goal: item.purpose,
      }
    }
  }

  if (item.selectedType === "custom" && item.customText.trim()) {
    return {
      title: item.customText.trim(),
      description: "Custom social content idea selected.",
      contentType: "",
      goal: item.purpose,
    }
  }

  return {
    title: publishingTask.title,
    description: publishingTask.description ?? "",
    contentType: "",
    goal: item.purpose,
  }
}

function parseSocialContentIdeasState(value: string | null): SocialContentIdeasState {
  if (!value) return { version: 1, items: [] }

  try {
    const parsed = JSON.parse(value)
    if (!isRecord(parsed) || !Array.isArray(parsed.items)) return { version: 1, items: [] }

    return {
      version: 1,
      items: parsed.items.flatMap((item): SocialContentIdeaItem[] => {
        if (!isRecord(item)) return []
        const timelineTaskId = typeof item.timeline_task_id === "string" ? item.timeline_task_id : ""
        if (!timelineTaskId) return []

        return [{
          slot: typeof item.slot === "number" ? item.slot : 1,
          timeline_task_id: timelineTaskId,
          timeline_task_title: typeof item.timeline_task_title === "string" ? item.timeline_task_title : "",
          sectionTitle: typeof item.sectionTitle === "string" ? item.sectionTitle : "",
          phase: item.phase === "release_day" || item.phase === "post_release" ? item.phase : "pre_release",
          purpose: typeof item.purpose === "string" ? item.purpose : "",
          selectedType: item.selectedType === "generated" || item.selectedType === "custom" ? item.selectedType : null,
          selectedOptionIndex: typeof item.selectedOptionIndex === "number" ? item.selectedOptionIndex : null,
          customText: typeof item.customText === "string" ? item.customText : "",
          options: normalizeSocialOptions(item.options),
        }]
      }),
    }
  } catch {
    return { version: 1, items: [] }
  }
}

function normalizeSocialOptions(value: unknown): SocialContentOption[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((option): SocialContentOption[] => {
    if (!isRecord(option)) return []
    return [{
      sourceIdeaId: typeof option.sourceIdeaId === "string" ? option.sourceIdeaId : null,
      sourceIdeaTitle: typeof option.sourceIdeaTitle === "string" ? option.sourceIdeaTitle : "",
      type: typeof option.type === "string" ? option.type : "",
      title: typeof option.title === "string" ? option.title : "",
      description: typeof option.description === "string" ? option.description : "",
      proposedScript: typeof option.proposedScript === "string" ? option.proposedScript : "",
    }]
  }).slice(0, 3)
}

function replaceSocialOption(options: SocialContentOption[], optionIndex: number, option: SocialContentOption): SocialContentOption[] {
  const nextOptions = [...options]
  nextOptions[optionIndex] = option
  return nextOptions.slice(0, 3)
}

function getSocialContentDisplayOverrides(tasks: ReleaseTask[]): Map<string, SocialContentDisplayOverride> {
  const overrides = new Map<string, SocialContentDisplayOverride>()
  const completedIdeasTask = tasks.find((task) => isSocialContentIdeasTask(task) && task.status === "completed")

  if (!completedIdeasTask?.ai_output?.trim()) return overrides

  const state = parseSocialContentIdeasState(completedIdeasTask.ai_output)

  state.items.forEach((item) => {
    if (!item.timeline_task_id) return

    if (item.selectedType === "generated") {
      if (typeof item.selectedOptionIndex !== "number") return
      const selectedOption = item.options[item.selectedOptionIndex]
      if (!selectedOption?.title?.trim()) return

      overrides.set(item.timeline_task_id, {
        title: selectedOption.title.trim(),
        description: selectedOption.description?.trim() || null,
      })
      return
    }

    if (item.selectedType === "custom") {
      const customTitle = item.customText.trim()
      if (!customTitle) return

      overrides.set(item.timeline_task_id, {
        title: customTitle,
        description: "Custom social content idea selected.",
      })
    }
  })

  return overrides
}

function inferSocialContentPhase(task: ReleaseTask, release: ReleaseProject): SocialContentPhase {
  const poolPhase = normalizeSocialContentPool(task.content_pool_type)
  if (poolPhase) return poolPhase

  const releaseDate = parseTimelineDate(release.release_date)
  const dueDate = parseTimelineDate(task.due_date)

  if (releaseDate && dueDate) {
    const daysFromRelease = Math.round((dueDate.getTime() - releaseDate.getTime()) / (24 * 60 * 60 * 1000))
    if (daysFromRelease < 0) return "pre_release"
    if (daysFromRelease === 0) return "release_day"
    return "post_release"
  }

  const text = `${task.task_code ?? ""} ${task.title} ${task.description ?? ""}`.toLowerCase()
  if (text.includes("release day") || text.includes("release-day")) return "release_day"
  if (text.includes("post")) return "post_release"
  return "pre_release"
}

function buildSocialSectionTitle(phase: SocialContentPhase, index: number, total: number): string {
  if (phase === "pre_release") return `Pre-release content #${index}`
  if (phase === "post_release") return `Post-release content #${index}`
  return total > 1 ? `Release-day content #${index}` : "Release-day content"
}

function inferSocialContentPurpose(phase: SocialContentPhase, index: number, total: number): string {
  if (phase === "release_day") {
    return index <= 1 ? "Release announcement" : "Release-day reminder / listen now"
  }

  if (phase === "post_release") {
    return pickCompressedCampaignPurpose([
      "Audience reaction / engagement",
      "Meaning / lyrics / behind-the-release reminder",
      "Social proof / final reminder",
    ], index, total)
  }

  if (total === 2) {
    return index === 1 ? "Awareness / curiosity" : "Snippet / teaser or countdown / call to pre-save"
  }

  if (total === 3) {
    return [
      "Awareness / curiosity",
      "Storytelling / behind the song",
      "Countdown / call to pre-save",
    ][index - 1] ?? "Awareness / curiosity"
  }

  return pickCompressedCampaignPurpose([
    "Awareness / curiosity",
    "Artist/release mood introduction",
    "Storytelling / behind the song",
    "Snippet / teaser",
    "Visual identity / album art / aesthetic teaser",
    "Countdown / call to pre-save",
  ], index, total)
}

function pickCompressedCampaignPurpose(purposes: string[], index: number, total: number): string {
  if (purposes.length === 0) return "Social content idea"
  if (total <= 1) return purposes[0]

  const purposeIndex = Math.round(((index - 1) / Math.max(1, total - 1)) * (purposes.length - 1))
  return purposes[Math.min(purposes.length - 1, Math.max(0, purposeIndex))]
}

function isReopenableTask(task: ReleaseTask): boolean {
  return isTrackStoryTask(task) ||
    isSongDescriptionTask(task) ||
    isAudienceProfileTask(task) ||
    isPlaylistPitchingTask(task) ||
    isAlbumArtTask(task) ||
    isBannersTask(task) ||
    isSpotifyCanvasTask(task) ||
    isSocialContentIdeasTask(task) ||
    isReviewSongAnalysisTask(task)
}

function getTaskIcon(iconName: string | null | undefined, completed: boolean): ReactNode {
  if (iconName && iconName in TASK_ICON_MAP) {
    return TASK_ICON_MAP[iconName]
  }

  return completed ? COMPLETED_TASK_ICON : DEFAULT_TASK_ICON
}

function ReleaseTaskCard({
  task,
  displayTitle,
  displayDescription,
  updating,
  lockedByDependency = false,
  dependencyTitle,
  isNextAvailable = false,
  audioAvailable,
  cyaniteJob,
  cyaniteJobLoading,
  onStartAnalysis,
  onToggle,
  onCheckboxToggle,
}: {
  task: ReleaseTask
  displayTitle?: string | null
  displayDescription?: string | null
  updating: boolean
  lockedByDependency?: boolean
  dependencyTitle?: string | null
  isNextAvailable?: boolean
  audioAvailable: boolean
  cyaniteJob: CyaniteAnalysisJob | null
  cyaniteJobLoading: boolean
  onStartAnalysis: () => void
  onToggle: () => void
  onCheckboxToggle: () => void
}) {
  const completed = task.status === "completed"
  const automatic = task.task_type === "automatic"
  const triggered = task.task_type === "triggered"
  const reopenable = isReopenableTask(task)
  const locked = ((automatic && completed) || (isRetrieveTrackDataTask(task) && completed)) && !reopenable || lockedByDependency
  const clickable = !locked
  const title = displayTitle?.trim() || task.title
  const description = displayDescription === undefined ? task.description : displayDescription
  const trackDataTask = isRetrieveTrackDataTask(task)
  const analysisRunning = trackDataTask && (
    cyaniteJobLoading ||
    Boolean(cyaniteJob && ["uploading", "processing", "cyanite_received", "normalizing", "normalized"].includes(cyaniteJob.status))
  )
  const analysisFailed = trackDataTask && cyaniteJob?.status === "failed"
  const analysisComplete = trackDataTask && completed
  const canStartAnalysis = trackDataTask && audioAvailable && !completed && !analysisRunning && cyaniteJob?.status !== "completed"

  return (
    <div
      role="button"
      tabIndex={updating || locked ? -1 : 0}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ") && !updating && !locked) onToggle()
      }}
      aria-disabled={updating || locked}
      className={`w-full rounded-xl border p-4 text-left shadow-[0_16px_42px_rgba(0,0,0,0.28)] transition ${updating || locked ? "cursor-default" : "cursor-pointer"} ${
        isNextAvailable
          ? "border-[var(--release-accent)]/75 bg-[color:var(--release-accent)]/12 shadow-[0_18px_50px_color-mix(in_srgb,var(--release-accent)_20%,rgba(0,0,0,0.28))]"
          : triggered && !completed
          ? "border-[var(--release-accent)]/40 bg-[color:var(--release-accent)]/10 hover:border-[var(--release-accent)]/75"
          : "border-white/12 bg-slate-950/70 hover:border-white/25"
      } ${lockedByDependency ? "opacity-55 grayscale cursor-not-allowed hover:border-white/12" : ""} ${clickable && !updating ? "hover:-translate-y-0.5" : ""}`}
    >
      <div className="flex items-start gap-3">
        {isSubmitToDistributorTask(task) ? (
          <button
            type="button"
            aria-label={completed ? "Mark Submit to Distributor as not done" : "Mark Submit to Distributor complete"}
            aria-pressed={completed}
            disabled={updating || lockedByDependency}
            onClick={(event) => {
              event.stopPropagation()
              onCheckboxToggle()
            }}
            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs transition ${
              completed
                ? "border-emerald-300/60 bg-emerald-400/20 text-emerald-200"
                : lockedByDependency
                  ? "border-white/15 bg-white/[0.02] text-slate-600"
                  : "border-white/25 bg-white/[0.03] text-slate-400 hover:border-[var(--release-accent)] hover:text-white"
            }`}
          >
            {completed ? "✓" : ""}
          </button>
        ) : (
          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs ${
            completed
              ? "border-emerald-300/60 bg-emerald-400/20 text-emerald-200"
              : lockedByDependency
                ? "border-white/15 bg-white/[0.02] text-slate-600"
                : "border-white/25 bg-white/[0.03] text-slate-400"
          }`}>
            {completed ? "✓" : ""}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
              completed
                ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200"
                : "border-white/12 bg-white/[0.04] text-[var(--release-accent)]"
            }`}>
              {getTaskIcon(task.icon_name, completed)}
            </span>
            <h3 className="font-semibold text-white">{title}</h3>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${
              completed ? "border-emerald-300/30 text-emerald-200" : "border-white/15 text-slate-300"
            }`}>
              {completed ? "Done" : "Not Done"}
            </span>
            {triggered && !completed && (
              <span className="rounded-full border border-[var(--release-accent)]/30 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--release-accent)]">
                Trigger
              </span>
            )}
            {isNextAvailable && (
              <span className="rounded-full border border-[var(--release-accent)]/45 bg-[color:var(--release-accent)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--release-accent)]">
                Next
              </span>
            )}
          </div>
          {description && <p className="mt-2 text-sm leading-6 text-slate-300">{description}</p>}
          {trackDataTask && (
            <div className="mt-3 space-y-2" onClick={(event) => event.stopPropagation()}>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onStartAnalysis}
                  disabled={!canStartAnalysis}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--release-accent)]/45 bg-[color:var(--release-accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--release-accent)] transition hover:border-[var(--release-accent)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {analysisRunning && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {analysisRunning ? "Analysis running" : analysisFailed ? "Retry Analysis" : analysisComplete ? "Analysis complete" : "Start Analysis"}
                </button>
                {analysisRunning && (
                  <span className="text-xs text-slate-400">
                    {cyaniteJob?.status === "processing" || cyaniteJob?.status === "uploading"
                      ? "Waiting for Cyanite…"
                      : cyaniteJob?.status === "normalized"
                        ? "Finalizing Track Data…"
                        : "Normalizing Track Data…"}
                  </span>
                )}
                {!audioAvailable && !completed && <span className="text-xs text-slate-400">Upload an MP3 to enable analysis.</span>}
              </div>
              {analysisFailed && (
                <details className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold" title={cyaniteJob?.error_message ?? "Analysis failed"}>
                    <CircleAlert className="h-4 w-4" aria-hidden="true" />
                    Analysis failed — view details
                  </summary>
                  <p className="mt-2 leading-5">{cyaniteJob?.error_message ?? "Cyanite could not complete the analysis. You can retry."}</p>
                </details>
              )}
            </div>
          )}
          {lockedByDependency && dependencyTitle && (
            <p className="mt-2 text-xs font-semibold text-slate-400">
              Complete “{dependencyTitle}” first.
            </p>
          )}
          {updating && <p className="mt-2 text-xs text-slate-400">{triggered ? "Analyzing track..." : "Updating..."}</p>}
        </div>
      </div>
    </div>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7" fill="currentColor" aria-hidden="true">
      <path d="M8 5.6v12.8c0 .8.9 1.2 1.5.8l10-6.4c.6-.4.6-1.3 0-1.6l-10-6.4C8.9 4.4 8 4.8 8 5.6Z" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
      <path d="M7 5h3.5v14H7V5Zm6.5 0H17v14h-3.5V5Z" />
    </svg>
  )
}

function formatReleaseCalendarDate(value: string | null): { weekday: string; monthDay: string; year: string } | null {
  if (!value) return null

  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null

  return {
    weekday: new Intl.DateTimeFormat("en", { weekday: "long" }).format(date),
    monthDay: new Intl.DateTimeFormat("en", { month: "short", day: "2-digit" }).format(date),
    year: new Intl.DateTimeFormat("en", { year: "numeric" }).format(date),
  }
}

type TimelineItem =
  | {
      type: "milestone"
      key: string
      milestoneNumber: number | null
      milestoneName: string | null
    }
  | {
      type: "task-row"
      key: string
      leftTask: ReleaseTask | null
      rightTask: ReleaseTask | null
      leftDate: string | null
      rightDate: string | null
    }

function buildTaskCodeMap(tasks: ReleaseTask[]): Map<string, ReleaseTask> {
  const taskMap = new Map<string, ReleaseTask>()

  tasks.forEach((task) => {
    if (task.task_code) {
      taskMap.set(task.task_code, task)
    }
  })

  return taskMap
}

function getTaskDependencyState(task: ReleaseTask, taskByCode: Map<string, ReleaseTask>): { locked: boolean; dependencyTitle: string | null } {
  if (!task.depends_on_task_code) {
    return { locked: false, dependencyTitle: null }
  }

  const dependencyTask = taskByCode.get(task.depends_on_task_code)

  if (!dependencyTask) {
    return { locked: false, dependencyTitle: null }
  }

  return {
    locked: dependencyTask.status !== "completed",
    dependencyTitle: dependencyTask.title,
  }
}

function getNextAvailableTimelineTask(tasks: ReleaseTask[], taskByCode: Map<string, ReleaseTask>): ReleaseTask | null {
  return tasks.find((task) => {
    if (task.status === "completed") return false
    if (task.task_type === "automatic") return false
    return !getTaskDependencyState(task, taskByCode).locked
  }) ?? null
}

function buildTimelineItems(tasks: ReleaseTask[]): TimelineItem[] {
  const milestoneGroups = new Map<string, { milestoneNumber: number | null; milestoneName: string | null; tasks: { task: ReleaseTask; index: number }[] }>()

  tasks.forEach((task, index) => {
    const milestoneKey = `${task.milestone_number ?? "none"}-${task.milestone_name ?? "Release Tasks"}`
    const group = milestoneGroups.get(milestoneKey) ?? {
      milestoneNumber: task.milestone_number,
      milestoneName: task.milestone_name,
      tasks: [],
    }

    milestoneGroups.set(milestoneKey, {
      ...group,
      tasks: [...group.tasks, { task, index }],
    })
  })

  return Array.from(milestoneGroups.entries()).flatMap(([key, group]) => {
    const items: TimelineItem[] = [{
      type: "milestone",
      key: `milestone-${key}`,
      milestoneNumber: group.milestoneNumber,
      milestoneName: group.milestoneName,
    }]

    const taskGroupsByDate = group.tasks.reduce<{ dueDate: string; tasks: { task: ReleaseTask; index: number }[] }[]>((groups, task) => {
      const currentGroup = groups[groups.length - 1]

      if (currentGroup?.dueDate === task.task.due_date) {
        currentGroup.tasks.push(task)
        return groups
      }

      return [...groups, { dueDate: task.task.due_date, tasks: [task] }]
    }, [])

    let singleTaskRowCount = 0

    taskGroupsByDate.forEach((dateGroup, dateGroupIndex) => {
      for (let index = 0; index < dateGroup.tasks.length; index += 2) {
        const left = dateGroup.tasks[index] ?? null
        const right = dateGroup.tasks[index + 1] ?? null
        const lastRowForDate = index + 2 >= dateGroup.tasks.length
        const singleTaskRow = Boolean(left && !right)
        const singleTaskOnRight = singleTaskRow && singleTaskRowCount % 2 === 1
        const leftTask = singleTaskOnRight ? null : left
        const rightTask = singleTaskOnRight ? left : right
        const dateMarkerSide = lastRowForDate
          ? rightTask
            ? "right"
            : "left"
          : null

        if (singleTaskRow) {
          singleTaskRowCount += 1
        }

        items.push({
          type: "task-row",
          key: `tasks-${key}-${dateGroupIndex}-${index}`,
          leftTask: leftTask?.task ?? null,
          rightTask: rightTask?.task ?? null,
          leftDate: dateMarkerSide === "left" && leftTask ? leftTask.task.due_date : null,
          rightDate: dateMarkerSide === "right" && rightTask ? rightTask.task.due_date : null,
        })
      }
    })

    return items
  })
}

function formatTimelineCompletionDate(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return "?"

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(date)
}

function buildTrackAnalysisForm(analysis: TrackAnalysis | null) {
  return {
    bpm: analysis?.bpm ? String(analysis.bpm) : "",
    musical_key: analysis?.musical_key ?? "",
    energy_level: analysis?.energy_level ?? "",
    genre_tags: joinTags(analysis?.genre_tags),
    subgenre_tags: joinTags(analysis?.subgenre_tags),
    mood_tags: joinTags(analysis?.mood_tags),
    mood_advanced_tags: joinTags(analysis?.mood_advanced_tags),
    voice_presence_profile: analysis?.voice_presence_profile ?? "",
    predominant_voice_gender: analysis?.predominant_voice_gender ?? "",
    character_tags: joinTags(analysis?.character_tags),
    movement_tags: joinTags(analysis?.movement_tags),
    musical_era_tag: analysis?.musical_era_tag ?? "",
    transformer_caption: analysis?.transformer_caption ?? "",
    lyrics_formatted: analysis?.lyrics_formatted ?? "",
  }
}

function joinTags(values: string[] | null | undefined): string {
  return values?.join(", ") ?? ""
}

function firstNonEmptyText(...values: Array<string | null | undefined>): string {
  return values.find((value) => value && value.trim().length > 0)?.trim() ?? ""
}

function emptyAudienceProfile(): AudienceProfile {
  return {
    audience_summary: "",
    age_range: "",
    listener_personality: [],
    listener_interests: [],
    listener_values: [],
    listener_emotions: [],
    listening_situations: [],
    activities: [],
    similar_artists: [],
    playlist_categories: [],
    playlist_keywords: [],
    social_content_angles: [],
  }
}

function emptySpotifyEditorialPitch(): SpotifyEditorialPitch {
  return {
    hometown: "",
    currently_based: "",
    genres: [],
    music_cultures: [],
    moods: [],
    song_styles: [],
    pitch_text: "",
  }
}

function parseSpotifyEditorialPitch(value: string | null): SpotifyEditorialPitch {
  if (!value) return emptySpotifyEditorialPitch()

  try {
    const parsed = JSON.parse(value) as Partial<Record<keyof SpotifyEditorialPitch, unknown>>

    return {
      hometown: normalizeAudienceText(parsed.hometown),
      currently_based: normalizeAudienceText(parsed.currently_based),
      genres: normalizeAudienceList(parsed.genres),
      music_cultures: normalizeAudienceList(parsed.music_cultures),
      moods: normalizeAudienceList(parsed.moods),
      song_styles: normalizeAudienceList(parsed.song_styles),
      pitch_text: normalizeAudienceText(parsed.pitch_text),
    }
  } catch {
    return {
      ...emptySpotifyEditorialPitch(),
      pitch_text: value,
    }
  }
}

function parseAudienceProfile(value: string | null): AudienceProfile {
  if (!value) return emptyAudienceProfile()

  try {
    const parsed = JSON.parse(value) as Partial<Record<keyof AudienceProfile, unknown>>

    return {
      audience_summary: normalizeAudienceText(parsed.audience_summary),
      age_range: normalizeAudienceText(parsed.age_range),
      listener_personality: normalizeAudienceList(parsed.listener_personality),
      listener_interests: normalizeAudienceList(parsed.listener_interests),
      listener_values: normalizeAudienceList(parsed.listener_values),
      listener_emotions: normalizeAudienceList(parsed.listener_emotions),
      listening_situations: normalizeAudienceList(parsed.listening_situations),
      activities: normalizeAudienceList(parsed.activities),
      similar_artists: normalizeAudienceList(parsed.similar_artists),
      playlist_categories: normalizeAudienceList(parsed.playlist_categories),
      playlist_keywords: normalizeAudienceList(parsed.playlist_keywords),
      social_content_angles: normalizeAudienceList(parsed.social_content_angles),
    }
  } catch {
    return {
      ...emptyAudienceProfile(),
      audience_summary: value,
    }
  }
}

function hasAudienceProfileContent(profile: AudienceProfile): boolean {
  return Boolean(
    profile.audience_summary.trim() ||
    profile.age_range.trim() ||
    profile.listener_personality.length ||
    profile.listener_interests.length ||
    profile.listener_values.length ||
    profile.listener_emotions.length ||
    profile.listening_situations.length ||
    profile.activities.length ||
    profile.similar_artists.length ||
    profile.playlist_categories.length ||
    profile.playlist_keywords.length ||
    profile.social_content_angles.length
  )
}

function normalizeAudienceText(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function normalizeAudienceList(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
}

function appendChipToPrompt(prompt: string, chip: string): string {
  const parts = prompt.split(",").map((part) => part.trim()).filter(Boolean)

  if (parts.includes(chip)) {
    return prompt
  }

  return [...parts, chip].join(", ")
}

function removeChipFromPrompt(prompt: string, chip: string): string {
  return prompt
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => part !== chip)
    .join(", ")
}

function buildArtworkDownloadUrl(releaseId: string, storagePath: string | null | undefined, filename: string): string {
  const params = new URLSearchParams({
    releaseId,
    path: storagePath ?? "",
    filename,
  })

  return `/api/releases/artwork/download?${params.toString()}`
}

function buildContentMockupDownloadUrl(releaseId: string, storagePath: string | null | undefined, filename: string): string {
  const params = new URLSearchParams({
    releaseId,
    path: storagePath ?? "",
    filename,
  })

  return `/api/release/content-mockups/download?${params.toString()}`
}

function buildCanvasDownloadUrl(releaseId: string, storagePath: string | null | undefined, filename: string): string {
  const params = new URLSearchParams({
    releaseId,
    path: storagePath ?? "",
    filename,
  })

  return `/api/release/canvas/download?${params.toString()}`
}

function normalizeSocialContentFormat(format: string, scenes: string[]): SocialMockupFormat {
  const normalized = format.toLowerCase().replace(/[_-]+/g, " ").trim()
  const timedScenePattern = /\b(?:\d+\s*[–-]\s*\d+\s*s|\d+:\d{2}\s*[–-]\s*\d+:\d{2})\s*:/

  if (/\b(reel|short form|short-form|video|vertical video|tiktok|tik tok)\b/.test(normalized)) return "reel"
  if (/\b(post|static|image post|feed post|feed)\b/.test(normalized)) return "post"
  return scenes.some((scene) => timedScenePattern.test(scene)) ? "reel" : "post"
}

function getSocialPublishingMockupFormat(mockup: SocialPublishingMockup, fallback: SocialMockupFormat): SocialMockupFormat {
  return mockup.previewType ?? fallback
}

function getSocialPublishingMockupLabel(mockup: SocialPublishingMockup, fallback: SocialMockupFormat): string {
  const format = getSocialPublishingMockupFormat(mockup, fallback)
  if (format === "post") return `Option ${mockup.optionNumber ?? 1}`
  if (mockup.shotType === "opening") return "Opening shot"
  if (mockup.shotType === "middle") return "Middle shot"
  return "Closing shot"
}

function getSocialPublishingMockupFileLabel(mockup: SocialPublishingMockup): string {
  if (mockup.previewType === "post") return `option-${mockup.optionNumber ?? 1}`
  return mockup.shotType ?? "mockup"
}

function truncateSocialPublishingText(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength).trim()}...`
}

function getExtensionFromPath(path: string): string {
  const extension = path.split(".").pop()?.trim()
  return extension || "webp"
}

function emptySpotifyCanvasAsset(): SpotifyCanvasSelectedAsset {
  return {
    type: "none",
    id: null,
    url: null,
    storagePath: null,
  }
}

function buildSpotifyCanvasSourceAssets({
  sourceType,
  tasks,
  artworkUrl,
  bannerUrl,
  artistPhotoUrl,
}: {
  sourceType: SpotifyCanvasSourceType
  tasks: ReleaseTask[]
  artworkUrl: string | null
  bannerUrl: string | null
  artistPhotoUrl: string | null
}): SpotifyCanvasSourceAsset[] {
  const albumArtTask = tasks.find((task) => task.task_code === ALBUM_ART_TASK_CODE)
  const bannerTask = tasks.find((task) => task.task_code === BANNERS_TASK_CODE)

  if (sourceType === "album_art" && artworkUrl) {
    return [{
      type: "album_art",
      id: albumArtTask?.id ?? null,
      url: artworkUrl,
      storagePath: albumArtTask?.ai_output?.trim() || null,
      label: "Selected Album Art",
    }]
  }

  if (sourceType === "release_banner" && bannerUrl) {
    return [{
      type: "release_banner",
      id: bannerTask?.id ?? null,
      url: bannerUrl,
      storagePath: bannerTask?.ai_output?.trim() || null,
      label: "Selected Release Banner",
    }]
  }

  if (sourceType === "artist_photo" && artistPhotoUrl) {
    return [{
      type: "artist_photo",
      id: null,
      url: artistPhotoUrl,
      storagePath: null,
      label: "Artist Photo",
    }]
  }

  return []
}

function buildSpotifyCanvasSourceCards({
  tasks,
  artworkUrl,
  bannerUrl,
  artistPhotoUrl,
}: {
  tasks: ReleaseTask[]
  artworkUrl: string | null
  bannerUrl: string | null
  artistPhotoUrl: string | null
}): SpotifyCanvasSourceCard[] {
  const albumArtTask = tasks.find((task) => task.task_code === ALBUM_ART_TASK_CODE)
  const bannerTask = tasks.find((task) => task.task_code === BANNERS_TASK_CODE)

  return [
    {
      sourceType: "album_art",
      type: "album_art",
      id: albumArtTask?.id ?? null,
      url: artworkUrl,
      storagePath: albumArtTask?.ai_output?.trim() || null,
      label: "Album Art",
    },
    {
      sourceType: "artist_photo",
      type: "artist_photo",
      id: null,
      url: artistPhotoUrl,
      storagePath: null,
      label: "Artist Photo",
    },
    {
      sourceType: "release_banner",
      type: "release_banner",
      id: bannerTask?.id ?? null,
      url: bannerUrl,
      storagePath: bannerTask?.ai_output?.trim() || null,
      label: "Release Banner",
    },
    {
      sourceType: "text_prompt",
      type: "none",
      id: null,
      url: null,
      storagePath: null,
      label: "Text Prompt",
    },
  ]
}

function parseSpotifyCanvasState(value: string | null): SpotifyCanvasState {
  const fallback: SpotifyCanvasState = {
    activeScreen: "guide",
    manualConfirmed: false,
    sourceType: "album_art",
    selectedAsset: emptySpotifyCanvasAsset(),
    generatedMotionIdeas: [],
    selectedMotionIdeaId: null,
    motionDirection: "",
    canvasCropPlan: null,
    selectedGeneratedCanvasTaskId: null,
    generatedCanvasItems: [],
    currentGeneration: null,
  }

  if (!value) return fallback

  try {
    const parsed = JSON.parse(value) as SpotifyCanvasPersistedState
    const sourceType = isSpotifyCanvasSourceType(parsed.sourceType) ? parsed.sourceType : fallback.sourceType
    const selectedAsset = parseSpotifyCanvasSelectedAsset(parsed.selectedAsset)

    const generatedCanvasItems = parseSpotifyCanvasGeneratedItems(parsed.generatedCanvasItems)
    const selectedGeneratedCanvasTaskId = typeof parsed.selectedGeneratedCanvasTaskId === "string"
      ? parsed.selectedGeneratedCanvasTaskId
      : generatedCanvasItems[0]?.taskId ?? null

    return {
      activeScreen: parsed.activeScreen === "ai" ? "ai" : "guide",
      manualConfirmed: parsed.manualConfirmed === true,
      sourceType,
      selectedAsset: sourceType === "text_prompt" ? emptySpotifyCanvasAsset() : selectedAsset,
      generatedMotionIdeas: parseSpotifyCanvasMotionIdeas(
        parsed.generatedMotionIdeas ??
        parsed.generatedConcepts ??
        parsed.generatedPromptOptions
      ),
      selectedMotionIdeaId: typeof parsed.selectedMotionIdeaId === "string"
        ? parsed.selectedMotionIdeaId
        : typeof parsed.selectedConceptId === "string"
          ? parsed.selectedConceptId
          : typeof parsed.selectedPromptOptionId === "string"
            ? parsed.selectedPromptOptionId
            : null,
      motionDirection: typeof parsed.motionDirection === "string"
        ? parsed.motionDirection
        : typeof parsed.animationDirection === "string"
          ? parsed.animationDirection
          : typeof parsed.promptText === "string"
            ? parsed.promptText
            : "",
      canvasCropPlan: parseSpotifyCanvasCropPlan(parsed.canvasCropPlan),
      selectedGeneratedCanvasTaskId,
      generatedCanvasItems,
      currentGeneration: parseSpotifyCanvasCurrentGeneration(parsed.currentGeneration),
    }
  } catch {
    return fallback
  }
}

function parseSpotifyCanvasCurrentGeneration(value: unknown): SpotifyCanvasCurrentGeneration | null {
  if (!isRecord(value)) return null

  const taskId = typeof value.taskId === "string" ? value.taskId : ""
  const sourceType = isSpotifyCanvasSourceType(value.sourceType) ? value.sourceType : null
  const startedAt = typeof value.startedAt === "string" ? value.startedAt : ""

  if (!taskId || !sourceType || !startedAt) return null

  return {
    taskId,
    status: typeof value.status === "string" ? value.status : null,
    startedAt,
    lastCheckedAt: typeof value.lastCheckedAt === "string" ? value.lastCheckedAt : null,
    lastStatusChangeAt: typeof value.lastStatusChangeAt === "string" ? value.lastStatusChangeAt : null,
    rawStatus: value.rawStatus ?? null,
    sourceType,
    selectedAsset: parseSpotifyCanvasSelectedAsset(value.selectedAsset),
    motionDirection: typeof value.motionDirection === "string" ? value.motionDirection : "",
    sourcePreparedPath: typeof value.sourcePreparedPath === "string" ? value.sourcePreparedPath : null,
    originalImageDimensions: parseSpotifyCanvasImageDimensions(value.originalImageDimensions),
    preparedSourceDimensions: parseSpotifyCanvasImageDimensions(value.preparedSourceDimensions),
  }
}

function parseSpotifyCanvasGeneratedItems(value: unknown): SpotifyCanvasGeneratedItem[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((item): SpotifyCanvasGeneratedItem[] => {
    if (!isRecord(item)) return []

    const sourceType = isSpotifyCanvasSourceType(item.sourceType) ? item.sourceType : null
    const taskId = typeof item.taskId === "string" ? item.taskId : ""

    if (!sourceType || !taskId) return []

    return [{
      taskId,
      storagePath: typeof item.storagePath === "string" ? item.storagePath : null,
      sourcePreparedPath: typeof item.sourcePreparedPath === "string" ? item.sourcePreparedPath : null,
      previewUrl: typeof item.previewUrl === "string" ? item.previewUrl : null,
      sourceType,
      selectedAsset: parseSpotifyCanvasSelectedAsset(item.selectedAsset),
      motionDirection: typeof item.motionDirection === "string" ? item.motionDirection : "",
      createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
    }]
  })
}

function parseSpotifyCanvasCropPlan(value: unknown): SpotifyCanvasCropPlan | null {
  if (!isRecord(value)) return null
  const focusX = parseUnitNumber(value.focusX)
  const focusY = parseUnitNumber(value.focusY)
  const zoom = clampCanvasCrop({ zoom: value.zoom }).zoom
  const reason = typeof value.reason === "string" ? value.reason.trim() : ""
  const preserve = Array.isArray(value.preserve)
    ? value.preserve.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : []

  if (focusX === null || focusY === null) return null

  return {
    focusX,
    focusY,
    zoom,
    reason,
    preserve,
  }
}

function parseUnitNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value)
      : Number.NaN

  if (!Number.isFinite(parsed)) return null
  return Math.min(1, Math.max(0, parsed))
}

function parseSpotifyCanvasImageDimensions(value: unknown): SpotifyCanvasImageDimensions | null {
  if (!isRecord(value)) return null
  const width = typeof value.width === "number" ? value.width : Number(value.width)
  const height = typeof value.height === "number" ? value.height : Number(value.height)

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null

  return {
    width: Math.round(width),
    height: Math.round(height),
  }
}

function parseSpotifyCanvasMotionIdeas(value: unknown): SpotifyCanvasMotionIdea[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((item): SpotifyCanvasMotionIdea[] => {
    if (!isRecord(item)) return []

    const id = item.id
    if (id !== "breathing" && id !== "pulsing" && id !== "drifting" && id !== "subtle" && id !== "cinematic" && id !== "dynamic") return []

    const title = typeof item.title === "string" ? item.title : ""
    const loopStyle = parseSpotifyCanvasLoopStyle(item.loopStyle) ?? getFallbackLoopStyle(id)
    const motionIdea = typeof item.motionIdea === "string"
      ? item.motionIdea
      : typeof item.concept === "string"
        ? item.concept
      : typeof item.prompt === "string"
        ? item.prompt
        : ""

    if (!title || !motionIdea) return []

    return [{ id, title, loopStyle, motionIdea }]
  })
}

function parseSpotifyCanvasLoopStyle(value: unknown): SpotifyCanvasMotionIdea["loopStyle"] | null {
  if (value === "Breathing" || value === "Pulsing" || value === "Drifting" || value === "Oscillating" || value === "Parallax") {
    return value
  }

  return null
}

function getFallbackLoopStyle(id: SpotifyCanvasMotionIdea["id"]): SpotifyCanvasMotionIdea["loopStyle"] {
  if (id === "pulsing") return "Pulsing"
  if (id === "drifting") return "Drifting"
  if (id === "dynamic") return "Oscillating"
  if (id === "cinematic") return "Parallax"
  return "Breathing"
}

function isKlingFailureStatus(value: unknown): boolean {
  if (typeof value !== "string") return false

  return ["failed", "fail", "failure", "error", "rejected", "abandoned", "cancelled", "canceled"].includes(value.toLowerCase())
}

function isKlingCompletedStatus(value: unknown): boolean {
  if (typeof value !== "string") return false

  return ["completed", "complete", "succeeded", "succeed", "success", "finished", "finish"].includes(value.toLowerCase())
}

function isSpotifyCanvasGenerationActive(generation: SpotifyCanvasCurrentGeneration | null): boolean {
  if (!generation) return false
  return !isKlingCompletedStatus(generation.status) && !isKlingFailureStatus(generation.status)
}

function formatElapsedTime(value: string | null, now: number): string {
  if (!value) return "Unknown"

  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return "Unknown"

  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  if (minutes <= 0) return `${remainingSeconds}s`
  return `${minutes}m ${remainingSeconds}s`
}

function formatStatusTimestamp(value: string | null): string {
  if (!value) return "Not checked yet"

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Unknown"

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function isLongRunningGeneration(startedAt: string, now: number): boolean {
  const timestamp = new Date(startedAt).getTime()
  return Number.isFinite(timestamp) && now - timestamp > 3 * 60 * 1000
}

function getKlingRawStatusSummary(value: unknown): string {
  if (!isRecord(value)) return ""

  const data = isRecord(value.data) ? value.data : null
  const candidates = [data, value].filter(Boolean) as Record<string, unknown>[]

  for (const candidate of candidates) {
    const code = typeof candidate.code === "string" || typeof candidate.code === "number" ? String(candidate.code) : ""
    const message = typeof candidate.message === "string"
      ? candidate.message
      : typeof candidate.msg === "string"
        ? candidate.msg
        : ""

    if (code && message) return `${code}: ${message}`
    if (message) return message
    if (code) return code
  }

  return ""
}

function isSpotifyCanvasSourceType(value: unknown): value is SpotifyCanvasSourceType {
  return value === "album_art" || value === "artist_photo" || value === "release_banner" || value === "text_prompt"
}

function parseSpotifyCanvasSelectedAsset(value: unknown): SpotifyCanvasSelectedAsset {
  if (!isRecord(value)) return emptySpotifyCanvasAsset()

  const type = value.type === "album_art" || value.type === "artist_photo" || value.type === "release_banner"
    ? value.type
    : "none"

  return {
    type,
    id: typeof value.id === "string" ? value.id : null,
    url: typeof value.url === "string" ? value.url : null,
    storagePath: typeof value.storagePath === "string" ? value.storagePath : null,
  }
}

function toSpotifyCanvasSelectedAsset(asset: SpotifyCanvasSourceAsset): SpotifyCanvasSelectedAsset {
  return {
    type: asset.type,
    id: asset.id,
    url: asset.url,
    storagePath: asset.storagePath,
  }
}

function prepareSpotifyCanvasPreservationState(state: SpotifyCanvasState): { state: SpotifyCanvasState; cleanupPaths: string[] } {
  if (state.generatedCanvasItems.length <= 1) {
    return { state, cleanupPaths: [] }
  }

  const selectedTaskId = state.selectedGeneratedCanvasTaskId ?? state.generatedCanvasItems[0]?.taskId ?? null

  if (!selectedTaskId) {
    return { state, cleanupPaths: [] }
  }

  const selectedItems = state.generatedCanvasItems.filter((item) => item.taskId === selectedTaskId)
  const selectedItem = selectedItems[0] ?? null

  if (!selectedItem) {
    return { state, cleanupPaths: [] }
  }

  const cleanupPaths = state.generatedCanvasItems
    .filter((item) => item.taskId !== selectedTaskId)
    .flatMap((item) => [item.storagePath, item.sourcePreparedPath])
    .filter((path): path is string => Boolean(path))

  return {
    state: {
      ...state,
      selectedGeneratedCanvasTaskId: selectedTaskId,
      generatedCanvasItems: [selectedItem],
    },
    cleanupPaths,
  }
}

function getGenerationAttemptsRemaining(value: unknown): number {
  if (!Array.isArray(value)) return 5

  const cutoff = Date.now() - (24 * 60 * 60 * 1000)
  const recentAttempts = value.filter((item) => {
    const createdAt = typeof item === "string"
      ? item
      : item && typeof item === "object" && "created_at" in item && typeof item.created_at === "string"
        ? item.created_at
        : null

    if (!createdAt) return false

    const timestamp = new Date(createdAt).getTime()
    return Number.isFinite(timestamp) && timestamp >= cutoff
  })

  return Math.max(0, 5 - recentAttempts.length)
}

function parseTagInput(value: string): string[] | null {
  const tags = value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)

  return tags.length ? tags : null
}

function parseNullableString(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function parseNullableNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

function getPlaylistMatches(value: Json | null | undefined): PlaylistMatch[] {
  if (!isRecord(value)) return []

  const legacyMatching = isRecord(value.data) && isRecord(value.data.playlistMatching)
    ? value.data.playlistMatching
    : null
  const playlists = Array.isArray(value.playlists)
    ? value.playlists
    : legacyMatching && Array.isArray(legacyMatching.edges)
      ? legacyMatching.edges.flatMap((edge) => isRecord(edge) && isRecord(edge.node) ? [edge.node] : [])
      : null
  if (!Array.isArray(playlists)) return []

  return playlists.flatMap((playlist) => {
    if (!isRecord(playlist)) return []

    return [{
      name: typeof playlist.name === "string" ? playlist.name : null,
      description: typeof playlist.description === "string" ? playlist.description : null,
      url: typeof playlist.url === "string" ? playlist.url : null,
      curatorName: getFirstStringValue(playlist, ["curatorName", "curator_name", "ownerName", "owner_name", "owner", "curator"]),
      followerCount: getFirstNumberValue(playlist, ["followerCount", "follower_count", "followers", "totalFollowers", "total_followers"]),
      matchingScore: getFirstNumberValue(playlist, ["matchingScore", "matching_score", "score", "matchScore", "match_score", "similarity"]),
    }]
  })
}

function getFirstStringValue(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key]

    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }

    if (isRecord(value)) {
      const nestedName = getFirstStringValue(value, ["name", "displayName", "display_name"])
      if (nestedName) return nestedName
    }
  }

  return null
}

function getFirstNumberValue(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key]

    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }

    if (typeof value === "string") {
      const parsed = Number(value.replace(/,/g, ""))
      if (Number.isFinite(parsed)) return parsed
    }
  }

  return null
}

function getInstrumentPresenceGroups(value: Json | null | undefined): InstrumentPresenceGroup[] {
  return normalizeInstrumentPresenceForPresentation(value)?.groups ?? []
}

function InstrumentPresenceGroupView({ group }: { group: InstrumentPresenceGroup }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--release-accent)]">
        {group.label}
      </span>
      <div className="flex flex-wrap gap-2">
        {group.instruments.map((instrument) => (
          <span key={instrument} className="rounded-full border border-white/12 bg-slate-950/70 px-3 py-1 text-xs text-slate-200">
            {instrument}
          </span>
        ))}
      </div>
    </div>
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
