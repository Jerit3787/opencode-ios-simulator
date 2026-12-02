import { describe, expect, it } from "vitest"
import { AnnexBParser, FramedReader, codecFromSps } from "./annexb"

const sps = new Uint8Array([0, 0, 0, 1, 0x67, 0x64, 0x00, 0x1f, 0xaa, 0xbb])
const pps = new Uint8Array([0, 0, 0, 1, 0x68, 0xee, 0x3c, 0x80])
const idr = new Uint8Array([0, 0, 0, 1, 0x65, 1, 2, 3, 4])
const slice = new Uint8Array([0, 0, 0, 1, 0x41, 9, 8, 7])

function stream(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function framed(...parts: Uint8Array[]): Uint8Array {
  return stream(
    ...parts.map((part) => {
      const header = new Uint8Array(4)
      new DataView(header.buffer).setUint32(0, part.length)
      return stream(header, part)
    }),
  )
}

describe("codecFromSps", () => {
  it("builds the avc1 codec string", () => {
    expect(codecFromSps(sps)).toBe("avc1.64001f")
  })

  it("handles three-byte start codes", () => {
    expect(codecFromSps(new Uint8Array([0, 0, 1, 0x67, 0x42, 0x00, 0x1e]))).toBe(
      "avc1.42001e",
    )
  })

  it("accepts a low nal_ref_idc SPS header", () => {
    expect(codecFromSps(new Uint8Array([0, 0, 0, 1, 0x27, 0x64, 0x00, 0x20]))).toBe(
      "avc1.640020",
    )
  })
})

describe("AnnexBParser", () => {
  it("treats SPS, PPS and IDR as one key unit", () => {
    const parser = new AnnexBParser()
    const unit = parser.frame(stream(sps, pps, idr))
    expect(unit?.key).toBe(true)
    expect(unit?.codec).toBe("avc1.64001f")
    expect(unit?.data).toEqual(stream(sps, pps, idr))
  })

  it("holds parameter sets until the slice arrives", () => {
    const parser = new AnnexBParser()
    expect(parser.frame(stream(sps, pps))).toBeUndefined()
    const unit = parser.frame(idr)
    expect(unit?.key).toBe(true)
    expect(unit?.data).toEqual(stream(sps, pps, idr))
  })

  it("emits one delta unit per frame", () => {
    const parser = new AnnexBParser()
    parser.frame(stream(sps, pps, idr))
    const unit = parser.frame(slice)
    expect(unit?.key).toBe(false)
    expect(unit?.data).toEqual(slice)
  })
})

describe("FramedReader", () => {
  it("splits multiple frames from one read", () => {
    const reader = new FramedReader()
    expect(reader.push(framed(sps, idr))).toEqual([sps, idr])
  })

  it("waits for a split length prefix", () => {
    const reader = new FramedReader()
    const bytes = framed(idr)
    expect(reader.push(bytes.subarray(0, 2))).toEqual([])
    expect(reader.push(bytes.subarray(2))).toEqual([idr])
  })

  it("waits for a split frame body", () => {
    const reader = new FramedReader()
    const bytes = framed(idr, slice)
    const split = 4 + idr.length - 2
    expect(reader.push(bytes.subarray(0, split))).toEqual([])
    expect(reader.push(bytes.subarray(split))).toEqual([idr, slice])
  })

  it("handles a frame split across several reads", () => {
    const reader = new FramedReader()
    const bytes = framed(idr)
    expect(reader.push(bytes.subarray(0, 3))).toEqual([])
    expect(reader.push(bytes.subarray(3, 6))).toEqual([])
    expect(reader.push(bytes.subarray(6))).toEqual([idr])
  })
})
