import "server-only"
import {
  buildIdeogramFormData,
  type IdeogramColorPalette,
} from "@/lib/ideogram-request"

const IDEOGRAM_GENERATE_URL = "https://api.ideogram.ai/v1/ideogram-v3/generate"
const GENERATION_TIMEOUT_MS = 45_000

type GenerateIdeogramImagesInput = {
  apiKey: string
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

type IdeogramImage = {
  url: string
}

export class IdeogramGenerationError extends Error {
  status: number | null
  providerDetails: unknown

  constructor(message: string, status: number | null = null, providerDetails: unknown = null) {
    super(message)
    this.name = "IdeogramGenerationError"
    this.status = status
    this.providerDetails = providerDetails
  }
}

export function isIdeogramReferenceRejection(error: unknown): error is IdeogramGenerationError {
  return error instanceof IdeogramGenerationError && (error.status === 400 || error.status === 403)
}

export async function generateIdeogramImages({
  apiKey,
  prompt,
  aspectRatio,
  count,
  styleType,
  negativePrompt,
  colorPalette,
  styleReferenceImages,
}: GenerateIdeogramImagesInput): Promise<IdeogramImage[]> {
  const formData = buildIdeogramFormData({
    prompt,
    aspectRatio,
    count,
    styleType,
    negativePrompt,
    colorPalette,
    styleReferenceImages,
  })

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
    const providerMessage = getProviderMessage(result)
    console.error("Ideogram generation request failed", { status: response.status, providerMessage, result })
    throw new IdeogramGenerationError(
      providerMessage
        ? `The image provider could not complete this request: ${providerMessage}`
        : "The image provider could not complete this request. Please try again.",
      response.status,
      result
    )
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

function getProviderMessage(result: unknown): string {
  if (!result || typeof result !== "object" || Array.isArray(result)) return ""

  const record = result as Record<string, unknown>
  const candidates = [
    record.message,
    record.error,
    record.detail,
    record.details,
  ]

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 300)
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const nested = getProviderMessage(candidate)
      if (nested) return nested
    }
  }

  return ""
}
