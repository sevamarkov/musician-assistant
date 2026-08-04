export const TRACK_ANALYSIS_NORMALIZATION_VERSION = 1

export type InstrumentPresenceGroup = {
  category: "throughout" | "frequently" | "partially"
  label: "Throughout" | "Frequently" | "Partially"
  instruments: string[]
}

export type NormalizedInstrumentPresence = {
  schemaVersion: 1
  groups: InstrumentPresenceGroup[]
}

const PRESENCE_ORDER = ["throughout", "frequently", "partially"] as const
const SPECIAL_TERMS: Record<string, string> = {
  bpm: "BPM",
  dj: "DJ",
  edm: "EDM",
  "hip hop": "Hip-Hop",
  "hip-hop": "Hip-Hop",
  "lo fi": "Lo-Fi",
  "lo-fi": "Lo-Fi",
  rnb: "R&B",
  "r&b": "R&B",
  synth: "Synthesizer",
}

export function normalizeMusicLabel(value: string): string {
  const spaced = value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .replace(/[_/]+/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")

  if (!spaced) return ""

  const special = SPECIAL_TERMS[spaced.toLowerCase()]
  if (special) return special

  const titleCased = spaced
    .split(" ")
    .map((word) => SPECIAL_TERMS[word.toLowerCase()] ?? capitalizeWord(word))
    .join(" ")

  return restoreKnownMusicTerms(titleCased)
}

export function normalizeMusicLabels(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null

  const seen = new Set<string>()
  const normalized = value
    .filter((item): item is string => typeof item === "string")
    .map(normalizeMusicLabel)
    .filter((item) => {
      const key = item.toLocaleLowerCase()
      if (!item || seen.has(key)) return false
      seen.add(key)
      return true
    })

  return normalized.length ? normalized : null
}

export function normalizeOptionalMusicLabel(value: unknown): string | null {
  if (typeof value !== "string") return null
  return normalizeMusicLabel(value) || null
}

export function normalizeMusicalKey(value: unknown): string | null {
  if (typeof value !== "string") return null

  const spaced = value
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_/\\-]+/g, " ")
    .replace(/\s+/g, " ")

  if (!spaced) return null

  const match = spaced.match(/^([A-G])\s*(?:(sharp|flat|#|♯|b|♭))?\s*(major|minor|maj|min)?$/i)
  if (!match) return normalizeMusicLabel(value) || null

  const note = match[1].toUpperCase()
  const accidentalValue = match[2]?.toLowerCase()
  const accidental = accidentalValue === "sharp" || accidentalValue === "#" || accidentalValue === "♯"
    ? "#"
    : accidentalValue === "flat" || accidentalValue === "b" || accidentalValue === "♭"
      ? "♭"
      : ""
  const modeValue = match[3]?.toLowerCase()
  const mode = modeValue === "major" || modeValue === "maj"
    ? "Major"
    : modeValue === "minor" || modeValue === "min"
      ? "Minor"
      : ""

  return `${note}${accidental}${mode ? ` ${mode}` : ""}`
}

type TrackAnalysisPresentationShape = {
  musical_key?: string | null
  energy_level?: string | null
  genre_tags?: string[] | null
  advanced_genre_tags?: string[] | null
  subgenre_tags?: string[] | null
  advanced_subgenre_tags?: string[] | null
  mood_tags?: string[] | null
  mood_advanced_tags?: string[] | null
  voice_presence_profile?: string | null
  predominant_voice_gender?: string | null
  character_tags?: string[] | null
  movement_tags?: string[] | null
  musical_era_tag?: string | null
  instrument_tags?: string[] | null
  instrument_presence?: unknown
}

export function normalizeTrackAnalysisForPresentation<T extends TrackAnalysisPresentationShape>(analysis: T): T {
  return {
    ...analysis,
    musical_key: normalizeMusicalKey(analysis.musical_key),
    energy_level: normalizeOptionalMusicLabel(analysis.energy_level),
    genre_tags: normalizeMusicLabels(analysis.genre_tags),
    advanced_genre_tags: normalizeMusicLabels(analysis.advanced_genre_tags),
    subgenre_tags: normalizeMusicLabels(analysis.subgenre_tags),
    advanced_subgenre_tags: normalizeMusicLabels(analysis.advanced_subgenre_tags),
    mood_tags: normalizeMusicLabels(analysis.mood_tags),
    mood_advanced_tags: normalizeMusicLabels(analysis.mood_advanced_tags),
    voice_presence_profile: normalizeOptionalMusicLabel(analysis.voice_presence_profile),
    predominant_voice_gender: normalizeOptionalMusicLabel(analysis.predominant_voice_gender),
    character_tags: normalizeMusicLabels(analysis.character_tags),
    movement_tags: normalizeMusicLabels(analysis.movement_tags),
    musical_era_tag: normalizeOptionalMusicLabel(analysis.musical_era_tag),
    instrument_tags: normalizeMusicLabels(analysis.instrument_tags),
    instrument_presence: normalizeInstrumentPresenceForPresentation(analysis.instrument_presence),
  }
}

export function normalizeInstrumentPresence(value: unknown): NormalizedInstrumentPresence | null {
  if (!isRecord(value)) return null

  const instrumentsByCategory = new Map<string, string[]>()
  for (const category of PRESENCE_ORDER) instrumentsByCategory.set(category, [])

  for (const [instrument, rawCategory] of Object.entries(value)) {
    if (typeof rawCategory !== "string") continue
    const category = rawCategory.trim().toLowerCase()
    if (!PRESENCE_ORDER.includes(category as typeof PRESENCE_ORDER[number])) continue

    const label = normalizeMusicLabel(instrument)
    if (!label) continue
    instrumentsByCategory.get(category)?.push(label)
  }

  const groups = PRESENCE_ORDER.flatMap((category) => {
    const instruments = deduplicate(instrumentsByCategory.get(category) ?? [])
    if (!instruments.length) return []

    return [{
      category,
      label: capitalizeWord(category) as InstrumentPresenceGroup["label"],
      instruments,
    }]
  })

  return groups.length ? { schemaVersion: TRACK_ANALYSIS_NORMALIZATION_VERSION, groups } : null
}

export function normalizeInstrumentPresenceForPresentation(value: unknown): NormalizedInstrumentPresence | null {
  if (!isNormalizedInstrumentPresence(value)) return normalizeInstrumentPresence(value)

  const groups = PRESENCE_ORDER.flatMap((category) => {
    const existing = value.groups.find((group) => group.category === category)
    const instruments = normalizeMusicLabels(existing?.instruments) ?? []
    if (!instruments.length) return []

    return [{
      category,
      label: capitalizeWord(category) as InstrumentPresenceGroup["label"],
      instruments,
    }]
  })

  return groups.length ? { schemaVersion: TRACK_ANALYSIS_NORMALIZATION_VERSION, groups } : null
}

export function isNormalizedInstrumentPresence(value: unknown): value is NormalizedInstrumentPresence {
  if (!isRecord(value) || value.schemaVersion !== TRACK_ANALYSIS_NORMALIZATION_VERSION || !Array.isArray(value.groups)) {
    return false
  }

  return value.groups.every((group) => (
    isRecord(group) &&
    typeof group.category === "string" &&
    PRESENCE_ORDER.includes(group.category as typeof PRESENCE_ORDER[number]) &&
    typeof group.label === "string" &&
    Array.isArray(group.instruments) &&
    group.instruments.every((instrument) => typeof instrument === "string")
  ))
}

export function limitInstrumentPresenceGroups(
  groups: InstrumentPresenceGroup[],
  limit: number
): InstrumentPresenceGroup[] {
  let remaining = limit

  return groups.flatMap((group) => {
    if (remaining <= 0) return []
    const instruments = group.instruments.slice(0, remaining)
    remaining -= instruments.length
    return instruments.length ? [{ ...group, instruments }] : []
  })
}

export function countInstrumentPresence(groups: InstrumentPresenceGroup[]): number {
  return groups.reduce((count, group) => count + group.instruments.length, 0)
}

export function validateSemanticHighlights(
  value: unknown,
  allowed: {
    genres: string[]
    moods: string[]
    characters: string[]
  }
): { genres: string[]; moods: string[]; characters: string[] } | null {
  if (!isRecord(value)) return null

  const genres = validateSubset(value.genres, allowed.genres)
  const moods = validateSubset(value.moods, allowed.moods)
  const characters = validateSubset(value.characters, allowed.characters)
  if (!genres || !moods || !characters) return null

  return { genres, moods, characters }
}

export function buildDeterministicHighlights(input: {
  genres: string[]
  moods: string[]
  characters: string[]
}): { genres: string[]; moods: string[]; characters: string[] } {
  return {
    genres: input.genres.slice(0, 5),
    moods: input.moods.slice(0, 5),
    characters: input.characters.slice(0, 5),
  }
}

export function getNormalizationAction(
  status: string,
  updatedAt: string | null | undefined,
  now = Date.now()
): "fetch_provider" | "normalize" | "wait" | "finalize" | "done" {
  if (status === "completed") return "done"
  if (status === "normalized") return "finalize"
  if (status === "cyanite_received") return "normalize"
  if (status === "normalizing") {
    const timestamp = updatedAt ? new Date(updatedAt).getTime() : Number.NaN
    return Number.isFinite(timestamp) && now - timestamp <= 2 * 60 * 1000 ? "wait" : "normalize"
  }
  return "fetch_provider"
}

function validateSubset(value: unknown, allowed: string[]): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return null
  const allowedSet = new Set(allowed)
  if (value.some((item) => !allowedSet.has(item))) return null
  return deduplicate(value)
}

function capitalizeWord(value: string): string {
  if (!value) return ""
  return `${value.charAt(0).toLocaleUpperCase()}${value.slice(1).toLocaleLowerCase()}`
}

function restoreKnownMusicTerms(value: string): string {
  return value
    .replace(/\bBpm\b/gi, "BPM")
    .replace(/\bDj\b/gi, "DJ")
    .replace(/\bEdm\b/gi, "EDM")
    .replace(/\bRnb\b/gi, "R&B")
    .replace(/\bR&b\b/gi, "R&B")
    .replace(/\bHip[ -]Hop\b/gi, "Hip-Hop")
    .replace(/\bLo[ -]Fi\b/gi, "Lo-Fi")
}

function deduplicate(values: string[]): string[] {
  const seen = new Set<string>()
  return values.filter((value) => {
    const key = value.toLocaleLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
