export type AnnexBUnit = {
  data: Uint8Array
  key: boolean
  codec?: string
}

export function codecFromSps(sps: Uint8Array): string | undefined {
  let offset: number
  if (sps[0] === 0 && sps[1] === 0 && sps[2] === 0 && sps[3] === 1) offset = 4
  else if (sps[0] === 0 && sps[1] === 0 && sps[2] === 1) offset = 3
  else return undefined
  if (sps[offset] === undefined || (sps[offset]! & 0x1f) !== 7) return undefined
  const profile = sps[offset + 1]
  const compatibility = sps[offset + 2]
  const level = sps[offset + 3]
  if (profile === undefined || compatibility === undefined || level === undefined) return undefined
  const hex = (value: number) => value.toString(16).padStart(2, "0")
  return `avc1.${hex(profile)}${hex(compatibility)}${hex(level)}`
}

function concatenate(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]!
  let length = 0
  for (const part of parts) length += part.length
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function startCodes(data: Uint8Array): number[] {
  const starts: number[] = []
  for (let index = 0; index + 3 < data.length; index++) {
    if (data[index] !== 0 || data[index + 1] !== 0) continue
    if (data[index + 2] === 1) {
      starts.push(index)
      index += 2
    } else if (data[index + 2] === 0 && data[index + 3] === 1) {
      starts.push(index)
      index += 3
    }
  }
  return starts
}

function nalType(data: Uint8Array, start: number): number | undefined {
  const header =
    data[start] === 0 && data[start + 1] === 0 && data[start + 2] === 0 && data[start + 3] === 1
      ? start + 4
      : data[start] === 0 && data[start + 1] === 0 && data[start + 2] === 1
        ? start + 3
        : undefined
  return header === undefined ? undefined : data[header]! & 0x1f
}

/**
 * Splits the helper's length-prefixed frame stream. Claude's native bridge
 * receives whole-NAL chunks over IPC, so the helper preserves the same
 * boundaries over HTTP instead of relying on how the OS splits a byte pipe.
 */
export class FramedReader {
  private tail: Uint8Array = new Uint8Array(0)

  push(chunk: Uint8Array): Uint8Array[] {
    if (chunk.length === 0) return []
    let data: Uint8Array
    if (this.tail.length === 0) {
      data = chunk
    } else {
      data = new Uint8Array(this.tail.length + chunk.length)
      data.set(this.tail)
      data.set(chunk, this.tail.length)
    }

    const frames: Uint8Array[] = []
    let offset = 0
    while (data.length - offset >= 4) {
      const length = new DataView(
        data.buffer,
        data.byteOffset + offset,
        4,
      ).getUint32(0)
      if (length === 0 || length > 32 * 1024 * 1024) {
        this.tail = new Uint8Array(0)
        return frames
      }
      if (data.length - offset - 4 < length) break
      frames.push(data.slice(offset + 4, offset + 4 + length))
      offset += 4 + length
    }

    this.tail = offset >= data.length ? new Uint8Array(0) : data.slice(offset)
    return frames
  }
}

/**
 * Groups each whole-NAL frame the way Claude's renderer consumes it. A frame
 * with only SPS/PPS is held until the slice that depends on it arrives, so the
 * decoder always gets one complete access unit per chunk.
 */
export class AnnexBParser {
  private pending: Uint8Array[] = []
  private codecValue: string | undefined

  get codec(): string | undefined {
    return this.codecValue
  }

  frame(data: Uint8Array): AnnexBUnit | undefined {
    const starts = startCodes(data)
    if (starts.length === 0) return undefined

    let key = false
    let hasSlice = false
    for (let index = 0; index < starts.length; index++) {
      const start = starts[index]!
      const end = starts[index + 1] ?? data.length
      const type = nalType(data, start)
      if (type === 7) {
        const codec = codecFromSps(data.subarray(start, end))
        if (codec) this.codecValue = codec
      }
      if (type === 5) key = true
      if (type === 1 || type === 5) hasSlice = true
    }

    if (!hasSlice) {
      this.pending.push(data)
      return undefined
    }

    const payload = this.pending.length > 0 ? concatenate([...this.pending, data]) : data
    this.pending = []
    return { data: payload, key, ...(this.codecValue ? { codec: this.codecValue } : {}) }
  }
}
