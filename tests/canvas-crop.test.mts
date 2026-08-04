import assert from "node:assert/strict"
import test from "node:test"
import { calculateCanvasCropRegion, clampCanvasCrop } from "../lib/canvas-crop.ts"

test("uses a centered minimum crop for square, wide, and portrait sources", () => {
  const square = calculateCanvasCropRegion({ width: 1000, height: 1000, crop: { focusX: 0.5, focusY: 0.5, zoom: 1 } })
  const wide = calculateCanvasCropRegion({ width: 1920, height: 1080, crop: { focusX: 0.5, focusY: 0.5, zoom: 1 } })
  const portrait = calculateCanvasCropRegion({ width: 900, height: 1600, crop: { focusX: 0.5, focusY: 0.5, zoom: 1 } })

  for (const region of [square, wide, portrait]) {
    assert.equal(Math.abs(region.width / region.height - 9 / 16) < 0.01, true)
    assert.equal(region.left >= 0 && region.top >= 0, true)
  }
})

test("repositions and zooms while clamping to source boundaries", () => {
  const left = calculateCanvasCropRegion({ width: 1920, height: 1080, crop: { focusX: 0, focusY: 0, zoom: 1 } })
  const right = calculateCanvasCropRegion({ width: 1920, height: 1080, crop: { focusX: 1, focusY: 1, zoom: 1 } })
  const zoomed = calculateCanvasCropRegion({ width: 1920, height: 1080, crop: { focusX: 1, focusY: 1, zoom: 2 } })

  assert.equal(left.left, 0)
  assert.equal(right.left + right.width, 1920)
  assert.equal(zoomed.width < right.width, true)
  assert.equal(zoomed.left + zoomed.width <= 1920, true)
  assert.equal(zoomed.top + zoomed.height <= 1080, true)
})

test("sanitizes malformed crop values", () => {
  assert.deepEqual(clampCanvasCrop({ focusX: Number.NaN, focusY: Infinity, zoom: -10 }), { focusX: 0.5, focusY: 0.5, zoom: 1 })
  assert.deepEqual(clampCanvasCrop({ focusX: 4, focusY: -1, zoom: 99 }), { focusX: 1, focusY: 0, zoom: 3 })
})
