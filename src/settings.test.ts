import { describe, expect, it } from "vitest"
import {
  BITRATE_PRESETS,
  DEFAULT_STREAM_SETTINGS,
  SCALE_PRESETS,
  androidWidthOptionsFor,
  bitrateOptionsFor,
  normalizeStreamSettings,
  scaleOptionsFor,
} from "./settings"

describe("normalizeStreamSettings", () => {
  it("uses defaults for missing values", () => {
    expect(normalizeStreamSettings(undefined)).toEqual(DEFAULT_STREAM_SETTINGS)
    expect(normalizeStreamSettings({})).toEqual(DEFAULT_STREAM_SETTINGS)
    expect(normalizeStreamSettings("nope")).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("keeps valid values", () => {
    expect(normalizeStreamSettings({ scale: 0.75, bitrate: 6_000_000 })).toEqual({
      scale: 0.75,
      bitrate: 6_000_000,
      androidWidth: 540,
      macClipboard: true
    })
  })

  it("normalizes the Android width", () => {
    expect(normalizeStreamSettings({ androidWidth: 720 }).androidWidth).toBe(720)
    expect(normalizeStreamSettings({ androidWidth: 100 }).androidWidth).toBe(360)
    expect(normalizeStreamSettings({ androidWidth: 5000 }).androidWidth).toBe(1080)
    expect(normalizeStreamSettings({ androidWidth: "nope" }).androidWidth).toBe(540)
  })

  it("clamps out-of-range values", () => {
    expect(normalizeStreamSettings({ scale: 0.1, bitrate: 99_000_000 })).toEqual({
      scale: 0.25,
      bitrate: 12_000_000,
      androidWidth: 540,
      macClipboard: true
    })
    expect(normalizeStreamSettings({ scale: 2, bitrate: 1 })).toEqual({
      scale: 1,
      bitrate: 2_000_000,
      androidWidth: 540,
      macClipboard: true
    })
  })

  it("defaults Mac clipboard paste on and respects the toggle", () => {
    expect(normalizeStreamSettings({}).macClipboard).toBe(true)
    expect(normalizeStreamSettings({ macClipboard: false }).macClipboard).toBe(false)
  })

  it("ignores non-finite values", () => {
    expect(
      normalizeStreamSettings({ scale: Number.NaN, bitrate: Number.POSITIVE_INFINITY }),
    ).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("rounds bitrate to whole bits", () => {
    expect(normalizeStreamSettings({ bitrate: 4_000_000.6 }).bitrate).toBe(4_000_001)
  })
})

describe("presets", () => {
  it("include the defaults", () => {
    expect(SCALE_PRESETS).toContain(DEFAULT_STREAM_SETTINGS.scale)
    expect(BITRATE_PRESETS).toContain(DEFAULT_STREAM_SETTINGS.bitrate)
  })
})

describe("options", () => {
  it("includes an off-preset current scale in order", () => {
    expect(scaleOptionsFor(0.6)).toEqual([0.25, 0.35, 0.5, 0.6, 0.75, 1])
  })

  it("does not duplicate a preset or include an out-of-range scale", () => {
    expect(scaleOptionsFor(0.5)).toEqual([...SCALE_PRESETS])
    expect(scaleOptionsFor(9)).toEqual([...SCALE_PRESETS])
  })

  it("includes an off-preset current bitrate in order", () => {
    expect(bitrateOptionsFor(5_000_000)).toEqual([
      2_000_000, 4_000_000, 5_000_000, 6_000_000, 8_000_000, 12_000_000,
    ])
  })

  it("offers Android width presets and keeps an off-preset current value", () => {
    expect(androidWidthOptionsFor(540)).toEqual([360, 540, 720, 1080])
    expect(androidWidthOptionsFor(600)).toEqual([360, 540, 600, 720, 1080])
  })
})
