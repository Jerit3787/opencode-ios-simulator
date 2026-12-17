import { deflateSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import {
  annotateScreenshot,
  decodePng,
  encodeRgbaPngBase64,
  type AnnotateStroke,
} from "./annotate"

function solidRaw(width: number, height: number, rgba: [number, number, number, number]) {
  const data = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rgba[0]
    data[i * 4 + 1] = rgba[1]
    data[i * 4 + 2] = rgba[2]
    data[i * 4 + 3] = rgba[3]
  }
  return data
}

function solidPng(width: number, height: number, rgba: [number, number, number, number]) {
  return encodeRgbaPngBase64(width, height, solidRaw(width, height, rgba))
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 4, "ascii")
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

function rgbPng(width: number, height: number, rgb: [number, number, number]) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const offset = y * (width * 3 + 1)
    raw[offset] = 0
    for (let x = 0; x < width; x += 1) {
      raw[offset + 1 + x * 3] = rgb[0]
      raw[offset + 2 + x * 3] = rgb[1]
      raw[offset + 3 + x * 3] = rgb[2]
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64")
}

function pixel(png: string, x: number, y: number) {
  const decoded = decodePng(Buffer.from(png, "base64"))
  const index = (y * decoded.width + x) * 4
  return [
    decoded.data[index],
    decoded.data[index + 1],
    decoded.data[index + 2],
    decoded.data[index + 3],
  ]
}

describe("annotateScreenshot", () => {
  it("round-trips a PNG and reports its dimensions", () => {
    const png = solidPng(6, 4, [10, 20, 30, 255])
    const result = annotateScreenshot({ png, strokes: [] })
    expect(result.width).toBe(6)
    expect(result.height).toBe(4)
    expect(pixel(result.png, 3, 2)).toEqual([10, 20, 30, 255])
  })

  it("accepts a data URL PNG", () => {
    const png = `data:image/png;base64,${solidPng(2, 2, [255, 255, 255, 255])}`
    const result = annotateScreenshot({ png, strokes: [] })
    expect(result.width).toBe(2)
    expect(result.height).toBe(2)
  })

  it("decodes RGB PNGs and returns RGBA PNG output", () => {
    const result = annotateScreenshot({
      png: rgbPng(3, 2, [12, 34, 56]),
      strokes: [],
    })
    expect(result.width).toBe(3)
    expect(result.height).toBe(2)
    expect(pixel(result.png, 0, 0)).toEqual([12, 34, 56, 255])
    expect(pixel(result.png, 2, 1)).toEqual([12, 34, 56, 255])
  })

  it("draws a pen dot and a line in the requested color", () => {
    const png = solidPng(20, 20, [255, 255, 255, 255])
    const strokes: AnnotateStroke[] = [
      { color: "#ff0000", width: 4, points: [{ x: 4, y: 4 }] },
      { color: "#0000ff", width: 4, points: [{ x: 3, y: 14 }, { x: 17, y: 14 }] },
    ]
    const result = annotateScreenshot({ png, strokes })
    expect(pixel(result.png, 4, 4)).toEqual([255, 0, 0, 255])
    expect(pixel(result.png, 10, 14)).toEqual([0, 0, 255, 255])
    expect(pixel(result.png, 10, 5)).toEqual([255, 255, 255, 255])
  })

  it("dims outside the crop and draws a border for the preview", () => {
    const png = solidPng(20, 20, [200, 200, 200, 255])
    const result = annotateScreenshot({
      png,
      strokes: [],
      crop: { x: 5, y: 5, width: 10, height: 10 },
    })
    expect(result.width).toBe(20)
    expect(result.height).toBe(20)
    expect(pixel(result.png, 2, 2)).toEqual([110, 110, 110, 255])
    expect(pixel(result.png, 10, 10)).toEqual([200, 200, 200, 255])
    const border = pixel(result.png, 5, 10)
    expect(border[2]).toBeGreaterThan(border[0]!)
    expect(border[0]).toBeLessThan(120)
  })

  it("applies a crop after compositing strokes", () => {
    const png = solidPng(20, 20, [255, 255, 255, 255])
    const result = annotateScreenshot({
      png,
      strokes: [{ color: "#ff0000", width: 4, points: [{ x: 6, y: 6 }] }],
      crop: { x: 5, y: 5, width: 10, height: 10 },
      applyCrop: true,
    })
    expect(result.width).toBe(10)
    expect(result.height).toBe(10)
    expect(pixel(result.png, 1, 1)).toEqual([255, 0, 0, 255])
    expect(pixel(result.png, 8, 8)).toEqual([255, 255, 255, 255])
  })

  it("rejects non-PNG input and missing crop areas with readable errors", () => {
    expect(() => annotateScreenshot({ png: "", strokes: [] })).toThrow(/empty/i)
    expect(() =>
      annotateScreenshot({
        png: Buffer.from("not a png at all").toString("base64"),
        strokes: [],
      }),
    ).toThrow(/not a PNG/i)
    expect(() =>
      annotateScreenshot({
        png: solidPng(8, 8, [0, 0, 0, 255]),
        strokes: [],
        applyCrop: true,
      }),
    ).toThrow(/crop/i)
    expect(() =>
      annotateScreenshot({
        png: solidPng(8, 8, [0, 0, 0, 255]),
        strokes: [],
        crop: { x: 2, y: 2, width: 0, height: 0 },
        applyCrop: true,
      }),
    ).toThrow(/crop/i)
  })
})
