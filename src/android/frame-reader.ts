const MAX_FRAME_BYTES = 32 * 1024 * 1024

export class PngFrameReader {
  private tail = new Uint8Array(0)

  push(chunk: Uint8Array): Uint8Array[] {
    const merged = new Uint8Array(this.tail.length + chunk.length)
    merged.set(this.tail)
    merged.set(chunk, this.tail.length)

    const frames: Uint8Array[] = []
    let offset = 0
    while (merged.length - offset >= 4) {
      const length = new DataView(
        merged.buffer,
        merged.byteOffset + offset,
        4,
      ).getUint32(0)
      if (length > MAX_FRAME_BYTES) {
        throw new Error(`Android frame is too large: ${length} bytes.`)
      }
      if (merged.length - offset - 4 < length) break
      frames.push(merged.slice(offset + 4, offset + 4 + length))
      offset += 4 + length
    }
    this.tail = merged.slice(offset)
    return frames
  }
}
