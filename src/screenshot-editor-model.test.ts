import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const {
  appendStrokePoint,
  clampPoint,
  imagePoint,
  normalizeCrop,
  normalizedImagePoint,
  penWidth,
  pngDimensions,
} = requireGui("../gui/screenshot-editor-model.js") as any

describe("screenshot editor geometry (gui/screenshot-editor-model.js)", () => {
  it("maps a scaled canvas rect back to image pixels", () => {
    expect(
      imagePoint(
        250,
        150,
        { left: 100, top: 50, width: 300, height: 200 },
        1200,
        800,
      ),
    ).toEqual({ x: 600, y: 400 })
  })

  it("clamps points outside the image", () => {
    expect(
      imagePoint(
        -100,
        9999,
        { left: 100, top: 50, width: 300, height: 200 },
        1200,
        800,
      ),
    ).toEqual({ x: 0, y: 800 })
    expect(clampPoint({ x: -20, y: 900 }, 1200, 800)).toEqual({
      x: 0,
      y: 800,
    })
  })

  it("normalizes a reverse crop drag and clamps it to the image", () => {
    expect(
      normalizeCrop({ x: 900, y: 700 }, { x: 200, y: 100 }, 1000, 800),
    ).toEqual({ x: 200, y: 100, width: 700, height: 600 })
    expect(
      normalizeCrop({ x: 1200, y: 900 }, { x: 900, y: 600 }, 1000, 800),
    ).toEqual({ x: 900, y: 600, width: 100, height: 200 })
  })

  it("rejects crops smaller than the minimum", () => {
    expect(normalizeCrop({ x: 10, y: 10 }, { x: 15, y: 40 }, 1000, 800)).toBeUndefined()
    expect(normalizeCrop({ x: 0, y: 0 }, { x: 0, y: 0 }, 1000, 800)).toBeUndefined()
  })

  it("scales the pen width with the image and clamps it", () => {
    expect(penWidth(300)).toBe(3)
    expect(penWidth(1080)).toBe(6)
    expect(penWidth(4000)).toBe(12)
  })

  it("maps normalized surface points to image pixels", () => {
    expect(normalizedImagePoint(0.5, 0.25, 1000, 800)).toEqual({ x: 500, y: 200 })
    expect(normalizedImagePoint(-1, 2, 1000, 800)).toEqual({ x: 0, y: 800 })
  })

  it("drops stroke points that barely moved", () => {
    const stroke = { color: "#ff0000", width: 4, points: [{ x: 10, y: 10 }] }
    expect(appendStrokePoint(stroke, { x: 10.1, y: 10.1 })).toBe(false)
    expect(appendStrokePoint(stroke, { x: 12, y: 10 })).toBe(true)
    expect(stroke.points).toHaveLength(2)
  })

  it("reads PNG dimensions from the IHDR chunk", () => {
    const onePixel =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII="
    expect(pngDimensions(onePixel)).toEqual({ width: 1, height: 1 })
    expect(pngDimensions(`data:image/png;base64,${onePixel}`)).toEqual({
      width: 1,
      height: 1,
    })
    expect(pngDimensions("not-a-png")).toBeUndefined()
    expect(pngDimensions("")).toBeUndefined()
  })
})
