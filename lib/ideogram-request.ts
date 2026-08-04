export type IdeogramColorPalette = {
  members: Array<{
    color_hex: string
    color_weight?: number
  }>
}

export type IdeogramRequestFields = {
  prompt: string
  aspectRatio: "1x1" | "4x5" | "9x16" | "16x9"
  count: number
  styleType?: "AUTO" | "GENERAL" | "REALISTIC" | "DESIGN" | "FICTION"
  negativePrompt?: string
  colorPalette?: IdeogramColorPalette
  styleReferenceImages?: Array<{
    blob: Blob
    filename: string
  }>
}

export function buildIdeogramFormData({
  prompt,
  aspectRatio,
  count,
  styleType = "DESIGN",
  negativePrompt,
  colorPalette,
  styleReferenceImages,
}: IdeogramRequestFields): FormData {
  const formData = new FormData()
  formData.append("prompt", prompt)
  formData.append("rendering_speed", "TURBO")
  formData.append("aspect_ratio", aspectRatio)
  formData.append("style_type", styleType)
  formData.append("num_images", String(count))
  formData.append("magic_prompt", "AUTO")
  if (negativePrompt) formData.append("negative_prompt", negativePrompt)
  if (colorPalette?.members.length) {
    formData.append("color_palette", JSON.stringify(colorPalette))
  }
  for (const image of styleReferenceImages ?? []) {
    formData.append("style_reference_images", image.blob, image.filename)
  }
  return formData
}
