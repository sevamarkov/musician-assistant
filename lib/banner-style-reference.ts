const MAX_STYLE_REFERENCE_BYTES = 10 * 1024 * 1024
const SUPPORTED_STYLE_REFERENCE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])

export function getOwnedFinalAlbumArtPath({
  userId,
  releaseId,
  status,
  storagePath,
}: {
  userId: string
  releaseId: string
  status: string | null | undefined
  storagePath: string | null | undefined
}): string | null {
  const path = status === "completed" ? storagePath?.trim() : null
  const expectedPrefix = `${userId}/${releaseId}/artwork/final-`
  return path?.startsWith(expectedPrefix) ? path : null
}

export async function prepareAlbumArtStyleReference(
  data: Blob,
  storagePath: string
): Promise<{ blob: Blob; filename: string } | null> {
  if (data.size <= 0 || data.size > MAX_STYLE_REFERENCE_BYTES) return null

  const extension = storagePath.split(".").at(-1)?.toLocaleLowerCase()
  const normalizedExtension = extension === "jpg" ? "jpeg" : extension
  const inferredType = normalizedExtension === "jpeg"
    ? "image/jpeg"
    : normalizedExtension === "png"
      ? "image/png"
      : normalizedExtension === "webp"
        ? "image/webp"
        : null
  if (!inferredType) return null

  const reportedType = data.type.toLocaleLowerCase()
  if (reportedType && reportedType !== "application/octet-stream" && !SUPPORTED_STYLE_REFERENCE_TYPES.has(reportedType)) {
    return null
  }
  const contentType = SUPPORTED_STYLE_REFERENCE_TYPES.has(reportedType) ? reportedType : inferredType
  const blob = reportedType === contentType
    ? data
    : new Blob([await data.arrayBuffer()], { type: contentType })

  return {
    blob,
    filename: `album-art-reference.${normalizedExtension}`,
  }
}
