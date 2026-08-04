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

const TEXT_CHIPS = new Set([
  "Must include artist/band name",
  "Must include release title",
])

export const ALBUM_ART_VISUAL_CHIPS = new Set([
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
])

const TEXT_REQUESTED_NEGATIVE_PROMPT = [
  "album-cover mockup",
  "frame",
  "streaming interface",
  "device screen",
  "watermark",
  "signature",
  "placeholder text",
  "unrequested text",
  "extra words",
  "repeated text",
  "illegible lettering",
  "garbled typography",
  "cluttered composition",
].join(", ")

const NO_TEXT_NEGATIVE_PROMPT = [
  "album-cover mockup",
  "frame",
  "streaming interface",
  "device screen",
  "watermark",
  "signature",
  "readable words",
  "letters",
  "typography",
  "signage",
  "logos",
  "cluttered composition",
].join(", ")

const COMPOSITION_GUIDANCE = "A strong square composition with a clear focal point, balanced negative space, rich visual detail, and clarity at thumbnail size."

type AlbumArtPromptInput = {
  userIdea?: unknown
  selectedChips?: unknown
  artistName?: unknown
  releaseTitle?: unknown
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

export type AlbumArtPromptResult = {
  prompt: string
  negativePrompt: string
  colorPalette?: IdeogramColorPalette
}

export function buildAlbumArtGenerationInput(input: AlbumArtPromptInput): AlbumArtPromptResult {
  const chips = normalizeChips(input.selectedChips)
  const fullIdea = limitPromptWords(cleanSentence(input.userIdea), VISUAL_PROMPT_MAX_IDEA_WORDS)
  const visualDirections = chips.filter((chip) => ALBUM_ART_VISUAL_CHIPS.has(chip)).slice(0, MAX_VISUAL_CHIPS)
  const wantsArtistName = chips.includes("Must include artist/band name") && Boolean(cleanText(input.artistName))
  const wantsReleaseTitle = chips.includes("Must include release title") && Boolean(cleanText(input.releaseTitle))
  const typography = buildTypography({
    artistName: wantsArtistName ? cleanText(input.artistName) : null,
    releaseTitle: wantsReleaseTitle ? cleanText(input.releaseTitle) : null,
    typographyLed: isTypographyLedIdea(fullIdea),
  })

  const { genres, moods, energy } = normalizeVisualMusicContext(input.trackAnalysis)

  const typographyAndDirection = [
    typography,
    fullIdea ? buildVisualDirectionSentence(visualDirections) : null,
    buildBrandDirection(input.branding),
    COMPOSITION_GUIDANCE,
  ].filter((value): value is string => Boolean(value))

  const fixedOpening = fullIdea ? null : buildFallbackOpening(visualDirections)
  const fixedClauses = [
    fixedOpening,
    ...typographyAndDirection,
  ].filter((value): value is string => Boolean(value))
  const fixedWordCount = countPromptWords(fixedClauses.join(" "))
  const ideaBudget = Math.min(VISUAL_PROMPT_MAX_IDEA_WORDS, VISUAL_PROMPT_MAX_WORDS - fixedWordCount)
  const idea = fullIdea ? limitPromptWords(fullIdea, ideaBudget) : null

  if (fullIdea && !idea) {
    throw new Error("Album Art prompt exceeded its deterministic word limit.")
  }

  const priorityClauses = [
    idea ? ensureSentence(idea) : fixedOpening,
    ...typographyAndDirection,
  ].filter((value): value is string => Boolean(value))
  const musicalContext = selectMusicalContext(priorityClauses, moods, energy, genres)
  const prompt = [...priorityClauses, musicalContext]
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()

  if (countPromptWords(prompt) > VISUAL_PROMPT_MAX_WORDS) {
    throw new Error("Album Art prompt exceeded its deterministic word limit.")
  }

  const textRequested = wantsArtistName || wantsReleaseTitle
  return {
    prompt,
    negativePrompt: textRequested ? TEXT_REQUESTED_NEGATIVE_PROMPT : NO_TEXT_NEGATIVE_PROMPT,
    colorPalette: buildColorPalette(input.branding?.color_scheme_colors),
  }
}

export { buildColorPalette } from "./visual-prompt-utils.ts"

function buildTypography({
  artistName,
  releaseTitle,
  typographyLed,
}: {
  artistName: string | null
  releaseTitle: string | null
  typographyLed: boolean
}): string | null {
  if (!artistName && !releaseTitle) return null

  if (artistName && releaseTitle) {
    return typographyLed
      ? `The exact text “${artistName}” appears once as artist name and “${releaseTitle}” once as release title, in a readable typography-led composition explicitly requested by the idea; no other words.`
      : `The exact text “${artistName}” appears once as artist name and “${releaseTitle}” once as release title, in one compact environmental or material lettering treatment. Keep both readable, correctly spelled, modest and secondary to imagery, inside the edges with visual space; no other words or full-width lettering.`
  }

  const requestedText = artistName ?? releaseTitle
  return typographyLed
    ? `The exact text “${requestedText}” appears once as readable typography-led imagery explicitly requested by the idea. Keep it correctly spelled and add no other words.`
    : `The exact text “${requestedText}” appears once as compact, readable environmental or material lettering, modest and secondary to the imagery, inside the edges with visual space. Keep it correctly spelled; no other words or full-width lettering.`
}

function isTypographyLedIdea(value: string | null): boolean {
  return Boolean(value && /\b(?:typography|lettering|text)\b/i.test(value) && /\b(?:dominant|headline|giant|large)\b/i.test(value))
}

function buildFallbackOpening(visualDirections: string[]): string {
  const direction = visualDirections.length ? joinNatural(visualDirections.map(lowerLabel)) : "restrained, evocative"
  return `An evocative ${direction} composition. Symbolic shapes, textures, lighting, and environmental details form a distinctive central image.`
}

function buildVisualDirectionSentence(values: string[]): string | null {
  if (!values.length) return null
  return `The visual direction is ${joinNatural(values.map(lowerLabel))}.`
}

function buildAtmosphereSentence(moods: string[], energy: string | null, genres: string[]): string | null {
  const parts = [
    moods.length ? `a ${joinNatural(moods.map(lowerLabel))} atmosphere` : null,
    energy ? `${lowerLabel(energy)} energy` : null,
  ].filter(Boolean)
  const genrePhrase = genres.length ? `, visually influenced by ${joinNatural(genres.map(lowerLabel))}` : ""
  if (!parts.length && !genrePhrase) return null
  return `${parts.length ? `Use ${joinNatural(parts as string[])}` : "The image is"}${genrePhrase}.`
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
    const sentence = buildAtmosphereSentence(
      moods.slice(0, moodLimit),
      includeEnergy ? energy : null,
      genres.slice(0, genreLimit)
    )
    if (!sentence) continue
    if (countPromptWords([...priorityClauses, sentence].join(" ")) <= VISUAL_PROMPT_MAX_WORDS) return sentence
  }

  return null
}

function buildBrandDirection(branding: AlbumArtPromptInput["branding"]): string | null {
  const paletteName = cleanText(branding?.color_scheme_name)
  const paletteMood = cleanText(branding?.color_scheme_mood)
  if (paletteName && paletteMood) {
    return `Use the ${paletteName} palette with a ${lowerFirst(paletteMood)} color atmosphere.`
  }
  if (paletteName) return `Use the ${paletteName} palette as the color direction.`
  if (paletteMood) return `Use a ${lowerFirst(paletteMood)} color atmosphere.`
  return null
}

function normalizeChips(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const allowed = new Set([...TEXT_CHIPS, ...ALBUM_ART_VISUAL_CHIPS])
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
