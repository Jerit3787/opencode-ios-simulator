// Pure pane/stream helpers, ported from the old GUI's src/panel-stream.ts and
// extended with pointer gesture helpers for ui.surface.

/**
 * The pane keeps its last frame while the same device restarts its stream
 * (a settings change or a stream reconnect). A different device must start
 * clean, otherwise the previous device's picture is stretched into the new
 * screen and can hide a stream that never starts.
 * @param {string | undefined} previous
 * @param {string | undefined} next
 */
function sameStreamDevice(previous, next) {
  return previous === next
}

/**
 * Simulator display sizes are in points. Every iPhone is narrower than 600pt;
 * every iPad is wider than 700pt in its short dimension. Checking the short
 * side keeps landscape iPads on the tablet path.
 * @param {{ width: number, height: number }} display
 */
function isTabletDisplay(display) {
  return Math.min(display.width, display.height) >= 600
}

/** @param {boolean} tablet */
function bezelMaxWidth(tablet) {
  return tablet ? 520 : 360
}

/**
 * Phone frames need deep corner radii to look like an iPhone. The same radius
 * on a 360-520px wide iPad removes a large part of the screen, so tablet
 * chrome follows the iPad's much shallower physical corners (about 2.2% of
 * the screen width) and keeps the bezel ring thin.
 * @param {number} width
 * @param {boolean} tablet
 */
function screenChrome(width, tablet) {
  const padding = tablet ? Math.max(6, Math.min(10, width * 0.012)) : 7
  const screenRadius = tablet
    ? Math.max(6, Math.min(18, width * 0.022))
    : Math.max(20, Math.min(37, width * 0.115))
  return {
    padding,
    screenRadius,
    bezelRadius: screenRadius + (tablet ? 5 : 7),
  }
}

/**
 * The Android stream is change-driven: an idle screen sends no frames, and
 * `live` goes stale after a few seconds. Once the pane has painted a frame,
 * the placeholder must stay away so the last frame remains visible.
 * @param {{ hasFrame: boolean, live: boolean, painted: boolean }} input
 */
function showsScreenPlaceholder(input) {
  return !input.hasFrame && !input.live && !input.painted
}

/** @param {string | undefined} video */
function usesAndroidVideo(video) {
  return video === "scrcpy" || video === "screenrecord"
}

/** @param {number} errors */
function shouldFallbackAndroidVideo(errors) {
  return errors >= 3
}

const ANDROID_PAINT_TIMEOUT_MS = 10_000

/**
 * @param {number} elapsedMs
 * @param {boolean} painted
 */
function shouldFallbackAndroidPaint(elapsedMs, painted) {
  return !painted && elapsedMs >= ANDROID_PAINT_TIMEOUT_MS
}

/**
 * Every booted simulator and emulator can rotate.
 * @param {"ios" | "android" | undefined} kind
 * @param {string} [_name]
 */
function supportsRotation(kind, _name) {
  return kind === "ios" || kind === "android"
}

/** @typedef {"edit" | "device" | "view"} PaneMenu */

/**
 * Opening a menu closes the attach picker so the two never overlap.
 * @param {{ menu?: PaneMenu, pickerOpen: boolean }} state
 * @param {PaneMenu} next
 */
function togglePaneMenu(state, next) {
  return {
    menu: state.menu === next ? undefined : next,
    pickerOpen: false,
  }
}

/**
 * Opening the attach picker closes any open menu.
 * @param {{ menu?: PaneMenu, pickerOpen: boolean }} state
 */
function toggleDevicePicker(state) {
  return {
    menu: undefined,
    pickerOpen: !state.pickerOpen,
  }
}

/**
 * Splits a platform's devices into running/booted and available groups.
 * @template {{ kind: "ios" | "android", booted: boolean }} T
 * @param {readonly T[]} devices
 * @param {"ios" | "android"} kind
 * @returns {{ booted: T[], available: T[] }}
 */
function groupDevices(devices, kind) {
  const filtered = devices.filter((device) => device.kind === kind)
  return {
    booted: filtered.filter((device) => device.booted),
    available: filtered.filter((device) => !device.booted),
  }
}

// Pointer interaction thresholds, matching the old pane.
const DRAG_MOVE_THRESHOLD = 0.006
const DRAG_TAP_THRESHOLD = 0.014
const LIVE_MOVE_MIN_DELTA = 0.0015
const SWIPE_DURATION = 0.25
// A two-finger scroll delta in logical points maps to a touch drag of the
// same distance across the fitted screen; slower/faster feel is tuned here.
const SCROLL_TOUCH_GAIN = 1
const SCROLL_WHEEL_LINE_SCALE = 12
const SCROLL_TOUCH_MIN = 0.03
const SCROLL_TOUCH_MAX = 0.97
// Re-anchor and start drags away from screen edges: iOS treats edge starts as
// system gestures (back swipe, Home indicator, Control Center) and paged views
// need more than half a screen of drag before a lift commits to the next page.
// Staying inside a fifth of the screen also keeps initial touches off fixed
// navigation and tab bars.
const SCROLL_ANCHOR_MIN = 0.2
const SCROLL_ANCHOR_MAX = 0.8

/**
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} point
 * @param {number} [threshold]
 */
function dragMoved(start, point, threshold = DRAG_MOVE_THRESHOLD) {
  return Math.hypot(point.x - start.x, point.y - start.y) >= threshold
}

/**
 * @param {{ x: number, y: number } | undefined} last
 * @param {{ x: number, y: number }} next
 * @param {number} [minDelta]
 */
function shouldSendLiveMove(last, next, minDelta = LIVE_MOVE_MIN_DELTA) {
  if (!last) return true
  return Math.hypot(next.x - last.x, next.y - last.y) >= minDelta
}

/**
 * Converts a trackpad/wheel scroll event over a fitted screen into a
 * normalized touch-drag delta. The host's scroll delta already carries the
 * drag direction (scrolling up moves the content/touch up), so it maps
 * directly onto the synthetic touch movement.
 * @param {any} event
 * @param {number} [gain]
 * @returns {{ nx: number, ny: number, dx: number, dy: number } | undefined}
 */
function scrollTouchDelta(event, gain = SCROLL_TOUCH_GAIN) {
  if (!event || typeof event !== "object") return undefined
  if (event.inside === false) return undefined
  if (typeof event.nx !== "number" || typeof event.ny !== "number") return undefined
  if (!Number.isFinite(event.nx) || !Number.isFinite(event.ny)) return undefined
  const rawX = typeof event.dx === "number" && Number.isFinite(event.dx) ? event.dx : 0
  const rawY = typeof event.dy === "number" && Number.isFinite(event.dy) ? event.dy : 0
  if (rawX === 0 && rawY === 0) return undefined
  const width = typeof event.width === "number" && event.width > 0 ? event.width : 300
  const height = typeof event.height === "number" && event.height > 0 ? event.height : 650
  const safeGain = Number.isFinite(gain) && gain > 0 ? gain : SCROLL_TOUCH_GAIN
  // Trackpad deltas are already pixel-precise points; wheel notches arrive as
  // coarse lines, so give them a line-to-points boost.
  const unitScale = event.precise === false ? SCROLL_WHEEL_LINE_SCALE : 1
  return {
    nx: Math.min(1, Math.max(0, event.nx)),
    ny: Math.min(1, Math.max(0, event.ny)),
    dx: rawX === 0 ? 0 : ((rawX * unitScale) / width) * safeGain,
    dy: rawY === 0 ? 0 : ((rawY * unitScale) / height) * safeGain,
  }
}

/**
 * @param {number} value
 */
function clampScrollPoint(value) {
  return Math.min(SCROLL_TOUCH_MAX, Math.max(SCROLL_TOUCH_MIN, value))
}

/**
 * Picks where a contact starts on one axis. Moving along an axis starts near
 * the side it is moving away from so a single drag covers most of the screen
 * before it needs to lift; the stationary axis stays near the pointer inside
 * the safe area.
 * @param {number} position
 * @param {number} direction
 */
function scrollAnchor(position, direction) {
  if (direction > 0) return SCROLL_ANCHOR_MIN
  if (direction < 0) return SCROLL_ANCHOR_MAX
  return Math.min(SCROLL_ANCHOR_MAX, Math.max(SCROLL_ANCHOR_MIN, position))
}

/**
 * Plans the synthetic touches for one normalized scroll delta.
 *
 * Trackpad scrolling is continuous but a finger contact is not: a touch has to
 * stay inside the screen. Vertical lists keep scrolling by lifting at an edge
 * and re-anchoring on the opposite safe side; starting each drag near the side
 * it moves away from makes each contact cover most of the screen before it
 * lifts. Horizontal surfaces are usually paged: lifting at the edge mid-scroll
 * would end the page drag and snap back before the next drag begins, so a
 * horizontal virtual finger simply stops at the edge like a real thumb swipe
 * and the next trackpad gesture starts fresh.
 *
 * @param {{ x: number, y: number } | undefined} state
 * @param {{ nx: number, ny: number, dx: number, dy: number }} delta
 * @returns {{
 *   x: number,
 *   y: number,
 *   events: Array<{ phase: "down" | "move" | "up", x: number, y: number }>,
 * }}
 */
function planScrollTouch(state, delta) {
  let x = state ? state.x : scrollAnchor(delta.nx, delta.dx)
  let y = state ? state.y : scrollAnchor(delta.ny, delta.dy)
  /** @type {Array<{ phase: "down" | "move" | "up", x: number, y: number }>} */
  const events = []
  if (!state) events.push({ phase: "down", x, y })
  let remainingX = delta.dx
  let remainingY = delta.dy
  for (let step = 0; step < 4; step += 1) {
    if (Math.abs(remainingX) < 1e-6 && Math.abs(remainingY) < 1e-6) break
    const clampedX = clampScrollPoint(x + remainingX)
    const clampedY = clampScrollPoint(y + remainingY)
    const usedX = clampedX - x
    const usedY = clampedY - y
    remainingX -= usedX
    remainingY -= usedY
    if (Math.abs(usedX) > 1e-6 || Math.abs(usedY) > 1e-6) {
      x = clampedX
      y = clampedY
      events.push({ phase: "move", x, y })
    }
    // Horizontal surfaces are usually paged. A lift mid-drag makes iOS snap
    // back to a page and loses the drag; let the virtual finger rest at the
    // edge instead of re-anchoring until the next gesture.
    remainingX = 0
    if (Math.abs(remainingY) < 1e-6) break
    // The vertical drag reached an edge: lift and re-anchor on the opposite
    // safe side so the next contact has almost a full screen of travel in the
    // same direction.
    events.push({ phase: "up", x, y })
    y = scrollAnchor(0, remainingY)
    x = Math.min(SCROLL_ANCHOR_MAX, Math.max(SCROLL_ANCHOR_MIN, x))
    events.push({ phase: "down", x, y })
  }
  return { x, y, events }
}

/**
 * Turns a ui.surface pointer event into a normalized point, or undefined when
 * it falls outside the fitted image content rect.
 * @param {any} event
 * @returns {{ x: number, y: number } | undefined}
 */
function pointerPoint(event) {
  if (!event || typeof event !== "object") return undefined
  if (typeof event.nx !== "number" || typeof event.ny !== "number") return undefined
  if (event.inside === false) return undefined
  return {
    x: Math.min(1, Math.max(0, event.nx)),
    y: Math.min(1, Math.max(0, event.ny)),
  }
}

/**
 * Decides whether releasing the pointer is a swipe or a tap.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} end
 * @param {number} [threshold]
 * @returns {"swipe" | "tap"}
 */
function pointerGesture(start, end, threshold = DRAG_TAP_THRESHOLD) {
  return dragMoved(start, end, threshold) ? "swipe" : "tap"
}

module.exports = {
  ANDROID_PAINT_TIMEOUT_MS,
  DRAG_MOVE_THRESHOLD,
  DRAG_TAP_THRESHOLD,
  LIVE_MOVE_MIN_DELTA,
  SCROLL_ANCHOR_MAX,
  SCROLL_ANCHOR_MIN,
  SCROLL_TOUCH_GAIN,
  SCROLL_TOUCH_MAX,
  SCROLL_TOUCH_MIN,
  SCROLL_WHEEL_LINE_SCALE,
  SWIPE_DURATION,
  bezelMaxWidth,
  dragMoved,
  groupDevices,
  isTabletDisplay,
  planScrollTouch,
  pointerGesture,
  pointerPoint,
  sameStreamDevice,
  screenChrome,
  scrollTouchDelta,
  shouldFallbackAndroidPaint,
  shouldFallbackAndroidVideo,
  shouldSendLiveMove,
  showsScreenPlaceholder,
  supportsRotation,
  toggleDevicePicker,
  togglePaneMenu,
  usesAndroidVideo,
}
