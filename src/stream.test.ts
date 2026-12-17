import { describe, expect, it } from "vitest"
import { DEFAULT_STREAM_SETTINGS } from "./settings"
import {
  AccessUnitFramer,
  SimulatorStream,
  rewriteHlsPlaylist,
  streamSettingsFromQuery,
} from "./stream"

describe("streamSettingsFromQuery", () => {
  it("uses defaults when parameters are missing", () => {
    expect(streamSettingsFromQuery(new URLSearchParams())).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("reads valid parameters", () => {
    expect(streamSettingsFromQuery(new URLSearchParams("scale=0.75&bitrate=6000000"))).toEqual({
      scale: 0.75,
      bitrate: 6_000_000,
      androidWidth: 540,
      macClipboard: true
    })
  })

  it("clamps or defaults bad parameters", () => {
    expect(streamSettingsFromQuery(new URLSearchParams("scale=99&bitrate=nope"))).toEqual({
      scale: 1,
      bitrate: 4_000_000,
      androidWidth: 540,
      macClipboard: true
    })
  })

  it("uses defaults for empty or whitespace parameters", () => {
    expect(streamSettingsFromQuery(new URLSearchParams("scale=&bitrate="))).toEqual(
      DEFAULT_STREAM_SETTINGS,
    )
    expect(streamSettingsFromQuery(new URLSearchParams("scale=+&bitrate=+"))).toEqual(
      DEFAULT_STREAM_SETTINGS,
    )
  })
})

describe("AccessUnitFramer", () => {
  it("splits the H.264 pipe on access-unit delimiters", () => {
    const framer = new AccessUnitFramer()
    const unit1 = [0, 0, 1, 9, 1, 2]
    const unit2 = [0, 0, 1, 9, 3, 4]
    const unit3 = [0, 0, 1, 9, 5, 6]
    expect(framer.push(Uint8Array.from([...unit1, ...unit2]))).toEqual([
      Uint8Array.from(unit1),
    ])
    expect(framer.push(Uint8Array.from([...unit3]))).toEqual([
      Uint8Array.from(unit2),
    ])
    expect(framer.flush()).toEqual(Uint8Array.from(unit3))
    expect(framer.flush()).toBeUndefined()
  })
})

describe("SimulatorStream URLs", () => {
  it("carries a Duo screen id when one is selected", () => {
    const stream = new SimulatorStream()
    const screen = { width: 2007, height: 2853, rotation: 90 }
    expect(
      stream.url("UDID", 123, DEFAULT_STREAM_SETTINGS, 3, screen),
    ).toContain("display=3")
    expect(
      stream.url("UDID", 123, DEFAULT_STREAM_SETTINGS, 3, screen),
    ).toContain("dw=2007")
    expect(
      stream.fallbackUrl("UDID", 123, DEFAULT_STREAM_SETTINGS, 3, screen),
    ).toContain("display=3")
    expect(
      stream.fallbackUrl("UDID", 123, DEFAULT_STREAM_SETTINGS, 3, screen),
    ).toContain("rot=90")
    expect(stream.url("UDID", 123, DEFAULT_STREAM_SETTINGS)).not.toContain(
      "display=",
    )
  })

  it("carries settings on the H.264 URL", () => {
    const stream = new SimulatorStream()
    const url = new URL(
      stream.url("UDID", 42, { scale: 0.75, bitrate: 6_000_000, androidWidth: 540, macClipboard: true }),
    )
    expect(url.pathname).toBe("/stream.h264")
    expect(url.searchParams.get("scale")).toBe("0.75")
    expect(url.searchParams.get("bitrate")).toBe("6000000")
  })

  it("carries settings on the fallback URL", () => {
    const stream = new SimulatorStream()
    const url = new URL(
      stream.fallbackUrl("UDID", 7, {
        scale: 0.25,
        bitrate: 2_000_000,
        androidWidth: 540,
        macClipboard: true,
      }),
    )
    expect(url.pathname).toBe("/stream.mp4")
    expect(url.searchParams.get("scale")).toBe("0.25")
    expect(url.searchParams.get("bitrate")).toBe("2000000")
  })

  it("builds the live HLS URL with settings", () => {
    const stream = new SimulatorStream()
    const url = new URL(
      stream.hlsUrl("UDID", 9, {
        scale: 0.5,
        bitrate: 4_000_000,
        androidWidth: 540,
        macClipboard: true,
      }),
    )
    expect(url.pathname).toBe("/stream.m3u8")
    expect(url.searchParams.get("udid")).toBe("UDID")
    expect(url.searchParams.get("e")).toBe("9")
    expect(url.searchParams.get("scale")).toBe("0.5")
    expect(url.searchParams.get("bitrate")).toBe("4000000")
  })
})

describe("rewriteHlsPlaylist", () => {
  it("rewrites init and segment URIs while keeping playlist tags", () => {
    const input = [
      "#EXTM3U",
      "#EXT-X-VERSION:7",
      '#EXT-X-MAP:URI="init.mp4"',
      "#EXTINF:1.000,",
      "seg00001.m4s",
      "",
    ].join("\n")
    const asset = (file: string) => `http://127.0.0.1:9/asset?file=${file}`
    expect(rewriteHlsPlaylist(input, asset)).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:7",
        '#EXT-X-MAP:URI="http://127.0.0.1:9/asset?file=init.mp4"',
        "#EXTINF:1.000,",
        "http://127.0.0.1:9/asset?file=seg00001.m4s",
        "",
      ].join("\n"),
    )
  })
})
