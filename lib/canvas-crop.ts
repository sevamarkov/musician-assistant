export const CANVAS_TARGET_WIDTH = 1080
export const CANVAS_TARGET_HEIGHT = 1920
export const CANVAS_TARGET_ASPECT = CANVAS_TARGET_WIDTH / CANVAS_TARGET_HEIGHT
export const CANVAS_MIN_ZOOM = 1
export const CANVAS_MAX_ZOOM = 3

export type CanvasCrop = {
  focusX: number
  focusY: number
  zoom: number
}

export type CanvasCropRegion = {
  left: number
  top: number
  width: number
  height: number
}

export function clampCanvasCrop(value: { focusX?: unknown; focusY?: unknown; zoom?: unknown } | null | undefined): CanvasCrop {
  return {
    focusX: clampUnit(value?.focusX),
    focusY: clampUnit(value?.focusY),
    zoom: clamp(value?.zoom, CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM, CANVAS_MIN_ZOOM),
  }
}

export function calculateCanvasCropRegion({
  width,
  height,
  crop,
}: {
  width: number
  height: number
  crop: { focusX?: unknown; focusY?: unknown; zoom?: unknown } | null | undefined
}): CanvasCropRegion {
  const safeWidth = Math.max(1, Math.round(width))
  const safeHeight = Math.max(1, Math.round(height))
  const normalized = clampCanvasCrop(crop)
  const sourceAspect = safeWidth / safeHeight
  const baseWidth = sourceAspect > CANVAS_TARGET_ASPECT
    ? safeHeight * CANVAS_TARGET_ASPECT
    : safeWidth
  const cropWidth = Math.max(1, Math.min(safeWidth, Math.round(baseWidth / normalized.zoom)))
  const cropHeight = Math.max(1, Math.min(safeHeight, Math.round(cropWidth / CANVAS_TARGET_ASPECT)))
  const fittedWidth = Math.max(1, Math.min(safeWidth, Math.round(cropHeight * CANVAS_TARGET_ASPECT)))
  const fittedHeight = Math.max(1, Math.min(safeHeight, Math.round(fittedWidth / CANVAS_TARGET_ASPECT)))
  const left = Math.round((safeWidth - fittedWidth) * normalized.focusX)
  const top = Math.round((safeHeight - fittedHeight) * normalized.focusY)

  return {
    left: Math.max(0, Math.min(safeWidth - fittedWidth, left)),
    top: Math.max(0, Math.min(safeHeight - fittedHeight, top)),
    width: fittedWidth,
    height: fittedHeight,
  }
}

function clampUnit(value: unknown): number {
  return clamp(value, 0, 1, 0.5)
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}
