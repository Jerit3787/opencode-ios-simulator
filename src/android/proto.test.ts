import { describe, expect, it } from "vitest"
import {
  GrpcFrameReader,
  encodeClipboard,
  encodeScreenshotRequest,
  encodeTouchInput,
  fieldVarint,
  grpcFrame,
  message,
  parseClipboard,
  parseFields,
  parseImage,
} from "./proto"

const varint = (value: number): number[] => {
  const out: number[] = []
  let n = value
  do {
    const byte = n % 128
    n = Math.floor(n / 128)
    out.push(n > 0 ? byte | 128 : byte)
  } while (n > 0)
  return out
}

const bytesField = (field: number, bytes: Buffer): number[] => [
  (field << 3) | 2,
  ...varint(bytes.length),
  ...bytes,
]

describe("screenshot request", () => {
  it("asks for PNG at the requested size", () => {
    expect(parseFields(encodeScreenshotRequest(540, 1200))).toEqual([
      [1, 0],
      [3, 540],
      [4, 1200],
    ])
  })
})

describe("image parsing", () => {
  it("reads sizes, rotation, and PNG bytes", () => {
    const rotation = message([fieldVarint(1, 2)])
    const format = message([
      fieldVarint(3, 540),
      fieldVarint(4, 1200),
      bytesField(2, rotation),
    ])
    const image = message([
      [...bytesField(1, format)],
      [...bytesField(4, Buffer.from("png"))],
    ])
    expect(parseImage(image)).toEqual({
      width: 540,
      height: 1200,
      rotation: 2,
      png: Buffer.from("png"),
    })
  })

  it("treats a missing rotation as zero", () => {
    const format = message([
      fieldVarint(3, 360),
      fieldVarint(4, 800),
    ])
    const image = message([
      [...bytesField(1, format)],
      [...bytesField(4, Buffer.from("shot"))],
    ])
    expect(parseImage(image).rotation).toBe(0)
  })

  it("skips fixed32 and fixed64 fields", () => {
    const data = Buffer.from([
      0x09, 1, 2, 3, 4, 5, 6, 7, 8,
      0x15, 1, 2, 3, 4,
      0x18, 7,
    ])
    expect(parseFields(data)).toEqual([[3, 7]])
  })
})

describe("touch encoding", () => {
  it("wraps a touch event in an input event", () => {
    const fields = parseFields(
      encodeTouchInput([{ x: 540, y: 1040, id: 0, pressure: 1 }]),
    )
    const touchEvent = parseFields(fields[0][1] as Buffer)
    const touch = parseFields(touchEvent[0][1] as Buffer)
    expect(fields[0][0]).toBe(2)
    expect(touch).toEqual([
      [1, 540],
      [2, 1040],
      [3, 0],
      [4, 1],
    ])
  })
})

describe("clipboard encoding", () => {
  it("round-trips UTF-8 text", () => {
    const text = "hello \u2014 clipboard \u{1f4cb}"
    expect(parseClipboard(encodeClipboard(text))).toBe(text)
    expect(parseFields(encodeClipboard("hi"))).toEqual([
      [1, Buffer.from("hi")],
    ])
  })
})

describe("gRPC framing", () => {  it("splits and rejoins a frame", () => {
    const framed = grpcFrame(Buffer.from("hello"))
    const reader = new GrpcFrameReader()
    expect(reader.push(framed.subarray(0, 2))).toEqual([])
    expect(reader.push(framed.subarray(2))).toEqual([Buffer.from("hello")])
  })

  it("rejects compressed frames", () => {
    const framed = grpcFrame(Buffer.from("hello"))
    framed[0] = 1
    expect(() => new GrpcFrameReader().push(framed)).toThrow(/compress/i)
  })
})
