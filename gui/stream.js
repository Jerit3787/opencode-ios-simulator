// Image/frame helpers for the screenshot-polled live pane. Keeps ImageId
// lifetimes (release old handles once replaced) in one testable place.

const { base64ToBytes } = require("./base64")

// The pane displays the simulator at roughly 520px wide on a 2x window, so
// capping decoded frames at 1200px keeps them crisp while avoiding full 3x
// simulator-resolution textures (1206x2622) on every frame.
const FRAME_MAX_SIZE = 1200

/**
 * Loads or decodes a base64 image (or data URL) into a host ImageId, or null
 * when it fails. `Images.Load` takes a data URL and decodes off the UI thread,
 * optionally downscaling via `{ maxSize }`, which keeps large simulator
 * screenshots from blocking the GUI script watchdog.
 * @param {any} Images
 * @param {unknown} png
 * @param {number} [maxSize]
 */
function decodePngImage(Images, png, maxSize) {
  if (typeof png !== "string" || png.length === 0) return null
  try {
    if (typeof Images.Load === "function") {
      const src = png.startsWith("data:") ? png : `data:image/png;base64,${png}`
      if (typeof maxSize === "number" && maxSize > 0) {
        return Images.Load(src, { maxSize }) || null
      }
      return Images.Load(src) || null
    }
    const bytes = base64ToBytes(png)
    if (bytes.length === 0) return null
    return Images.FromEncoded(bytes) || null
  } catch {
    return null
  }
}

/**
 * @param {any} Images
 * @param {any} image
 */
function releaseImage(Images, image) {
  if (!image) return
  try {
    Images.Release(image)
  } catch {
    // The host may already have evicted the handle.
  }
}

/**
 * Replaces a previous image handle, releasing it when it differs.
 * @param {any} Images
 * @param {any} previous
 * @param {any} next
 */
function replaceImage(Images, previous, next) {
  if (previous && previous !== next) releaseImage(Images, previous)
  return next || null
}

/**
 * @param {any} Images
 * @param {any} image
 * @returns {string}
 */
function imageStatus(Images, image) {
  if (!image) return "none"
  try {
    const state = Images.State(image)
    return state && typeof state.status === "string" ? state.status : "none"
  } catch {
    return "failed"
  }
}

function parseSurfaceInit(text) {
  if (typeof text !== "string" || text.length === 0) return null
  let message
  try {
    message = JSON.parse(text)
  } catch {
    return null
  }
  if (!message || typeof message !== "object" || message.type !== "init") return null
  const { width, height } = message
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 4096 ||
    height > 4096 ||
    width * height > 4_000_000
  ) {
    return null
  }
  return { width, height }
}

/**
 * Validates a binary RGBA frame before uploading it to the live surface.
 * @param {unknown} bytes
 * @param {number} width
 * @param {number} height
 */
function isSurfaceFrame(bytes, width, height) {
  if (!bytes || typeof bytes !== "object") return false
  const length = /** @type {{ length?: unknown }} */ (bytes).length
  if (typeof length !== "number") return false
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return false
  }
  return length === width * height * 4
}

/** @param {any} entry */
function shouldFetchFrame(entry) {
  if (!entry || !entry.active || entry.closed || entry.fetchingFrame) return false
  const state = entry.state
  return !!(state && state.attached && !state.busy)
}

/** @param {any} entry */
function shouldRefreshState(entry) {
  return !!(entry && entry.active && !entry.closed && !entry.fetchingState)
}

module.exports = {
  FRAME_MAX_SIZE,
  decodePngImage,
  imageStatus,
  isSurfaceFrame,
  parseSurfaceInit,
  releaseImage,
  replaceImage,
  shouldFetchFrame,
  shouldRefreshState,
}
