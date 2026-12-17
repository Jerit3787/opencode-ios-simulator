// Screenshot-editor geometry, ported from src/screenshot-editor-model.ts, plus
// normalized-pointer helpers and PNG dimension reading for the new GUI editor.

const { base64ToBytes } = require("./base64")

/** @typedef {{ x: number, y: number }} EditorPoint */
/** @typedef {{ x: number, y: number, width: number, height: number }} EditorRect */
/** @typedef {{ color: string, width: number, points: EditorPoint[] }} EditorStroke */
/** @typedef {{ left: number, top: number, width: number, height: number }} CanvasBounds */

const EDITOR_COLORS = ["#ff3b30", "#ffcc00", "#34c759", "#4a9eff", "#ffffff", "#111111"]

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/**
 * @param {EditorPoint} point
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @returns {EditorPoint}
 */
function clampPoint(point, imageWidth, imageHeight) {
  return {
    x: clamp(point.x, 0, imageWidth),
    y: clamp(point.y, 0, imageHeight),
  }
}

/**
 * @param {number} clientX
 * @param {number} clientY
 * @param {CanvasBounds} bounds
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @returns {EditorPoint}
 */
function imagePoint(clientX, clientY, bounds, imageWidth, imageHeight) {
  if (bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 }
  return clampPoint(
    {
      x: ((clientX - bounds.left) / bounds.width) * imageWidth,
      y: ((clientY - bounds.top) / bounds.height) * imageHeight,
    },
    imageWidth,
    imageHeight,
  )
}

/**
 * Maps a ui.surface normalized point inside the fitted image rect to image
 * pixels.
 * @param {number} nx
 * @param {number} ny
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @returns {EditorPoint}
 */
function normalizedImagePoint(nx, ny, imageWidth, imageHeight) {
  return clampPoint(
    { x: nx * imageWidth, y: ny * imageHeight },
    imageWidth,
    imageHeight,
  )
}

/**
 * @param {EditorPoint} start
 * @param {EditorPoint} end
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @param {number} [minimum]
 * @returns {EditorRect | undefined}
 */
function normalizeCrop(start, end, imageWidth, imageHeight, minimum = 8) {
  if (imageWidth <= 0 || imageHeight <= 0) return undefined
  const left = clamp(Math.min(start.x, end.x), 0, imageWidth)
  const right = clamp(Math.max(start.x, end.x), 0, imageWidth)
  const top = clamp(Math.min(start.y, end.y), 0, imageHeight)
  const bottom = clamp(Math.max(start.y, end.y), 0, imageHeight)
  const rect = {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  }
  if (rect.width < minimum || rect.height < minimum) return undefined
  return rect
}

/** @param {number} imageWidth */
function penWidth(imageWidth) {
  return clamp(Math.round(imageWidth / 180), 3, 12)
}

/**
 * Appends a point to a pen stroke unless it is within minDistance of the last
 * point, keeping pointer sampling light for the server-side renderer.
 * @param {EditorStroke} stroke
 * @param {EditorPoint} point
 * @param {number} [minDistance]
 */
function appendStrokePoint(stroke, point, minDistance = 0.75) {
  const last = stroke.points[stroke.points.length - 1]
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < minDistance) return false
  stroke.points.push(point)
  return true
}

/**
 * Reads PNG dimensions from the IHDR chunk of a base64 PNG without allocating
 * the whole decoded image.
 * @param {string} pngBase64
 * @returns {{ width: number, height: number } | undefined}
 */
function pngDimensions(pngBase64) {
  if (typeof pngBase64 !== "string") return undefined
  let text = pngBase64.trim()
  if (text.startsWith("data:")) {
    const comma = text.indexOf(",")
    if (comma >= 0) text = text.slice(comma + 1)
  }
  text = text.replace(/\s+/g, "")
  if (text.length < 32) return undefined
  const bytes = base64ToBytes(text.slice(0, 32))
  if (bytes.length < 24) return undefined
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return undefined
  }
  if (bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) {
    return undefined
  }
  const width =
    ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0
  const height =
    ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0
  if (width <= 0 || height <= 0) return undefined
  return { width, height }
}

module.exports = {
  EDITOR_COLORS,
  appendStrokePoint,
  clampPoint,
  imagePoint,
  normalizeCrop,
  normalizedImagePoint,
  penWidth,
  pngDimensions,
}
