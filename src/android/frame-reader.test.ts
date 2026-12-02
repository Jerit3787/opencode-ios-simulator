import { describe, expect, it } from "vitest"
import { PngFrameReader } from "./frame-reader"

function frame(bytes: number[]): Uint8Array {
  const out = new Uint8Array(4 + bytes.length)
  new DataView(out.buffer).setUint32(0, bytes.length)
  out.set(bytes, 4)
  return out
}

describe("PngFrameReader", () => {
  it("reads length-prefixed PNGs across chunks", () => {
    const reader = new PngFrameReader()
    const bytes = frame([1, 2, 3])
    expect(reader.push(bytes.subarray(0, 2))).toEqual([])
    expect(reader.push(bytes.subarray(2))).toEqual([new Uint8Array([1, 2, 3])])
  })

  it("reads several frames from one chunk", () => {
    const reader = new PngFrameReader()
    const first = frame([1])
    const second = frame([2, 3])
    const combined = new Uint8Array(first.length + second.length)
    combined.set(first)
    combined.set(second, first.length)
    expect(reader.push(combined)).toEqual([
      new Uint8Array([1]),
      new Uint8Array([2, 3]),
    ])
  })

  it("rejects an oversized frame", () => {
    const reader = new PngFrameReader()
    const oversized = new Uint8Array(4)
    new DataView(oversized.buffer).setUint32(0, 64 * 1024 * 1024)
    expect(() => reader.push(oversized)).toThrow(/too large/i)
  })
})
