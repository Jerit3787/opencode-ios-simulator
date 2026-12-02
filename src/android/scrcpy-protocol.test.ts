import { describe, expect, it } from "vitest"
import {
  SCRCPY_H264_CODEC_ID,
  ScrcpyPacketReader,
  parseScrcpyCodec,
} from "./scrcpy-protocol"

function media(config: boolean, key: boolean, pts: bigint, payload: Buffer) {
  const header = Buffer.alloc(12)
  let flags = pts
  if (config) flags |= 1n << 62n
  if (key) flags |= 1n << 61n
  header.writeBigUInt64BE(flags, 0)
  header.writeUInt32BE(payload.length, 8)
  return Buffer.concat([header, payload])
}

function session(width: number, height: number) {
  const header = Buffer.alloc(12)
  header[0] = 0x80
  header.writeUInt32BE(width, 4)
  header.writeUInt32BE(height, 8)
  return header
}

describe("scrcpy protocol", () => {
  it("reads the h264 codec id", () => {
    const bytes = Buffer.alloc(4)
    bytes.writeUInt32BE(SCRCPY_H264_CODEC_ID)
    expect(parseScrcpyCodec(bytes)).toBe("h264")
    expect(parseScrcpyCodec(Buffer.from("nope"))).toBeUndefined()
    expect(parseScrcpyCodec(Buffer.from([0, 0]))).toBeUndefined()
  })

  it("reads session and media packets", () => {
    const reader = new ScrcpyPacketReader()
    const combined = Buffer.concat([
      session(1080, 2400),
      media(true, false, 0n, Buffer.from("config")),
      media(false, true, 42n, Buffer.from("frame")),
    ])
    expect(reader.push(combined)).toEqual([
      { kind: "session", width: 1080, height: 2400 },
      {
        kind: "media",
        config: true,
        key: false,
        pts: 0n,
        payload: Buffer.from("config"),
      },
      {
        kind: "media",
        config: false,
        key: true,
        pts: 42n,
        payload: Buffer.from("frame"),
      },
    ])
  })

  it("waits for a complete header and payload", () => {
    const reader = new ScrcpyPacketReader()
    const packet = media(false, false, 7n, Buffer.from("abc"))
    expect(reader.push(packet.subarray(0, 6))).toEqual([])
    expect(reader.push(packet.subarray(6, 13))).toEqual([])
    expect(reader.push(packet.subarray(13))).toEqual([
      {
        kind: "media",
        config: false,
        key: false,
        pts: 7n,
        payload: Buffer.from("abc"),
      },
    ])
  })
})
