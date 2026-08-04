import type { ReleaseProject } from "../types/release.ts"

export const RELEASE_AUDIO_BUCKET = "release-audio"
export const MAX_RELEASE_AUDIO_BYTES = 100 * 1024 * 1024
export const BETA_RELEASE_PROJECT_LIMIT_MESSAGE_PREFIX =
  "Beta access currently includes one release project per month."

export const RELEASE_SELECT_COLUMNS = [
  "id",
  "user_id",
  "artist_id",
  "title",
  "slug",
  "status",
  "release_date",
  "audio_storage_path",
  "audio_original_filename",
  "audio_file_size",
  "created_at",
  "updated_at",
].join(", ")

export function buildReleaseSlug(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

  return slug || "untitled-release"
}

export function buildReleaseSlugWithId(baseSlug: string, releaseId: string): string {
  return `${baseSlug}-${releaseId.replace(/-/g, "").slice(0, 6)}`
}

export function buildUniqueReleaseSlug(baseSlug: string, releaseId: string, duplicateExists: boolean): string {
  if (!duplicateExists) return baseSlug

  return buildReleaseSlugWithId(baseSlug, releaseId)
}

export function sanitizeStorageFilename(filename: string): string {
  const cleanName = filename
    .trim()
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")

  return cleanName || "audio.mp3"
}

export function isMp3File(file: File): boolean {
  const lowerName = file.name.toLowerCase()

  return file.size > 0
    && file.size <= MAX_RELEASE_AUDIO_BYTES
    && lowerName.endsWith(".mp3")
    && (!file.type || file.type === "audio/mpeg" || file.type === "audio/mp3")
}

export function formatReleaseDate(value: string | null): string {
  if (!value) return "No release date"

  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return "No release date"

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

export function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "Not available"

  const units = ["B", "KB", "MB", "GB"]
  let size = bytes
  let unitIndex = 0

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }

  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

export function getAudioUploadStatus(release: Pick<ReleaseProject, "audio_storage_path">): string {
  return release.audio_storage_path ? "Audio uploaded" : "Audio missing"
}

export type ArtistUserRole = "beta_tester" | "admin" | "normal_user"

export type BetaReleaseProjectAllowance = {
  isLimited: boolean
  usedThisMonth: boolean
  statusText: string
  disabledReason: string
  nextProjectDateLabel: string
}

export function getUtcMonthStart(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

export function getNextUtcMonthStart(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
}

export function formatUtcMonthDay(date: Date): string {
  return new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
  }).format(date)
}

export function getBetaReleaseProjectLimitMessage(date = new Date()): string {
  return `${BETA_RELEASE_PROJECT_LIMIT_MESSAGE_PREFIX} Your next project opens on ${formatUtcMonthDay(getNextUtcMonthStart(date))}.`
}

export function getBetaReleaseProjectAllowance(
  userRole: ArtistUserRole | string | null | undefined,
  releases: Pick<ReleaseProject, "created_at">[],
  now = new Date(),
): BetaReleaseProjectAllowance | null {
  if (userRole !== "beta_tester") return null

  const monthStart = getUtcMonthStart(now).getTime()
  const usedThisMonth = releases.some((release) => {
    if (!release.created_at) return false

    const createdAt = Date.parse(release.created_at)
    return Number.isFinite(createdAt) && createdAt >= monthStart
  })
  const disabledReason = usedThisMonth ? getBetaReleaseProjectLimitMessage(now) : ""

  return {
    isLimited: true,
    usedThisMonth,
    statusText: usedThisMonth
      ? "1 of 1 release project used this month"
      : "1 release project available this month",
    disabledReason,
    nextProjectDateLabel: formatUtcMonthDay(getNextUtcMonthStart(now)),
  }
}

export function mapReleaseInsertError(error: { code?: string | null; message?: string | null } | null | undefined, now = new Date()): string | null {
  if (!error) return null

  const message = error.message?.toLowerCase() ?? ""
  const looksLikeBetaLimit =
    (
      error.code === "P0001" &&
      message.includes("release") &&
      (message.includes("month") || message.includes("limit") || message.includes("beta"))
    ) ||
    (
      message.includes("beta") &&
      message.includes("release") &&
      message.includes("month")
    ) ||
    (
      message.includes("release project") &&
      message.includes("limit")
    )

  return looksLikeBetaLimit ? getBetaReleaseProjectLimitMessage(now) : null
}
