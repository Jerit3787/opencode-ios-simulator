// Shared runtime state shapes and pure derived helpers for the Simulator GUI.

const {
  isTabletDisplay,
  supportsRotation,
} = require("./panel-stream")

const FALLBACK_DISPLAY = Object.freeze({
  width: 402,
  height: 874,
  scale: 3,
  orientation: "portrait",
})

const SETTINGS_SESSION = "settings"
const PREVIEW_POLL_SECONDS = 0.8
const STATE_POLL_TICKS = 8
const FRAME_POLL_SECONDS = 0.12
const FRAME_SLOW_POLL_SECONDS = 0.6
const FRAME_FAST_WINDOW_MS = 1500
const FRAME_MAX_BACKOFF_MS = 4000

/** @param {string} sessionId */
function createPanelState(sessionId) {
  return {
    sessionId: String(sessionId || ""),
    directory: "",
    started: false,
    closed: false,
    active: false,
    state: undefined,
    stateKey: "",
    devices: [],
    devicesLoaded: false,
    loadingDevices: false,
    deviceOptions: undefined,
    loadingOptions: false,
    pending: false,
    fetchingState: false,
    fetchingFrame: false,
    framePng: undefined,
    frameImage: undefined,
    frameWidth: undefined,
    frameHeight: undefined,
    pendingFrameImage: undefined,
    pendingFramePng: undefined,
    pendingFrameWidth: undefined,
    pendingFrameHeight: undefined,
    pendingFrameTimer: null,
    frameToken: undefined,
    frameDevice: undefined,
    frameError: undefined,
    frameBackoffMs: 0,
    frameRetryAt: 0,
    frameActiveUntil: 0,
    frameFetchedAt: 0,
    videoUrl: undefined,
    videoFailedUrl: undefined,
    videoStartedAt: 0,
    surfaceUrl: undefined,
    surfaceSocket: undefined,
    surfaceFailedUrl: undefined,
    surfaceImage: undefined,
    surfaceWidth: undefined,
    surfaceHeight: undefined,
    surfaceLive: false,
    surfaceReadyTimer: null,
    error: undefined,
    zoom: 1,
    drag: undefined,
    scrollTouch: undefined,
    pollTask: null,
    frameTimer: null,
  }
}

function createAddDialogState() {
  return {
    open: false,
    generation: 0,
    sessionID: "",
    platform: /** @type {"ios" | "android"} */ ("ios"),
    choices: undefined,
    loading: false,
    submitting: false,
    error: undefined,
    existingNames: [],
    runtimeId: "",
    deviceTypeId: "",
    image: "",
    deviceId: "",
    autoName: "",
    nameTouched: false,
    requestId: 0,
  }
}

function createLifecycleState() {
  return {
    open: false,
    generation: 0,
    data: undefined,
    submitting: false,
    error: undefined,
  }
}

function createPreviewState() {
  return {
    open: false,
    generation: 0,
    sessionID: "",
    mode: /** @type {"mini" | "popout"} */ ("mini"),
    png: undefined,
    image: undefined,
    frameToken: undefined,
    width: undefined,
    height: undefined,
    deviceName: "Simulator",
    loading: true,
    error: undefined,
    refreshing: false,
  }
}

function createEditorState() {
  return {
    open: false,
    generation: 0,
    sessionID: "",
    deviceName: "Simulator",
    originalPng: "",
    basePng: "",
    previewPng: "",
    image: undefined,
    originalWidth: 0,
    originalHeight: 0,
    width: 0,
    height: 0,
    strokes: [],
    tool: /** @type {"pen" | "crop"} */ ("pen"),
    color: "#ff3b30",
    draft: undefined,
    cropStart: undefined,
    crop: undefined,
    drawing: false,
    saving: false,
    rendering: false,
    error: undefined,
    seq: 0,
    renderedSeq: 0,
  }
}

function createSettingsState() {
  return {
    settings: undefined,
    saving: false,
    loading: false,
    loaded: false,
    error: undefined,
    loadVersion: 0,
    started: false,
  }
}

/** @param {any} entry */
function displayFor(entry) {
  const state = entry && entry.state
  return state && state.display ? state.display : FALLBACK_DISPLAY
}

/** @param {any} entry */
function attachedFor(entry) {
  const state = entry && entry.state
  return state ? state.attached : undefined
}

/** @param {any} entry */
function isAndroidEntry(entry) {
  const state = entry && entry.state
  if (!state) return false
  const attached = state.attached
  if (attached && attached.kind === "android") return true
  if (state.kind === "android") return true
  return !!(state.android && state.android.phase)
}

/** @param {any} entry */
function isBusyEntry(entry) {
  return !!(entry && ((entry.state && entry.state.busy) || entry.pending))
}

/** @param {any} entry */
function axeMissing(entry) {
  if (isAndroidEntry(entry)) return false
  const state = entry && entry.state
  return !!(state && state.axe && state.axe.installed === false)
}

/** @param {any} entry */
function androidMissing(entry) {
  const android = entry && entry.state && entry.state.android
  return !!android && (!android.adb || !android.emulator)
}

/** @param {any} entry */
function shownError(entry) {
  if (!entry) return undefined
  if (entry.error) return entry.error
  if (entry.frameError) return entry.frameError
  return entry.state ? entry.state.error : undefined
}

/** @param {any} entry */
function recordingEntry(entry) {
  return !!(entry && entry.state && entry.state.recording === true)
}

/** @param {any} entry */
function macClipboardEnabled(entry) {
  const settings = entry && entry.state && entry.state.settings
  return settings && typeof settings.macClipboard === "boolean"
    ? settings.macClipboard
    : true
}

/** @param {any} entry */
function isTabletEntry(entry) {
  const display = displayFor(entry)
  const attached = attachedFor(entry)
  const scale = attached && attached.kind === "android" ? display.scale : 1
  return isTabletDisplay({
    width: display.width / (scale || 1),
    height: display.height / (scale || 1),
  })
}

/** @param {any} entry */
function canInteract(entry) {
  return !!attachedFor(entry) && !isBusyEntry(entry)
}

/** @param {any} entry */
function canRotate(entry) {
  const attached = attachedFor(entry)
  return supportsRotation(attached && attached.kind, attached && attached.name)
}

/** @param {any} entry */
function liveTouchEnabled(entry) {
  return !!(entry && entry.state && entry.state.liveTouch === true)
}

/**
 * @param {any} state
 */
function stateKey(state) {
  if (!state || typeof state !== "object") return ""
  try {
    return JSON.stringify(state)
  } catch {
    return ""
  }
}

/**
 * Updates an entry's state and clears the frame when the attached device
 * changes. Returns true when the state actually changed.
 * @param {any} entry
 * @param {any} next
 */
function applyPanelStateValue(entry, next) {
  if (!entry || !next || typeof next !== "object") return false
  const key = stateKey(next)
  if (key === entry.stateKey) return false
  entry.state = next
  entry.stateKey = key
  return true
}

/**
 * Unwraps event payloads that may arrive as `{ sessionID, ... }` or nested
 * under `data` in a transport envelope.
 * @param {any} payload
 */
function unwrapEventPayload(payload) {
  let current = payload
  for (
    let depth = 0;
    depth < 3 &&
    current !== null &&
    typeof current === "object" &&
    current.sessionID == null &&
    current.data !== null &&
    typeof current.data === "object";
    depth += 1
  ) {
    current = current.data
  }
  return current
}

/**
 * Finds a session directly or across every connected server.
 * @param {any} Sessions
 * @param {string} sessionId
 */
function lookupSession(Sessions, sessionId) {
  if (!Sessions || typeof sessionId !== "string" || sessionId === "") return null
  try {
    const direct = Sessions.Get(sessionId)
    if (direct) return direct
  } catch {
    // Fall through to the list search.
  }
  try {
    const list =
      typeof Sessions.List === "function" ? Sessions.List({ server: "*" }) : []
    if (Array.isArray(list)) {
      const found = list.find((session) => session && session.id === sessionId)
      if (found) return found
    }
  } catch {
    // No session list available.
  }
  return null
}

/**
 * Memo version shared by panel/dialog/settings renders.
 * @param {any} env
 * @param {any} view
 * @param {string} [extra]
 */
function memoVersion(env, view, extra) {
  const locale = env && env.I18n && typeof env.I18n.Locale === "function"
    ? env.I18n.Locale().id
    : ""
  return `${env.changed.Version()}|${view && view.dark ? "d" : "l"}|${locale}${
    extra ? `|${extra}` : ""
  }`
}

module.exports = {
  FALLBACK_DISPLAY,
  FRAME_FAST_WINDOW_MS,
  FRAME_MAX_BACKOFF_MS,
  FRAME_POLL_SECONDS,
  FRAME_SLOW_POLL_SECONDS,
  PREVIEW_POLL_SECONDS,
  SETTINGS_SESSION,
  STATE_POLL_TICKS,
  androidMissing,
  applyPanelStateValue,
  attachedFor,
  axeMissing,
  canInteract,
  canRotate,
  createAddDialogState,
  createEditorState,
  createLifecycleState,
  createPanelState,
  createPreviewState,
  createSettingsState,
  displayFor,
  isAndroidEntry,
  isBusyEntry,
  isTabletEntry,
  liveTouchEnabled,
  lookupSession,
  macClipboardEnabled,
  memoVersion,
  recordingEntry,
  shownError,
  stateKey,
  unwrapEventPayload,
}
