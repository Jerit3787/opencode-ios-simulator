export const SCRCPY_H264_CODEC_ID = 0x68323634

const MAX_PACKET_BYTES = 32 * 1024 * 1024
const SESSION_FLAG = 0x80
const CONFIG_FLAG = 1n << 62n
const KEY_FLAG = 1n << 61n
const PTS_MASK = (1n << 61n) - 1n

export type ScrcpyPacket =
  | { kind: "session"; width: number; height: number }
  | {
      kind: "media"
      config: boolean
      key: boolean
      pts: bigint
      payload: Buffer
    }

export function parseScrcpyCodec(chunk: Buffer): "h264" | undefined {
  if (chunk.length < 4) return undefined
  return chunk.readUInt32BE(0) === SCRCPY_H264_CODEC_ID ? "h264" : undefined
}

export class ScrcpyPacketReader {
  private tail = Buffer.alloc(0)

  push(chunk: Buffer): ScrcpyPacket[] {
    if (chunk.length === 0) return []
    const data =
      this.tail.length === 0
        ? chunk
        : Buffer.concat([this.tail, chunk])
    const packets: ScrcpyPacket[] = []
    let offset = 0

    while (data.length - offset >= 12) {
      if ((data[offset]! & SESSION_FLAG) !== 0) {
        packets.push({
          kind: "session",
          width: data.readUInt32BE(offset + 4),
          height: data.readUInt32BE(offset + 8),
        })
        offset += 12
        continue
      }

      const flags = data.readBigUInt64BE(offset)
      const size = data.readUInt32BE(offset + 8)
      if (size > MAX_PACKET_BYTES) {
        throw new Error(`scrcpy packet is too large: ${size} bytes.`)
      }
      if (data.length - offset - 12 < size) break
      const start = offset + 12
      packets.push({
        kind: "media",
        config: (flags & CONFIG_FLAG) !== 0n,
        key: (flags & KEY_FLAG) !== 0n,
        pts: flags & PTS_MASK,
        payload: Buffer.from(data.subarray(start, start + size)),
      })
      offset = start + size
    }

    this.tail = offset >= data.length ? Buffer.alloc(0) : Buffer.from(data.subarray(offset))
    return packets
  }
}
