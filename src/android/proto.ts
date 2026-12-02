import type { AndroidImage, AndroidTouch } from "./types"

const MAX_FRAME_BYTES = 64 * 1024 * 1024

export type ProtoValue = number | Buffer

export function varint(value: number): number[] {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid protobuf varint: ${value}`)
  }
  const out: number[] = []
  let n = value
  do {
    const byte = n % 128
    n = Math.floor(n / 128)
    out.push(n > 0 ? byte | 128 : byte)
  } while (n > 0)
  return out
}

export function fieldVarint(field: number, value: number): number[] {
  return [(field << 3) | 0, ...varint(value)]
}

export function fieldBytes(field: number, bytes: Uint8Array): number[] {
  return [(field << 3) | 2, ...varint(bytes.length), ...bytes]
}

export function message(fields: number[][]): Buffer {
  return Buffer.from(fields.flat())
}

function readVarint(data: Buffer, offset: number): [number, number] {
  let result = 0
  let shift = 0
  let cursor = offset
  while (cursor < data.length) {
    const byte = data[cursor]
    cursor += 1
    result += (byte & 0x7f) * 2 ** shift
    if ((byte & 0x80) === 0) return [result, cursor]
    shift += 7
    if (shift > 53) throw new Error("Protobuf varint is too long.")
  }
  throw new Error("Truncated protobuf varint.")
}

export function parseFields(data: Buffer): Array<[number, ProtoValue]> {
  const fields: Array<[number, ProtoValue]> = []
  let offset = 0
  while (offset < data.length) {
    const [key, next] = readVarint(data, offset)
    offset = next
    const field = Math.floor(key / 8)
    const wire = key & 7
    if (wire === 0) {
      const [value, end] = readVarint(data, offset)
      offset = end
      fields.push([field, value])
      continue
    }
    if (wire === 2) {
      const [length, end] = readVarint(data, offset)
      offset = end
      if (offset + length > data.length) {
        throw new Error("Truncated protobuf field.")
      }
      fields.push([field, data.subarray(offset, offset + length)])
      offset += length
      continue
    }
    if (wire === 1) {
      if (offset + 8 > data.length) throw new Error("Truncated protobuf field.")
      offset += 8
      continue
    }
    if (wire === 5) {
      if (offset + 4 > data.length) throw new Error("Truncated protobuf field.")
      offset += 4
      continue
    }
    throw new Error(`Unsupported protobuf wire type ${wire}.`)
  }
  return fields
}

export function encodeScreenshotRequest(width: number, height: number): Buffer {
  return message([
    fieldVarint(1, 0),
    fieldVarint(3, width),
    fieldVarint(4, height),
  ])
}

export function encodeTouchInput(touches: AndroidTouch[]): Buffer {
  const touchEvent = message(
    touches.map((touch) =>
      message([
        fieldVarint(1, touch.x),
        fieldVarint(2, touch.y),
        fieldVarint(3, touch.id),
        fieldVarint(4, touch.pressure),
      ]),
    ).map((touch) => fieldBytes(1, touch)),
  )
  return message([fieldBytes(2, touchEvent)])
}

export function encodeClipboard(text: string): Buffer {
  return message([fieldBytes(1, Buffer.from(text, "utf8"))])
}

export function parseClipboard(data: Buffer): string {
  const value = parseFields(data).find(([field]) => field === 1)?.[1]
  if (typeof value === "string") return value
  return Buffer.isBuffer(value) ? value.toString("utf8") : ""
}

export function parseImage(data: Buffer): AndroidImage {
  let width = 0
  let height = 0
  let rotation = 0
  let png = Buffer.alloc(0)

  for (const [field, value] of parseFields(data)) {
    if (field === 4 && Buffer.isBuffer(value)) {
      png = Buffer.from(value)
      continue
    }
    if (field !== 1 || !Buffer.isBuffer(value)) continue
    for (const [formatField, formatValue] of parseFields(value)) {
      if (formatField === 3 && typeof formatValue === "number") width = formatValue
      if (formatField === 4 && typeof formatValue === "number") height = formatValue
      if (formatField !== 2) continue
      if (typeof formatValue === "number") {
        rotation = formatValue
        continue
      }
      const nested = parseFields(formatValue).find(([name]) => name === 1)?.[1]
      if (typeof nested === "number") rotation = nested
    }
  }

  return { width, height, rotation, png }
}

export function grpcFrame(payload: Buffer): Buffer {
  const header = Buffer.alloc(5)
  header[0] = 0
  header.writeUInt32BE(payload.length, 1)
  return Buffer.concat([header, payload])
}

export class GrpcFrameReader {
  private tail: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    this.tail =
      this.tail.length === 0 ? chunk : Buffer.concat([this.tail, chunk])
    const frames: Buffer[] = []
    while (this.tail.length >= 5) {
      if (this.tail[0] !== 0) {
        throw new Error("Compressed gRPC messages are not supported.")
      }
      const length = this.tail.readUInt32BE(1)
      if (length > MAX_FRAME_BYTES) {
        throw new Error(`gRPC frame is too large: ${length} bytes.`)
      }
      if (this.tail.length < 5 + length) break
      frames.push(this.tail.subarray(5, 5 + length))
      this.tail = this.tail.subarray(5 + length)
    }
    return frames
  }
}
