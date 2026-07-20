import "server-only"

const IDEOGRAM_GENERATE_URL = "https://api.ideogram.ai/v1/ideogram-v3/generate"
const GENERATION_TIMEOUT_MS = 45_000

type GenerateIdeogramImagesInput = {
  apiKey: string
  prompt: string
  aspectRatio: "1x1" | "4x5" | "9x16"
  count: number
}

type IdeogramImage = {
  url: string
}

export class IdeogramGenerationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "IdeogramGenerationError"
  }
}

export async function generateIdeogramImages({
  apiKey,
  prompt,
  aspectRatio,
  count,
}: GenerateIdeogramImagesInput): Promise<IdeogramImage[]> {
  const formData = new FormData()
  formData.append("prompt", prompt)
  formData.append("rendering_speed", "TURBO")
  formData.append("aspect_ratio", aspectRatio)
  formData.append("style_type", "DESIGN")
  formData.append("num_images", String(count))
  formData.append("magic_prompt", "AUTO")

  let response: Response
  try {
    response = await fetch(IDEOGRAM_GENERATE_URL, {
      method: "POST",
      headers: { "Api-Key": apiKey },
      body: formData,
      signal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
    })
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError"
    throw new IdeogramGenerationError(
      timedOut
        ? "Image generation timed out. Please try again."
        : "The image provider could not be reached. Please try again."
    )
  }

  const result = await response.json().catch(() => null)
  if (!response.ok) {
    console.error("Ideogram generation request failed", { status: response.status })
    throw new IdeogramGenerationError("The image provider could not complete this request. Please try again.")
  }

  const images = Array.isArray(result?.data)
    ? result.data.filter((image: unknown): image is IdeogramImage => {
        if (!image || typeof image !== "object") return false
        return typeof (image as { url?: unknown }).url === "string"
      })
    : []

  if (images.length === 0) {
    throw new IdeogramGenerationError("The image provider returned no images. Please try again.")
  }

  return images
}
