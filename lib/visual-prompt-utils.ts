import {
  normalizeMusicLabels,
  normalizeOptionalMusicLabel,
} from "./track-analysis-normalization.ts"
import type { IdeogramColorPalette } from "./ideogram-request.ts"

export const VISUAL_PROMPT_MAX_WORDS = 130
export const VISUAL_PROMPT_MAX_IDEA_WORDS = 55
export const VISUAL_PROMPT_MAX_GENRES = 2
export const VISUAL_PROMPT_MAX_MOODS = 3

export type VisualMusicContext = {
  genres: string[]
  moods: string[]
  energy: string | null
}

export function normalizeVisualMusicContext(analysis: {
  genre_tags?: unknown
  subgenre_tags?: unknown
  mood_tags?: unknown
  mood_advanced_tags?: unknown
  energy_level?: unknown
} | null | undefined): VisualMusicContext {
  return {
    genres: deduplicate([
      ...(normalizeMusicLabels(analysis?.genre_tags) ?? []),
      ...(normalizeMusicLabels(analysis?.subgenre_tags) ?? []),
    ]).slice(0, VISUAL_PROMPT_MAX_GENRES),
    moods: deduplicate([
      ...(normalizeMusicLabels(analysis?.mood_tags) ?? []),
      ...(normalizeMusicLabels(analysis?.mood_advanced_tags) ?? []),
    ]).slice(0, VISUAL_PROMPT_MAX_MOODS),
    energy: normalizeOptionalMusicLabel(analysis?.energy_level),
  }
}

export function buildColorPalette(value: unknown): IdeogramColorPalette | undefined {
  const colors = deduplicate(parseColorValues(value)
    .map((color) => normalizeHexColor(color))
    .filter((color): color is string => Boolean(color)))
    .slice(0, 8)

  return colors.length
    ? { members: colors.map((color_hex) => ({ color_hex })) }
    : undefined
}

export function limitPromptWords(value: string | null, limit: number): string | null {
  if (!value || limit <= 0) return null
  return value.split(/\s+/).slice(0, limit).join(" ")
}

export function countPromptWords(value: string): number {
  return value.split(/\s+/).filter(Boolean).length
}

export function deduplicate(values: string[]): string[] {
  const seen = new Set<string>()
  return values.filter((value) => {
    const key = value.toLocaleLowerCase()
    if (!value || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function parseColorValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(parseColorValues)
  if (typeof value !== "string") return []
  const trimmed = value.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) return parseColorValues(parsed)
  } catch {
    // Treat non-JSON strings as comma-separated colors.
  }
  return trimmed.split(",").map((item) => item.trim())
}

function normalizeHexColor(value: string): string | null {
  const match = value.match(/^#?([0-9a-f]{6})$/i)
  return match ? `#${match[1].toUpperCase()}` : null
}
