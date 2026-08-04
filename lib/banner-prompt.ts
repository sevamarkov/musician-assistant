import type { IdeogramColorPalette } from "./ideogram-request.ts"
import {
  buildColorPalette,
  countPromptWords,
  deduplicate,
  limitPromptWords,
  normalizeVisualMusicContext,
  VISUAL_PROMPT_MAX_GENRES,
  VISUAL_PROMPT_MAX_IDEA_WORDS,
  VISUAL_PROMPT_MAX_MOODS,
  VISUAL_PROMPT_MAX_WORDS,
} from "./visual-prompt-utils.ts"

const MAX_VISUAL_CHIPS = 3
const COMPOSITION_GUIDANCE = "Use generous horizontal depth, a protected central safe area, breathable edges, and visual clarity across wide crops and smaller screens."
const ALBUM_REFERENCE_RELATIONSHIP = "Echo the reference artwork’s visual language, palette relationships, textures, and atmosphere while expanding it into a distinct panoramic scene rather than copying or stretching the square composition."

const BANNER_TEXT_NEGATIVE_PROMPT = "banner mockup, frame, streaming interface, device screen, watermark, signature, placeholder text, unrequested text, extra words, repeated text, illegible lettering, garbled typography, cluttered composition, cropped important details"
const BANNER_NO_TEXT_NEGATIVE_PROMPT = "banner mockup, frame, streaming interface, device screen, watermark, signature, readable words, letters, typography, signage, logos, cluttered composition, cropped important details"

const CONTROL_CHIPS = new Set([
  "Must include artist/band name",
  "Must include song title",
  "Must include release date",
  "Use album art as inspiration",
  "Leave space for text",
  "Text must be integrated in banner environment",
  "include Spotify & other streaming platform logos",
  "No text, visual only",
])

export const BANNER_VISUAL_CHIPS = new Set([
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
])

export type BannerPromptInput = {
  userIdea?: unknown
  selectedChips?: unknown
  artistName?: unknown
  releaseTitle?: unknown
  formattedReleaseDate?: unknown
  hasAlbumArtReference?: boolean
  branding?: {
    color_scheme_name?: unknown
    color_scheme_mood?: unknown
    color_scheme_colors?: unknown
  } | null
  trackAnalysis?: {
    genre_tags?: unknown
    subgenre_tags?: unknown
    mood_tags?: unknown
    mood_advanced_tags?: unknown
    energy_level?: unknown
  } | null
}

export type BannerPromptResult = {
  prompt: string
  negativePrompt: string
  colorPalette?: IdeogramColorPalette
}

export function buildBannerGenerationInput(input: BannerPromptInput): BannerPromptResult {
  const chips = normalizeChips(input.selectedChips)
  const noText = chips.includes("No text, visual only")
  const artistName = !noText && chips.includes("Must include artist/band name") ? cleanText(input.artistName) : null
  const releaseTitle = !noText && chips.includes("Must include song title") ? cleanText(input.releaseTitle) : null
  const releaseDate = !noText && chips.includes("Must include release date") ? cleanText(input.formattedReleaseDate) : null
  const typography = buildTypography({ artistName, releaseTitle, releaseDate, typographyLed: isTypographyLedIdea(cleanBannerIdea(input.userIdea)) })
  const referenceRelationship = input.hasAlbumArtReference ? ALBUM_REFERENCE_RELATIONSHIP : null
  const visualDirections = chips
    .filter((chip) => BANNER_VISUAL_CHIPS.has(chip))
    .slice(0, MAX_VISUAL_CHIPS)
  const visualDirection = buildVisualDirectionSentence(visualDirections)
  const brandDirection = buildBrandDirection(input.branding)
  const fullIdea = limitPromptWords(cleanBannerIdea(input.userIdea), VISUAL_PROMPT_MAX_IDEA_WORDS)
  const fallback = fullIdea ? null : buildFallbackOpening(visualDirections)
  const { genres, moods, energy } = normalizeVisualMusicContext(input.trackAnalysis)

  const fixedClauses = [
    fallback,
    typography,
    referenceRelationship,
    fullIdea ? visualDirection : null,
    brandDirection,
    COMPOSITION_GUIDANCE,
  ].filter((value): value is string => Boolean(value))
  const ideaBudget = Math.min(
    VISUAL_PROMPT_MAX_IDEA_WORDS,
    VISUAL_PROMPT_MAX_WORDS - countPromptWords(fixedClauses.join(" "))
  )
  const idea = fullIdea ? limitPromptWords(fullIdea, ideaBudget) : null
  if (fullIdea && !idea) throw new Error("Release Banner prompt exceeded its deterministic word limit.")

  const priorityClauses = [
    idea ? ensureSentence(idea) : fallback,
    typography,
    referenceRelationship,
    fullIdea ? visualDirection : null,
    brandDirection,
    COMPOSITION_GUIDANCE,
  ].filter((value): value is string => Boolean(value))
  const musicalContext = selectMusicalContext(priorityClauses, moods, energy, genres)
  const prompt = [...priorityClauses, musicalContext]
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()

  if (countPromptWords(prompt) > VISUAL_PROMPT_MAX_WORDS) {
    throw new Error("Release Banner prompt exceeded its deterministic word limit.")
  }

  return {
    prompt,
    negativePrompt: typography ? BANNER_TEXT_NEGATIVE_PROMPT : BANNER_NO_TEXT_NEGATIVE_PROMPT,
    colorPalette: buildColorPalette(input.branding?.color_scheme_colors),
  }
}

function buildTypography({
  artistName,
  releaseTitle,
  releaseDate,
  typographyLed,
}: {
  artistName: string | null
  releaseTitle: string | null
  releaseDate: string | null
  typographyLed: boolean
}): string | null {
  const requested = [
    artistName ? `“${artistName}” once as the artist name` : null,
    releaseTitle ? `“${releaseTitle}” once as the release title` : null,
    releaseDate ? `“${releaseDate}” once as the release date` : null,
  ].filter((value): value is string => Boolean(value))
  if (!requested.length) return null

  return typographyLed
    ? `Integrate ${joinNatural(requested)} as readable typography-led imagery explicitly requested by the idea. Keep each exact, correctly spelled, and add no other words.`
    : `Integrate ${joinNatural(requested)} in one compact environmental or material lettering treatment. Keep each exact, readable, correctly spelled, modest and secondary to imagery, inside the edges with visual space; add no other words or full-width lettering.`
}

function isTypographyLedIdea(value: string | null): boolean {
  return Boolean(value && /\b(?:typography|lettering|text)\b/i.test(value) && /\b(?:dominant|headline|giant|large)\b/i.test(value))
}

function buildFallbackOpening(visualDirections: string[]): string {
  const direction = visualDirections.length
    ? joinNatural(visualDirections.map(lowerLabel))
    : "restrained, evocative"
  return `An evocative panoramic ${direction} scene. Symbolic forms, textures, lighting, and environmental details create a distinctive horizontal focal image.`
}

function buildVisualDirectionSentence(values: string[]): string | null {
  if (!values.length) return null
  return `The visual direction is ${joinNatural(values.map(lowerLabel))}.`
}

function buildBrandDirection(branding: BannerPromptInput["branding"]): string | null {
  const paletteName = cleanText(branding?.color_scheme_name)
  const paletteMood = cleanText(branding?.color_scheme_mood)
  if (paletteName && paletteMood) {
    return `Use the ${paletteName} palette with a ${lowerFirst(paletteMood)} color atmosphere.`
  }
  if (paletteName) return `Use the ${paletteName} palette as the color direction.`
  if (paletteMood) return `Use a ${lowerFirst(paletteMood)} color atmosphere.`
  return null
}

function buildMusicalContext(moods: string[], energy: string | null, genres: string[]): string | null {
  const parts = [
    moods.length ? `a ${joinNatural(moods.map(lowerLabel))} atmosphere` : null,
    energy ? `${lowerLabel(energy)} energy` : null,
  ].filter(Boolean)
  const genrePhrase = genres.length ? `, visually influenced by ${joinNatural(genres.map(lowerLabel))}` : ""
  if (!parts.length && !genrePhrase) return null
  return `${parts.length ? `Use ${joinNatural(parts as string[])}` : "The scene is"}${genrePhrase}.`
}

function selectMusicalContext(
  priorityClauses: string[],
  moods: string[],
  energy: string | null,
  genres: string[]
): string | null {
  const variants: Array<[number, number, boolean]> = [
    [VISUAL_PROMPT_MAX_MOODS, VISUAL_PROMPT_MAX_GENRES, true],
    [2, VISUAL_PROMPT_MAX_GENRES, true],
    [1, VISUAL_PROMPT_MAX_GENRES, true],
    [1, 1, true],
    [1, 0, true],
    [0, 0, true],
    [0, 0, false],
  ]
  for (const [moodLimit, genreLimit, includeEnergy] of variants) {
    const sentence = buildMusicalContext(
      moods.slice(0, moodLimit),
      includeEnergy ? energy : null,
      genres.slice(0, genreLimit)
    )
    if (sentence && countPromptWords([...priorityClauses, sentence].join(" ")) <= VISUAL_PROMPT_MAX_WORDS) {
      return sentence
    }
  }
  return null
}

function normalizeChips(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const allowed = new Set([...CONTROL_CHIPS, ...BANNER_VISUAL_CHIPS])
  return deduplicate(value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => allowed.has(item)))
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null
  const cleaned = value.trim().replace(/\s+/g, " ")
  return cleaned || null
}

function cleanSentence(value: unknown): string | null {
  const cleaned = cleanText(value)
  return cleaned?.replace(/[.!,;:\s]+$/, "") ?? null
}

function cleanBannerIdea(value: unknown): string | null {
  const cleaned = cleanSentence(value)
  if (!cleaned) return null
  const chipValues = [...CONTROL_CHIPS, ...BANNER_VISUAL_CHIPS]
  const withoutChips = chipValues.reduce(
    (current, chip) => current.replaceAll(chip, " "),
    cleaned
  ).replace(/\s+/g, " ").trim()
  return withoutChips.replace(/[.!,;:\s]+$/, "") || null
}

function ensureSentence(value: string): string {
  return /[.!?]$/.test(value) ? value : `${value}.`
}

function joinNatural(values: string[]): string {
  if (values.length <= 1) return values[0] ?? ""
  if (values.length === 2) return `${values[0]} and ${values[1]}`
  return `${values.slice(0, -1).join(", ")}, and ${values.at(-1)}`
}

function lowerFirst(value: string): string {
  return value ? `${value.charAt(0).toLocaleLowerCase()}${value.slice(1)}` : value
}

function lowerLabel(value: string): string {
  return value
    .split(" ")
    .map((word) => /^[A-Z0-9&]+$/.test(word) ? word : word.toLocaleLowerCase())
    .join(" ")
}
