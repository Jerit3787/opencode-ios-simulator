import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const settings = requireGui("../gui/settings.js") as any
const { base64ToBytes } = requireGui("../gui/base64.js") as any

describe("gui/settings helpers", () => {
  it("matches defaults and normalization of the server settings module", () => {
    expect(settings.DEFAULT_STREAM_SETTINGS).toEqual({
      scale: 0.5,
      bitrate: 4_000_000,
      androidWidth: 540,
      macClipboard: true,
    })
    expect(settings.normalizeStreamSettings(undefined)).toEqual(
      settings.DEFAULT_STREAM_SETTINGS,
    )
    expect(
      settings.normalizeStreamSettings({ scale: 2, bitrate: 1, androidWidth: 5000 }),
    ).toEqual({
      scale: 1,
      bitrate: 2_000_000,
      androidWidth: 1080,
      macClipboard: true,
    })
  })

  it("builds select options with the old labels including custom values", () => {
    expect(settings.scaleSelectOptions(0.6)).toEqual([
      { value: "0.25", label: "25%" },
      { value: "0.35", label: "35%" },
      { value: "0.5", label: "50%" },
      { value: "0.6", label: "60% (custom)" },
      { value: "0.75", label: "75%" },
      { value: "1", label: "100%" },
    ])
    expect(settings.bitrateSelectOptions(4_000_000)[0]).toEqual({
      value: "2000000",
      label: "2 Mbps",
    })
    expect(settings.bitrateSelectOptions(5_000_000)[2]).toEqual({
      value: "5000000",
      label: "5 Mbps (custom)",
    })
    expect(settings.androidWidthSelectOptions(540)).toEqual([
      { value: "360", label: "360px" },
      { value: "540", label: "540px" },
      { value: "720", label: "720px" },
      { value: "1080", label: "1080px" },
    ])
  })
})

describe("gui/base64 decoder", () => {
  it("decodes plain, padded, unpadded, whitespace, and data URL input", () => {
    const hello = [72, 101, 108, 108, 111]
    expect(Array.from(base64ToBytes("SGVsbG8="))).toEqual(hello)
    expect(Array.from(base64ToBytes("SGVsbG8"))).toEqual(hello)
    expect(Array.from(base64ToBytes("SGVs\nbG8="))).toEqual(hello)
    expect(Array.from(base64ToBytes("data:text/plain;base64,SGVsbG8="))).toEqual(hello)
    expect(Array.from(base64ToBytes(""))).toEqual([])
    expect(Array.from(base64ToBytes(42))).toEqual([])
  })

  it("decodes binary data with all byte values", () => {
    const original = new Uint8Array(256)
    for (let i = 0; i < 256; i += 1) original[i] = i
    const base64 = Buffer.from(original).toString("base64")
    expect(Array.from(base64ToBytes(base64))).toEqual(Array.from(original))
  })
})
