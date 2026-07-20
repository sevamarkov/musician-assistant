import { ArtistProfile, ArtistType } from "@/types/artist"

export const ARTIST_TYPES: readonly ArtistType[] = [
  "singer/songwriter",
  "producer",
  "band",
  "instrumentalist",
] as const

export const GENRE_GROUPS = [
  {
    label: "Pop & Rock",
    options: ["Pop", "Indie Pop", "Rock", "Alternative Rock", "Pop Rock", "Punk"] as const,
  },
  {
    label: "Hip-Hop & R&B",
    options: ["Hip-Hop", "Trap", "R&B", "Soul", "Neo-Soul", "Drill"] as const,
  },
  {
    label: "Electronic",
    options: ["Electronic", "House", "Techno", "EDM", "Ambient", "Drum & Bass"] as const,
  },
  {
    label: "Acoustic & Traditional",
    options: ["Folk", "Country", "Blues", "Bluegrass", "Americana", "Singer-Songwriter"] as const,
  },
  {
    label: "Jazz & Classical",
    options: ["Jazz", "Smooth Jazz", "Classical", "Orchestral", "Film Score", "Instrumental"] as const,
  },
] as const

export const GENRE_OPTIONS = GENRE_GROUPS.flatMap((group) => group.options)

export function normalizeGenres(genres: ArtistProfile["genres"]): string[] {
  if (Array.isArray(genres)) return genres
  if (typeof genres !== "string") return []

  const trimmed = genres.trim()
  if (!trimmed) return []

  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string")
    }
  } catch {
    // Fallback to comma-separated parsing.
  }

  return trimmed
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

export function buildAvatarPath(userId: string, file: File): string {
  const extensionsByMimeType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  }
  const fileExt = extensionsByMimeType[file.type] ?? "jpg"
  return `${userId}/avatar.${fileExt}`
}
