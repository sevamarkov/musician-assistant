import "server-only"

const MAX_EXTERNAL_VIDEO_BYTES = 100 * 1024 * 1024
const EXTERNAL_VIDEO_DOWNLOAD_TIMEOUT_MS = 120_000

export async function downloadExternalMp4(sourceUrl: string): Promise<Buffer> {
  const url = new URL(sourceUrl)
  if (url.protocol !== "https:") throw new Error("External video URL must use HTTPS.")

  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(EXTERNAL_VIDEO_DOWNLOAD_TIMEOUT_MS),
  })

  if (!response.ok || !response.url.startsWith("https://")) {
    throw new Error("External video download failed.")
  }

  const contentType = response.headers.get("content-type")?.split(";")[0].trim()
  const declaredSize = Number(response.headers.get("content-length"))
  if (contentType && contentType !== "video/mp4" && contentType !== "application/octet-stream") {
    throw new Error("External file is not an MP4 video.")
  }
  if (Number.isFinite(declaredSize) && declaredSize > MAX_EXTERNAL_VIDEO_BYTES) {
    throw new Error("External video is too large.")
  }

  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_EXTERNAL_VIDEO_BYTES) {
    throw new Error("External video is empty or too large.")
  }

  return bytes
}
