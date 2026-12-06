import { describe, expect, it } from "vitest"
import { DEFAULT_STREAM_SETTINGS } from "./settings"
import { SimulatorStream } from "./stream"

const udid = process.env.IOS_SIM_STREAM_UDID
const binary = process.env.IOS_SIM_STREAM_BIN

describe.skipIf(!udid || !binary)("Rust stream live", () => {
  it(
    "serves length-prefixed Annex-B H.264 over the pane endpoint",
    async () => {
      const stream = new SimulatorStream()
      const controller = new AbortController()
      try {
        await stream.listen()
        const response = await fetch(stream.url(udid!, 1, DEFAULT_STREAM_SETTINGS), {
          signal: controller.signal,
        })
        expect(response.status).toBe(200)
        expect(response.headers.get("content-type")).toContain("video/h264")
        const reader = response.body?.getReader()
        expect(reader).toBeDefined()

        let buffer = Buffer.alloc(0)
        let units = 0
        let startCodes = 0
        while (units < 20) {
          const { value, done } = await reader!.read()
          if (done) break
          buffer = Buffer.concat([buffer, Buffer.from(value)])
          while (buffer.length >= 4) {
            const length = buffer.readUInt32BE(0)
            if (length === 0 || length > 32 * 1024 * 1024) {
              throw new Error(`invalid H.264 frame length ${length}`)
            }
            if (buffer.length < 4 + length) break
            const frame = buffer.subarray(4, 4 + length)
            buffer = buffer.subarray(4 + length)
            units += 1
            if (
              frame[0] === 0 &&
              frame[1] === 0 &&
              frame[2] === 0 &&
              frame[3] === 1
            ) {
              startCodes += 1
            }
          }
        }

        expect(units).toBeGreaterThanOrEqual(10)
        expect(startCodes).toBeGreaterThanOrEqual(10)
      } finally {
        controller.abort()
        stream.dispose()
      }
    },
    120_000,
  )
})
