export type KlingCanvasSourceType = "album_art" | "artist_photo" | "release_banner"
export type BuildKlingCanvasPayloadInput = {
  imageUrl: string
  motionDirection: string
  sourceType: KlingCanvasSourceType
}

// TODO: Move this to an admin setting or environment variable when Kling generation becomes configurable.
const KLING_CANVAS_MODEL = "kling-v2-5-turbo"
// TODO: Move this to an admin setting or environment variable when tuning generation defaults.
const KLING_CANVAS_CFG_SCALE = 0.5
// The current project-level Kling connectivity test uses duration: "5".
// TODO: Verify current Kling image-to-video supported duration values before enabling generation.
// Preference order for Canvas is 6 if supported, then 5, then 8 when only 4/8 are supported.
const KLING_CANVAS_DURATION = "5"
export type KlingCanvasPayload = {
  model_name: string
  prompt: string
  mode: "std" | "pro"
  duration: typeof KLING_CANVAS_DURATION
  aspect_ratio: "9:16"
  cfg_scale: number
  image: string
}

export type KlingCanvasTextPayload = Omit<KlingCanvasPayload, "image">

export function buildKlingCanvasPayload({
  imageUrl,
  motionDirection,
  sourceType,
}: BuildKlingCanvasPayloadInput): KlingCanvasPayload {
  const trimmedImageUrl = imageUrl.trim()
  const trimmedMotionDirection = motionDirection.trim()

  if (!trimmedImageUrl) {
    throw new Error("Missing image URL.")
  }

  if (!trimmedMotionDirection) {
    throw new Error("Missing motion direction.")
  }

  return {
    model_name: KLING_CANVAS_MODEL,
    prompt: buildKlingCanvasPrompt({
      motionDirection: trimmedMotionDirection,
      sourceType,
    }),
    // Matches the temporary test route style. Switch to "pro" only if product/credits decision says so.
    mode: "std",
    duration: KLING_CANVAS_DURATION,
    // TODO: Confirm current Kling image-to-video field name/support for vertical 9:16.
    aspect_ratio: "9:16",
    cfg_scale: KLING_CANVAS_CFG_SCALE,
    // TODO: Confirm whether Kling expects "image", "image_url", or a file token for image-to-video requests.
    image: trimmedImageUrl,
    // TODO: Add a no-audio field only if the current Kling image-to-video API officially supports one.
  }
}

export function buildKlingCanvasTextPayload(motionDirection: string): KlingCanvasTextPayload {
  const trimmedMotionDirection = motionDirection.trim()

  if (!trimmedMotionDirection) {
    throw new Error("Missing motion direction.")
  }

  return {
    model_name: KLING_CANVAS_MODEL,
    prompt: [
      "Create a vertical visual designed as a smooth looping Spotify Canvas.",
      "The final frame should closely resemble the opening composition so replay feels continuous.",
      "Use one continuous scene with smooth, cyclical motion and no cuts.",
      "Avoid captions, logos, text overlays, chaotic camera movement, irreversible transformations, and unrelated new subjects.",
      "",
      "Creative direction:",
      trimmedMotionDirection,
    ].join("\n"),
    mode: "std",
    duration: KLING_CANVAS_DURATION,
    aspect_ratio: "9:16",
    cfg_scale: KLING_CANVAS_CFG_SCALE,
  }
}

function buildKlingCanvasPrompt({
  motionDirection,
  sourceType,
}: {
  motionDirection: string
  sourceType: KlingCanvasSourceType
}): string {
  const sourceSpecificInstructions = [
    sourceType === "artist_photo"
      ? "Preserve face identity and avoid facial distortion."
      : null,
  ].filter(Boolean)

  return [
    "Preservation:",
    "Preserve the original image composition and keep the main subject recognizable.",
    "",
    "Loop requirement:",
    "Create a smooth looping Spotify Canvas. Motion should be cyclical rather than directional. The final frame should closely resemble the opening composition so replay feels continuous.",
    "",
    "Prefer naturally repeating motion such as:",
    "- breathing atmosphere",
    "- pulsing light",
    "- drifting particles",
    "- oscillating movement",
    "- subtle parallax",
    "- gentle push-and-return camera movement",
    "- soft environmental motion",
    "",
    "Avoid:",
    "- one-way camera travel",
    "- continuous rotation",
    "- camera orbits",
    "- aggressive zooms",
    "- irreversible transformations",
    "- dramatic perspective shifts",
    "- large subject displacement",
    "- motion that ends in a different composition than it started",
    "",
    "Motion safety:",
    "Use smooth continuous visual motion. Avoid scene cuts, one-way camera travel, irreversible transformations, chaotic camera movement, and unrelated new subjects.",
    "",
    "Overlay/text safety:",
    "Avoid text overlays, logo overlays, captions, and typography warping.",
    "",
    ...sourceSpecificInstructions,
    "",
    "User motion direction:",
    motionDirection,
  ].join("\n")
}
