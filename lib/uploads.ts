const MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"])

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
}

export function validateImageUpload(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return "Please choose a JPG, PNG, WebP, or GIF image."
  }

  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return "Please choose an image smaller than 4 MB."
  }

  return null
}

export function getImageExtension(file: Pick<File, "type">): string {
  return IMAGE_EXTENSIONS[file.type] ?? "jpg"
}
