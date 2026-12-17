// Stream settings helpers, ported from src/settings.ts for the CommonJS GUI,
// plus option builders matching the old settings page labels.

/** @typedef {{ scale: number, bitrate: number, androidWidth: number, macClipboard: boolean }} StreamSettings */

/** @type {StreamSettings} */
const DEFAULT_STREAM_SETTINGS = {
  scale: 0.5,
  bitrate: 4_000_000,
  androidWidth: 540,
  macClipboard: true,
}

const MIN_SCALE = 0.25
const MAX_SCALE = 1
const MIN_BITRATE = 2_000_000
const MAX_BITRATE = 12_000_000
const MIN_ANDROID_WIDTH = 360
const MAX_ANDROID_WIDTH = 1080

const SCALE_PRESETS = [0.25, 0.35, 0.5, 0.75, 1]
const BITRATE_PRESETS = [2_000_000, 4_000_000, 6_000_000, 8_000_000, 12_000_000]
const ANDROID_WIDTH_PRESETS = [360, 540, 720, 1080]

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** @param {unknown} value @param {number} fallback */
function numberOr(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

/**
 * @param {unknown} value
 * @returns {StreamSettings}
 */
function normalizeStreamSettings(value) {
  const record =
    value !== null && typeof value === "object"
      ? /** @type {Record<string, unknown>} */ (value)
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

/**
 * @param {readonly number[]} presets
 * @param {number} current
 * @param {number} min
 * @param {number} max
 */
function optionsFor(presets, current, min, max) {
  const values = new Set(presets)
  if (Number.isFinite(current) && current >= min && current <= max) values.add(current)
  return [...values].sort((a, b) => a - b)
}

/** @param {number} current */
function scaleOptionsFor(current) {
  return optionsFor(SCALE_PRESETS, current, MIN_SCALE, MAX_SCALE)
}

/** @param {number} current */
function bitrateOptionsFor(current) {
  return optionsFor(BITRATE_PRESETS, current, MIN_BITRATE, MAX_BITRATE)
}

/** @param {number} current */
function androidWidthOptionsFor(current) {
  return optionsFor(ANDROID_WIDTH_PRESETS, current, MIN_ANDROID_WIDTH, MAX_ANDROID_WIDTH)
}

/** @param {number} current */
function scaleSelectOptions(current) {
  return scaleOptionsFor(current).map((value) => ({
    value: String(value),
    label: `${Math.round(value * 100)}%${SCALE_PRESETS.includes(value) ? "" : " (custom)"}`,
  }))
}

/** @param {number} current */
function bitrateSelectOptions(current) {
  return bitrateOptionsFor(current).map((value) => ({
    value: String(value),
    label: `${value / 1_000_000} Mbps${BITRATE_PRESETS.includes(value) ? "" : " (custom)"}`,
  }))
}

/** @param {number} current */
function androidWidthSelectOptions(current) {
  return androidWidthOptionsFor(current).map((value) => ({
    value: String(value),
    label: `${value}px`,
  }))
}

module.exports = {
  ANDROID_WIDTH_PRESETS,
  BITRATE_PRESETS,
  DEFAULT_STREAM_SETTINGS,
  MAX_ANDROID_WIDTH,
  MAX_BITRATE,
  MAX_SCALE,
  MIN_ANDROID_WIDTH,
  MIN_BITRATE,
  MIN_SCALE,
  SCALE_PRESETS,
  androidWidthOptionsFor,
  androidWidthSelectOptions,
  bitrateOptionsFor,
  bitrateSelectOptions,
  normalizeStreamSettings,
  scaleOptionsFor,
  scaleSelectOptions,
}
