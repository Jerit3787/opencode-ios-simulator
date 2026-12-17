import { deflateSync, inflateSync } from "node:zlib"

export type AnnotatePoint = { x: number; y: number }

export type AnnotateStroke = {
  color: string
  width: number
  points: readonly AnnotatePoint[]
}

export type AnnotateRect = {
  x: number
  y: number
  width: number
  height: number
}

export type AnnotateInput = {
  png: string
  strokes?: readonly AnnotateStroke[]
  crop?: AnnotateRect
  applyCrop?: boolean
}

export type AnnotatedPng = {
  png: string
  width: number
  height: number
}

type DecodedPng = {
  width: number
  height: number
  data: Buffer
}

type Rgba = [number, number, number, number]

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const MAX_DIMENSION = 16_384
const MAX_PIXELS = 40_000_000

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 4, "ascii")
  data.copy(out, 8)
  const crcInput = out.subarray(4, 8 + data.length)
  out.writeUInt32BE(crc32(crcInput), 8 + data.length)
  return out
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function channelsForColorType(colorType: number): number {
  switch (colorType) {
    case 0:
      return 1
    case 2:
      return 3
    case 3:
      return 1
    case 4:
      return 2
    case 6:
      return 4
    default:
      throw new Error(`Unsupported PNG color type ${colorType}.`)
  }
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft
  const pa = Math.abs(p - left)
  const pb = Math.abs(p - up)
  const pc = Math.abs(p - upLeft)
  if (pa <= pb && pa <= pc) return left
  if (pb <= pc) return up
  return upLeft
}

function decodeBase64(text: string): Buffer {
  if (typeof text !== "string" || text.trim() === "") {
    throw new Error("The screenshot is empty.")
  }
  let payload = text.trim()
  if (payload.startsWith("data:")) {
    const comma = payload.indexOf(",")
    if (comma >= 0) payload = payload.slice(comma + 1)
  }
  return Buffer.from(payload, "base64")
}

export function decodePng(buffer: Buffer): DecodedPng {
  if (
    buffer.length < 8 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    throw new Error("The screenshot is not a PNG.")
  }
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 8
  let colorType = 6
  let interlace = 0
  let palette: Buffer | undefined
  let transparency: Buffer | undefined
  const idat: Buffer[] = []
  let sawHeader = false

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    if (offset + 12 + length > buffer.length) {
      throw new Error("The PNG is truncated.")
    }
    const type = buffer.toString("ascii", offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    offset += 12 + length
    if (type === "IHDR") {
      if (length < 13) throw new Error("The PNG header is invalid.")
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]!
      colorType = data[9]!
      const compression = data[10]!
      const filter = data[11]!
      interlace = data[12]!
      if (width <= 0 || height <= 0 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
        throw new Error("The PNG dimensions are unsupported.")
      }
      if (width * height > MAX_PIXELS) {
        throw new Error("The PNG is too large to annotate.")
      }
      if (bitDepth !== 8) {
        throw new Error(`Unsupported PNG bit depth ${bitDepth}.`)
      }
      if (compression !== 0 || filter !== 0) {
        throw new Error("Unsupported PNG compression or filter method.")
      }
      if (interlace !== 0) {
        throw new Error("Interlaced PNGs are not supported.")
      }
      sawHeader = true
    } else if (type === "PLTE") {
      palette = Buffer.from(data)
    } else if (type === "tRNS") {
      transparency = Buffer.from(data)
    } else if (type === "IDAT") {
      idat.push(Buffer.from(data))
    } else if (type === "IEND") {
      break
    }
  }

  if (!sawHeader || width <= 0 || height <= 0 || idat.length === 0) {
    throw new Error("The PNG is missing image data.")
  }
  const channels = channelsForColorType(colorType)
  const stride = width * channels
  const expected = (stride + 1) * height
  let inflated: Buffer
  try {
    inflated = inflateSync(Buffer.concat(idat))
  } catch {
    throw new Error("The PNG image data could not be decompressed.")
  }
  if (inflated.length < expected) {
    throw new Error("The PNG image data is incomplete.")
  }

  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1)
    const filter = inflated[rowStart]!
    const outOffset = y * stride
    for (let x = 0; x < stride; x += 1) {
      const raw = inflated[rowStart + 1 + x]!
      const left = x >= channels ? pixels[outOffset + x - channels]! : 0
      const up = y > 0 ? pixels[outOffset - stride + x]! : 0
      const upLeft =
        y > 0 && x >= channels ? pixels[outOffset - stride + x - channels]! : 0
      let value: number
      switch (filter) {
        case 0:
          value = raw
          break
        case 1:
          value = raw + left
          break
        case 2:
          value = raw + up
          break
        case 3:
          value = raw + ((left + up) >> 1)
          break
        case 4:
          value = raw + paeth(left, up, upLeft)
          break
        default:
          throw new Error(`Unsupported PNG filter ${filter}.`)
      }
      pixels[outOffset + x] = value & 0xff
    }
  }

  const rgba = Buffer.alloc(width * height * 4)
  if (colorType === 6) {
    pixels.copy(rgba)
  } else if (colorType === 2) {
    for (let i = 0, p = 0; i < width * height; i += 1, p += 3) {
      const o = i * 4
      rgba[o] = pixels[p]!
      rgba[o + 1] = pixels[p + 1]!
      rgba[o + 2] = pixels[p + 2]!
      rgba[o + 3] = 255
    }
  } else if (colorType === 0) {
    for (let i = 0; i < width * height; i += 1) {
      const gray = pixels[i]!
      const o = i * 4
      rgba[o] = gray
      rgba[o + 1] = gray
      rgba[o + 2] = gray
      rgba[o + 3] = 255
    }
  } else if (colorType === 4) {
    for (let i = 0, p = 0; i < width * height; i += 1, p += 2) {
      const gray = pixels[p]!
      const o = i * 4
      rgba[o] = gray
      rgba[o + 1] = gray
      rgba[o + 2] = gray
      rgba[o + 3] = pixels[p + 1]!
    }
  } else if (colorType === 3) {
    if (!palette) throw new Error("The PNG palette is missing.")
    for (let i = 0; i < width * height; i += 1) {
      const index = pixels[i]!
      const paletteOffset = index * 3
      if (paletteOffset + 2 >= palette.length) {
        throw new Error("The PNG palette is invalid.")
      }
      const o = i * 4
      rgba[o] = palette[paletteOffset]!
      rgba[o + 1] = palette[paletteOffset + 1]!
      rgba[o + 2] = palette[paletteOffset + 2]!
      rgba[o + 3] =
        transparency && index < transparency.length ? transparency[index]! : 255
    }
  }

  return { width, height, data: rgba }
}

export function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    throw new Error("Invalid RGBA image for PNG encoding.")
  }
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

function parseColor(value: string): Rgba {
  const text = typeof value === "string" ? value.trim() : ""
  const match = /^#([0-9a-fA-F]{3,8})$/.exec(text)
  if (!match) return [0, 0, 0, 255]
  let hex = match[1]!
  if (hex.length === 3 || hex.length === 4) {
    hex = [...hex].map((part) => part + part).join("")
  }
  if (hex.length === 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      255,
    ]
  }
  if (hex.length === 8) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      parseInt(hex.slice(6, 8), 16),
    ]
  }
  return [0, 0, 0, 255]
}

function blendPixel(
  data: Buffer,
  width: number,
  height: number,
  x: number,
  y: number,
  color: Rgba,
  coverage: number,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  if (coverage <= 0) return
  const sourceAlpha = clamp((color[3] / 255) * coverage, 0, 1)
  if (sourceAlpha <= 0) return
  const index = (y * width + x) * 4
  const destAlpha = data[index + 3]! / 255
  const outAlpha = sourceAlpha + destAlpha * (1 - sourceAlpha)
  if (outAlpha <= 0) {
    data[index] = 0
    data[index + 1] = 0
    data[index + 2] = 0
    data[index + 3] = 0
    return
  }
  const destWeight = destAlpha * (1 - sourceAlpha)
  data[index] = Math.round(
    (color[0] * sourceAlpha + data[index]! * destWeight) / outAlpha,
  )
  data[index + 1] = Math.round(
    (color[1] * sourceAlpha + data[index + 1]! * destWeight) / outAlpha,
  )
  data[index + 2] = Math.round(
    (color[2] * sourceAlpha + data[index + 2]! * destWeight) / outAlpha,
  )
  data[index + 3] = Math.round(outAlpha * 255)
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(px - ax, py - ay)
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1)
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

function drawStroke(
  data: Buffer,
  width: number,
  height: number,
  stroke: AnnotateStroke,
): void {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return
  const strokeWidth = clamp(
    typeof stroke.width === "number" && Number.isFinite(stroke.width) ? stroke.width : 4,
    1,
    128,
  )
  const radius = strokeWidth / 2
  const color = parseColor(stroke.color)
  if (color[3] <= 0) return
  const points: AnnotatePoint[] = []
  for (const raw of stroke.points) {
    if (!raw || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) continue
    const point = {
      x: clamp(raw.x, 0, width - 1),
      y: clamp(raw.y, 0, height - 1),
    }
    const last = points[points.length - 1]
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.2) continue
    points.push(point)
    if (points.length >= 20_000) break
  }
  if (points.length === 0) return

  const paint = (a: AnnotatePoint, b: AnnotatePoint): void => {
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x) - radius - 1))
    const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x) + radius + 1))
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y) - radius - 1))
    const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y) + radius + 1))
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const distance = distanceToSegment(
          x + 0.5,
          y + 0.5,
          a.x,
          a.y,
          b.x,
          b.y,
        )
        const coverage = clamp(radius + 0.5 - distance, 0, 1)
        if (coverage > 0) blendPixel(data, width, height, x, y, color, coverage)
      }
    }
  }

  if (points.length === 1) {
    paint(points[0]!, points[0]!)
    return
  }
  for (let i = 1; i < points.length; i += 1) {
    paint(points[i - 1]!, points[i]!)
  }
}

function clampRect(
  rect: AnnotateRect,
  width: number,
  height: number,
): AnnotateRect | undefined {
  if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) return undefined
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return undefined
  const left = clamp(Math.round(Math.min(rect.x, rect.x + rect.width)), 0, width)
  const right = clamp(Math.round(Math.max(rect.x, rect.x + rect.width)), 0, width)
  const top = clamp(Math.round(Math.min(rect.y, rect.y + rect.height)), 0, height)
  const bottom = clamp(Math.round(Math.max(rect.y, rect.y + rect.height)), 0, height)
  if (right - left < 1 || bottom - top < 1) return undefined
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function fillRect(
  data: Buffer,
  width: number,
  height: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  color: Rgba,
  opacity = 1,
): void {
  if (rw <= 0 || rh <= 0) return
  const x0 = Math.max(0, Math.floor(rx))
  const x1 = Math.min(width, Math.ceil(rx + rw))
  const y0 = Math.max(0, Math.floor(ry))
  const y1 = Math.min(height, Math.ceil(ry + rh))
  for (let y = y0; y < y1; y += 1) {
    const coverY = Math.min(y + 1, ry + rh) - Math.max(y, ry)
    if (coverY <= 0) continue
    for (let x = x0; x < x1; x += 1) {
      const coverX = Math.min(x + 1, rx + rw) - Math.max(x, rx)
      if (coverX <= 0) continue
      blendPixel(data, width, height, x, y, color, coverX * coverY * opacity)
    }
  }
}

function dimOutside(
  data: Buffer,
  width: number,
  height: number,
  rect: AnnotateRect,
  factor = 0.55,
): void {
  const left = rect.x
  const right = rect.x + rect.width
  const top = rect.y
  const bottom = rect.y + rect.height
  for (let y = 0; y < height; y += 1) {
    const inRows = y >= top && y < bottom
    for (let x = 0; x < width; x += 1) {
      if (inRows && x >= left && x < right) continue
      const index = (y * width + x) * 4
      data[index] = Math.round(data[index]! * factor)
      data[index + 1] = Math.round(data[index + 1]! * factor)
      data[index + 2] = Math.round(data[index + 2]! * factor)
    }
  }
}

function previewCrop(
  data: Buffer,
  width: number,
  height: number,
  rect: AnnotateRect,
): void {
  dimOutside(data, width, height, rect)
  const thickness = Math.max(2, width / 500)
  const half = thickness / 2
  const blue: Rgba = [74, 158, 255, 255]
  fillRect(data, width, height, rect.x - half, rect.y - half, rect.width + thickness, thickness, blue)
  fillRect(
    data,
    width,
    height,
    rect.x - half,
    rect.y + rect.height - half,
    rect.width + thickness,
    thickness,
    blue,
  )
  fillRect(
    data,
    width,
    height,
    rect.x - half,
    rect.y + half,
    thickness,
    Math.max(0, rect.height - thickness),
    blue,
  )
  fillRect(
    data,
    width,
    height,
    rect.x + rect.width - half,
    rect.y + half,
    thickness,
    Math.max(0, rect.height - thickness),
    blue,
  )
}

function cropRgba(
  data: Buffer,
  width: number,
  rect: AnnotateRect,
): Buffer {
  const out = Buffer.alloc(rect.width * rect.height * 4)
  for (let y = 0; y < rect.height; y += 1) {
    const sourceStart = ((rect.y + y) * width + rect.x) * 4
    data.copy(out, y * rect.width * 4, sourceStart, sourceStart + rect.width * 4)
  }
  return out
}

/**
 * Applies pen strokes and (optionally) a crop overlay or crop to a base64 PNG.
 * Without `applyCrop`, a crop rect draws the 45% dim overlay and blue border
 * used by the editor preview; with `applyCrop`, it composites the strokes and
 * returns the cropped PNG.
 */
export function annotateScreenshot(input: AnnotateInput): AnnotatedPng {
  const decoded = decodePng(decodeBase64(input.png))
  const data = Buffer.from(decoded.data)
  const strokes = Array.isArray(input.strokes) ? input.strokes : []
  for (const stroke of strokes) {
    drawStroke(data, decoded.width, decoded.height, stroke)
  }
  const rect = input.crop
    ? clampRect(input.crop, decoded.width, decoded.height)
    : undefined
  if (input.applyCrop) {
    if (!rect || rect.width < 1 || rect.height < 1) {
      throw new Error("Choose a crop area before applying the crop.")
    }
    const cropped = cropRgba(data, decoded.width, rect)
    return {
      png: encodePng(rect.width, rect.height, cropped).toString("base64"),
      width: rect.width,
      height: rect.height,
    }
  }
  if (rect) previewCrop(data, decoded.width, decoded.height, rect)
  return {
    png: encodePng(decoded.width, decoded.height, data).toString("base64"),
    width: decoded.width,
    height: decoded.height,
  }
}

export function encodeRgbaPngBase64(
  width: number,
  height: number,
  rgba: Uint8Array | Buffer,
): string {
  return encodePng(width, height, Buffer.from(rgba)).toString("base64")
}
