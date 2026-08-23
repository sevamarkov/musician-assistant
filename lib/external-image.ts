import "server-only"

const MAX_EXTERNAL_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_EXTERNAL_IMAGE_PIXELS = 40_000_000
const DOWNLOAD_TIMEOUT_MS = 20_000
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif"])
const ALLOWED_IMAGE_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"])

export type DownloadedExternalImage = {
  bytes: Buffer
  contentType: string
  extension: string
}

export async function downloadExternalImage(sourceUrl: string): Promise<DownloadedExternalImage> {
  const url = new URL(sourceUrl)
  if (url.protocol !== "https:") {
    throw new Error("External image URL must use HTTPS.")
  }

  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  })

  if (!response.ok || !response.url.startsWith("https://")) {
    throw new Error("External image download failed.")
  }

  const contentType = normalizeImageContentType(response.headers.get("content-type"))
  if (!contentType) {
    throw new Error("External file is not a supported image.")
  }

  const declaredSize = Number(response.headers.get("content-length"))
  if (Number.isFinite(declaredSize) && declaredSize > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new Error("External image is too large.")
  }

  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new Error("External image is empty or too large.")
  }

  return {
    bytes,
    contentType,
    extension: getImageExtension(contentType),
  }
}

export async function downloadExternalImageAsWebp(sourceUrl: string): Promise<Buffer> {
  const { default: sharp } = await import("sharp")
  const url = new URL(sourceUrl)
  if (url.protocol !== "https:") {
    throw new Error("External image URL must use HTTPS.")
  }

  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  })

  if (!response.ok || !response.url.startsWith("https://")) {
    throw new Error("External image download failed.")
  }

  const declaredSize = Number(response.headers.get("content-length"))
  if (Number.isFinite(declaredSize) && declaredSize > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new Error("External image is too large.")
  }

  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new Error("External image is empty or too large.")
  }

  const image = sharp(bytes, {
    failOn: "error",
    limitInputPixels: MAX_EXTERNAL_IMAGE_PIXELS,
  })
  const metadata = await image.metadata()

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format) || !metadata.width || !metadata.height) {
    throw new Error("External file is not a supported image.")
  }

  return image.rotate().webp({ quality: 92 }).toBuffer()
}

function normalizeImageContentType(value: string | null): string | null {
  const contentType = value?.split(";")[0]?.trim().toLowerCase()
  return contentType && ALLOWED_IMAGE_CONTENT_TYPES.has(contentType) ? contentType : null
}

function getImageExtension(contentType: string): string {
  if (contentType === "image/jpeg") return "jpg"
  if (contentType === "image/png") return "png"
  if (contentType === "image/webp") return "webp"
  if (contentType === "image/gif") return "gif"
  if (contentType === "image/avif") return "avif"
  return "img"
}
