export type StreamSettings = {
  scale: number
  bitrate: number
  androidWidth: number
  macClipboard: boolean
}

export const DEFAULT_STREAM_SETTINGS: StreamSettings = {
  scale: 0.5,
  bitrate: 4_000_000,
  androidWidth: 540,
  macClipboard: true,
}

export const MIN_SCALE = 0.25
export const MAX_SCALE = 1
export const MIN_BITRATE = 2_000_000
export const MAX_BITRATE = 12_000_000
export const MIN_ANDROID_WIDTH = 360
export const MAX_ANDROID_WIDTH = 1080

export const SCALE_PRESETS = [0.25, 0.35, 0.5, 0.75, 1] as const
export const BITRATE_PRESETS = [
  2_000_000,
  4_000_000,
  6_000_000,
  8_000_000,
  12_000_000,
] as const
export const ANDROID_WIDTH_PRESETS = [360, 540, 720, 1080] as const

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

export function normalizeStreamSettings(value: unknown): StreamSettings {
  const record =
    value !== null && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {}
  return {
    scale: clamp(
      numberOr(record.scale, DEFAULT_STREAM_SETTINGS.scale),
      MIN_SCALE,
      MAX_SCALE,
    ),
    bitrate: Math.round(
      clamp(
        numberOr(record.bitrate, DEFAULT_STREAM_SETTINGS.bitrate),
        MIN_BITRATE,
        MAX_BITRATE,
      ),
    ),
    androidWidth: Math.round(
      clamp(
        numberOr(record.androidWidth, DEFAULT_STREAM_SETTINGS.androidWidth),
        MIN_ANDROID_WIDTH,
        MAX_ANDROID_WIDTH,
      ),
    ),
    macClipboard:
      typeof record.macClipboard === "boolean"
        ? record.macClipboard
        : DEFAULT_STREAM_SETTINGS.macClipboard,
  }
}

function optionsFor(
  presets: readonly number[],
  current: number,
  min: number,
  max: number,
): number[] {
  const values = new Set<number>(presets)
  if (Number.isFinite(current) && current >= min && current <= max) values.add(current)
  return [...values].sort((a, b) => a - b)
}

export function scaleOptionsFor(current: number): number[] {
  return optionsFor(SCALE_PRESETS, current, MIN_SCALE, MAX_SCALE)
}

export function bitrateOptionsFor(current: number): number[] {
  return optionsFor(BITRATE_PRESETS, current, MIN_BITRATE, MAX_BITRATE)
}

export function androidWidthOptionsFor(current: number): number[] {
  return optionsFor(ANDROID_WIDTH_PRESETS, current, MIN_ANDROID_WIDTH, MAX_ANDROID_WIDTH)
}
