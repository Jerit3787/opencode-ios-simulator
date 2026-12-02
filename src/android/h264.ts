function startCodeOffsets(data: Buffer): number[] {
  const offsets: number[] = []
  for (let index = 0; index + 2 < data.length; index += 1) {
    if (data[index] !== 0 || data[index + 1] !== 0) continue
    if (data[index + 2] === 1) {
      offsets.push(index)
      index += 2
      continue
    }
    if (data[index + 2] === 0 && data[index + 3] === 1) {
      offsets.push(index)
      index += 3
    }
  }
  return offsets
}

function headerOffset(nal: Buffer): number {
  if (nal[0] === 0 && nal[1] === 0 && nal[2] === 0 && nal[3] === 1) return 4
  if (nal[0] === 0 && nal[1] === 0 && nal[2] === 1) return 3
  return -1
}

function nalType(nal: Buffer): number | undefined {
  const offset = headerOffset(nal)
  return offset === -1 ? undefined : nal[offset]! & 0x1f
}

function readBit(data: Buffer, bit: number): number | undefined {
  const byte = data[bit >> 3]
  if (byte === undefined) return undefined
  return (byte >> (7 - (bit & 7))) & 1
}

function firstMbInSlice(nal: Buffer): number | undefined {
  const offset = headerOffset(nal)
  if (offset === -1) return undefined
  let bit = (offset + 1) * 8
  let zeros = 0
  while (zeros < 32) {
    const value = readBit(nal, bit)
    if (value === undefined) return undefined
    bit += 1
    if (value === 1) break
    zeros += 1
  }
  if (zeros >= 32) return undefined
  let value = 0
  for (let index = 0; index < zeros; index += 1) {
    const next = readBit(nal, bit)
    if (next === undefined) return undefined
    value = (value << 1) | next
    bit += 1
  }
  return 2 ** zeros - 1 + value
}

/** Splits an Annex-B byte stream into NAL units, preserving start codes. */
export class AnnexBSplitter {
  private tail = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    if (chunk.length === 0) return []
    const data =
      this.tail.length === 0
        ? chunk
        : Buffer.concat([this.tail, chunk])
    const starts = startCodeOffsets(data)
    const frames: Buffer[] = []
    if (starts.length === 0) {
      this.tail = Buffer.from(data)
      return frames
    }
    for (let index = 0; index + 1 < starts.length; index += 1) {
      frames.push(Buffer.from(data.subarray(starts[index], starts[index + 1])))
    }
    this.tail = Buffer.from(data.subarray(starts[starts.length - 1]!))
    return frames
  }

  flush(): Buffer[] {
    if (this.tail.length <= 3) {
      this.tail = Buffer.alloc(0)
      return []
    }
    const frame = Buffer.from(this.tail)
    this.tail = Buffer.alloc(0)
    return [frame]
  }
}

/**
 * Groups NALs into H.264 access units. A unit completes when the next slice
 * with first_mb_in_slice == 0 arrives, or when flush is called.
 */
export class H264AccessUnits {
  private readonly splitter = new AnnexBSplitter()
  private pending: Buffer[] = []
  private current: Buffer[] = []
  private currentHasSlice = false

  push(chunk: Buffer): Buffer[] {
    const units: Buffer[] = []
    for (const nal of this.splitter.push(chunk)) {
      units.push(...this.add(nal))
    }
    return units
  }

  flush(): Buffer[] {
    const units: Buffer[] = []
    for (const nal of this.splitter.flush()) {
      units.push(...this.add(nal))
    }
    if (this.currentHasSlice) units.push(Buffer.concat(this.current))
    this.current = []
    this.currentHasSlice = false
    return units
  }

  private add(nal: Buffer): Buffer[] {
    const type = nalType(nal)
    if (type !== 1 && type !== 5) {
      this.pending.push(nal)
      return []
    }
    const first = firstMbInSlice(nal)
    if (first === 0) {
      const units: Buffer[] = []
      if (this.currentHasSlice) units.push(Buffer.concat(this.current))
      this.current = [...this.pending, nal]
      this.pending = []
      this.currentHasSlice = true
      return units
    }
    if (!this.currentHasSlice) {
      this.current = [...this.pending, nal]
      this.pending = []
      this.currentHasSlice = true
      return []
    }
    this.current.push(nal)
    return []
  }
}
