// Simulator panel: menu bar, device picker popover, live screenshot surface,
// notices, busy overlay, dock row, and all panel actions.

const ui = require("@opencode/ui")
const { errorText } = require("./errors")
const { sessionRpc } = require("./rpc")
const stream = require("./stream")
const panelStream = require("./panel-stream")
const stateHelpers = require("./state")
const { keyEventCommand } = require("./keyboard")

const {
  FRAME_FAST_WINDOW_MS,
  FRAME_MAX_BACKOFF_MS,
  FRAME_POLL_SECONDS,
  FRAME_SLOW_POLL_SECONDS,
  STATE_POLL_TICKS,
  createPanelState,
  displayFor,
  isAndroidEntry,
  isBusyEntry,
  isTabletEntry,
  macClipboardEnabled,
  memoVersion,
  recordingEntry,
  shownError,
  stateKey,
} = stateHelpers
const {
  DRAG_MOVE_THRESHOLD,
  DRAG_TAP_THRESHOLD,
  SWIPE_DURATION,
  bezelMaxWidth,
  dragMoved,
  groupDevices,
  pointerGesture,
  pointerPoint,
  sameStreamDevice,
  planScrollTouch,
  screenChrome,
  scrollTouchDelta,
  shouldSendLiveMove,
  showsScreenPlaceholder,
  supportsRotation,
} = panelStream

const VIDEO_STREAM_GRACE_MS = 4000
const SURFACE_READY_TIMEOUT_SECONDS = 8
const FRAME_READY_POLL_SECONDS = 0.02
const SCROLL_IDLE_LIFT_SECONDS = 0.12
const KEYBOARD_TEXT_FLUSH_SECONDS = 0.015

const MENU_BUTTON_STYLE = Object.freeze({
  variant: "ghost-muted",
  size: "small",
})

const NOTICE_TITLE = Object.freeze({
  size: 13,
  weight: "semibold",
  lineHeight: 18,
  color: "status-warning",
  wrap: true,
})

const NOTICE_BODY = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "text-muted",
  wrap: true,
})

const ERROR_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "status-danger",
  role: "alert",
  wrap: true,
})

const PICKER_ROW = Object.freeze({
  role: "button",
  focusable: true,
  w: "full",
  px: 8,
  py: 5,
  radius: 4,
  gap: 8,
  align: "center",
  hover: "surface-hover",
  press: "surface-press",
  hoverTransition: "instant",
})

const PICKER_HEADING = Object.freeze({
  size: 11,
  weight: "semibold",
  lineHeight: 16,
  color: "text-weaker",
})

function menuKey(sessionId, name) {
  return `sim-menu-${name}-${sessionId}`
}

function devicePickerKey(sessionId) {
  return `sim-device-picker-${sessionId}`
}

function rpcFor(env, entry) {
  return sessionRpc(
    env.rpc,
    entry.sessionId,
    entry.directory ? { directory: entry.directory } : undefined,
  )
}

function isState(value) {
  return !!(
    value &&
    typeof value === "object" &&
    "busy" in value &&
    ("axe" in value || "android" in value || "settings" in value)
  )
}

function deviceKey(state) {
  const attached = state && state.attached
  return attached ? `${attached.kind}:${attached.id}` : undefined
}

function currentAttached(entry) {
  return entry && entry.state ? entry.state.attached : undefined
}

function setEntryError(env, entry, message) {
  if (!entry) return
  entry.error = message
  env.redraw()
}

function cancelHandle(handle) {
  if (!handle) return
  try {
    task.cancel(handle)
  } catch {
    // Already finished.
  }
}

function videoFailed(env, entry) {
  if (!entry || !entry.videoUrl || typeof env.Images?.VideoFailed !== "function") return false
  try {
    return !!env.Images.VideoFailed(entry.videoUrl)
  } catch {
    return false
  }
}

function videoUsable(env, entry) {
  if (!entry || !entry.videoUrl) return false
  if (entry.videoFailedUrl === entry.videoUrl) return false
  return !videoFailed(env, entry)
}

function videoStreaming(env, entry) {
  if (!videoUsable(env, entry)) return false
  return Date.now() - (entry.videoStartedAt || 0) >= VIDEO_STREAM_GRACE_MS
}

function syncVideo(entry, next) {
  if (!entry) return
  const attached = next && next.attached
  const url =
    attached && attached.kind === "ios" && typeof next.streamHlsUrl === "string"
      ? next.streamHlsUrl
      : undefined
  if (!url) {
    entry.videoUrl = undefined
    entry.videoFailedUrl = undefined
    entry.videoStartedAt = 0
    return
  }
  if (entry.videoUrl === url) return
  entry.videoUrl = url
  entry.videoFailedUrl = undefined
  entry.videoStartedAt = Date.now()
}

function surfaceSupported(env) {
  return !!(
    env &&
    env.WebSocket &&
    typeof env.WebSocket.Connect === "function" &&
    env.Images &&
    typeof env.Images.CreateSurface === "function" &&
    typeof env.Images.UpdateRgba === "function"
  )
}

function stateSurfaceUrl(entry) {
  const state = entry && entry.state
  const attached = state && state.attached
  if (!attached || attached.kind !== "ios") return undefined
  const url = state.streamSurfaceUrl
  return typeof url === "string" && url.length > 0 ? url : undefined
}

function surfaceRequested(entry) {
  const url = stateSurfaceUrl(entry)
  return !!(url && entry.surfaceFailedUrl !== url)
}

function liveSurface(entry) {
  return !!(surfaceRequested(entry) && entry.surfaceLive && entry.surfaceImage)
}

function framesPaused(env, entry) {
  if (surfaceRequested(entry)) return !!(entry.surfaceLive && entry.surfaceImage)
  return videoStreaming(env, entry)
}

function closeSurface(env, entry) {
  if (!entry) return
  liftScrollTouch(env, entry, !entry.closed && !env.disposed)
  if (entry.surfaceReadyTimer) {
    cancelHandle(entry.surfaceReadyTimer)
    entry.surfaceReadyTimer = null
  }
  const socket = entry.surfaceSocket
  const image = entry.surfaceImage
  entry.surfaceSocket = undefined
  entry.surfaceImage = undefined
  entry.surfaceWidth = undefined
  entry.surfaceHeight = undefined
  entry.surfaceLive = false
  if (socket) {
    try {
      socket.Close()
    } catch {
      // The host may already have closed the connection.
    }
  }
  if (image) stream.releaseImage(env.Images, image)
}

function failSurface(env, entry, handle) {
  if (!entry || entry.closed || env.disposed) return
  if (handle && entry.surfaceSocket !== handle) return
  const failed = entry.surfaceUrl || stateSurfaceUrl(entry)
  closeSurface(env, entry)
  if (failed) entry.surfaceFailedUrl = failed
  markFrameActive(entry)
  env.redraw()
}

function onSurfaceMessage(env, entry, handle, message) {
  if (!entry || entry.closed || env.disposed || entry.surfaceSocket !== handle) return
  if (!message || typeof message !== "object") return
  if (message.binary) {
    const image = entry.surfaceImage
    const width = entry.surfaceWidth
    const height = entry.surfaceHeight
    if (!image || typeof width !== "number" || typeof height !== "number") return
    const bytes = message.bytes
    if (!stream.isSurfaceFrame(bytes, width, height)) return
    let ok = false
    try {
      ok = !!env.Images.UpdateRgba(image, bytes, width, height)
    } catch {
      ok = false
    }
    if (!ok) {
      failSurface(env, entry, handle)
      return
    }
    if (!entry.surfaceLive) {
      entry.surfaceLive = true
      if (entry.frameError) entry.frameError = undefined
      if (entry.error) entry.error = undefined
      if (entry.surfaceReadyTimer) {
        cancelHandle(entry.surfaceReadyTimer)
        entry.surfaceReadyTimer = null
      }
      env.redraw()
    }
    return
  }
  if (typeof message.text !== "string") return
  const init = stream.parseSurfaceInit(message.text)
  if (!init) return
  if (
    entry.surfaceImage &&
    entry.surfaceWidth === init.width &&
    entry.surfaceHeight === init.height
  ) {
    return
  }
  if (entry.surfaceImage) {
    stream.replaceImage(env.Images, entry.surfaceImage, null)
    entry.surfaceImage = undefined
  }
  let image
  try {
    image = env.Images.CreateSurface(init.width, init.height)
  } catch {
    image = null
  }
  if (!image) {
    failSurface(env, entry, handle)
    return
  }
  entry.surfaceImage = image
  entry.surfaceWidth = init.width
  entry.surfaceHeight = init.height
  entry.surfaceLive = false
}

function openSurface(env, entry, url) {
  let handle
  try {
    handle = env.WebSocket.Connect(url)
  } catch {
    handle = undefined
  }
  if (!handle) {
    failSurface(env, entry)
    return
  }
  entry.surfaceSocket = handle
  entry.surfaceImage = undefined
  entry.surfaceWidth = undefined
  entry.surfaceHeight = undefined
  entry.surfaceLive = false
  handle.Message.Connect((message) => onSurfaceMessage(env, entry, handle, message))
  handle.Error.Connect(() => failSurface(env, entry, handle))
  handle.Closed.Connect(() => failSurface(env, entry, handle))
  entry.surfaceReadyTimer = task.delay(SURFACE_READY_TIMEOUT_SECONDS, () => {
    entry.surfaceReadyTimer = null
    if (entry.surfaceSocket === handle && !entry.surfaceLive) {
      failSurface(env, entry, handle)
    }
  })
}

function syncSurface(env, entry) {
  if (!entry) return
  const desired =
    !entry.closed && !env.disposed && entry.active ? stateSurfaceUrl(entry) : undefined
  if (entry.surfaceUrl !== desired) {
    closeSurface(env, entry)
    entry.surfaceUrl = desired
    entry.surfaceFailedUrl = undefined
  }
  if (!desired || entry.surfaceSocket || entry.surfaceFailedUrl === desired) return
  if (!surfaceSupported(env)) {
    entry.surfaceFailedUrl = desired
    return
  }
  openSurface(env, entry, desired)
}

function clearPendingFrame(env, entry) {
  if (!entry) return
  if (entry.pendingFrameTimer) {
    cancelHandle(entry.pendingFrameTimer)
    entry.pendingFrameTimer = null
  }
  const pending = entry.pendingFrameImage
  entry.pendingFrameImage = undefined
  entry.pendingFramePng = undefined
  entry.pendingFrameWidth = undefined
  entry.pendingFrameHeight = undefined
  if (pending) stream.replaceImage(env.Images, pending, null)
}

function promotePendingFrame(env, entry) {
  if (!entry || entry.closed || env.disposed || !entry.pendingFrameImage) return
  const pending = entry.pendingFrameImage
  const status = stream.imageStatus(env.Images, pending)
  if (status === "loading") {
    if (!entry.pendingFrameTimer) {
      entry.pendingFrameTimer = task.delay(FRAME_READY_POLL_SECONDS, () => {
        entry.pendingFrameTimer = null
        promotePendingFrame(env, entry)
      })
    }
    return
  }
  if (status === "failed") {
    clearPendingFrame(env, entry)
    return
  }
  const previous = entry.frameImage
  entry.frameImage = pending
  entry.framePng = entry.pendingFramePng
  entry.frameWidth = entry.pendingFrameWidth
  entry.frameHeight = entry.pendingFrameHeight
  entry.pendingFrameImage = undefined
  entry.pendingFramePng = undefined
  entry.pendingFrameWidth = undefined
  entry.pendingFrameHeight = undefined
  if (entry.pendingFrameTimer) {
    cancelHandle(entry.pendingFrameTimer)
    entry.pendingFrameTimer = null
  }
  if (previous && previous !== pending) stream.replaceImage(env.Images, previous, null)
  markFrameActive(entry)
  env.redraw()
}

function clearFrame(env, entry) {
  if (!entry) return
  if (entry.frameTimer) {
    cancelHandle(entry.frameTimer)
    entry.frameTimer = null
  }
  closeSurface(env, entry)
  entry.surfaceUrl = undefined
  entry.surfaceFailedUrl = undefined
  entry.videoUrl = undefined
  entry.videoFailedUrl = undefined
  entry.videoStartedAt = 0
  clearPendingFrame(env, entry)
  const previous = entry.frameImage
  entry.frameImage = undefined
  if (previous) stream.replaceImage(env.Images, previous, null)
  entry.framePng = undefined
  entry.frameWidth = undefined
  entry.frameHeight = undefined
  entry.frameToken = undefined
  entry.frameError = undefined
  entry.frameDevice = undefined
  entry.frameBackoffMs = 0
  entry.frameRetryAt = 0
  entry.frameActiveUntil = 0
  entry.frameFetchedAt = 0
}

function markFrameActive(entry) {
  if (!entry) return
  entry.frameActiveUntil = Date.now() + FRAME_FAST_WINDOW_MS
}

function scheduleFrame(env, entry, delayMs) {
  if (!entry || entry.closed || env.disposed) return
  markFrameActive(entry)
  if (entry.frameTimer) cancelHandle(entry.frameTimer)
  const delay = typeof delayMs === "number" && delayMs >= 0 ? delayMs : 40
  entry.frameTimer = task.delay(delay / 1000, () => {
    entry.frameTimer = null
    if (!entry.closed && !env.disposed) void loadFrame(env, entry)
  })
}

function applyState(env, entry, next) {
  if (!entry || !next || typeof next !== "object") return false
  const key = stateKey(next)
  if (key === entry.stateKey) return false
  const previous = entry.state
  entry.state = next
  entry.stateKey = key
  const previousDevice = deviceKey(previous)
  const nextDevice = deviceKey(next)
  if (!sameStreamDevice(previousDevice, nextDevice)) {
    clearFrame(env, entry)
    entry.frameDevice = nextDevice
  }
  if (next.attached && next.attached.kind !== "ios") {
    entry.deviceOptions = undefined
  }
  syncVideo(entry, next)
  syncSurface(env, entry)
  return true
}

async function loadDevices(env, entry) {
  if (!entry || entry.closed || env.disposed || entry.loadingDevices) return
  entry.loadingDevices = true
  try {
    const devices = await rpcFor(env, entry)("devices", {})
    if (entry.closed || env.disposed) return
    if (Array.isArray(devices)) {
      const previousKey = JSON.stringify(entry.devices)
      entry.devices = devices
      entry.devicesLoaded = true
      if (JSON.stringify(devices) !== previousKey) env.redraw()
    }
  } catch (cause) {
    if (entry.closed || env.disposed) return
    const message = errorText(cause)
    if (entry.error !== message) {
      entry.error = message
      env.redraw()
    }
  } finally {
    entry.loadingDevices = false
  }
}

async function loadDeviceOptions(env, entry) {
  if (!entry || entry.closed || env.disposed || entry.loadingOptions) return
  const attached = currentAttached(entry)
  if (!attached || attached.kind !== "ios") {
    if (entry.deviceOptions !== undefined) {
      entry.deviceOptions = undefined
      env.redraw()
    }
    return
  }
  entry.loadingOptions = true
  try {
    const options = await rpcFor(env, entry)("deviceOptions", {})
    if (entry.closed || env.disposed) return
    const previousKey = JSON.stringify(entry.deviceOptions)
    entry.deviceOptions = options
    if (JSON.stringify(options) !== previousKey) env.redraw()
  } catch {
    // The menu still works; labels fall back to placeholders.
  } finally {
    entry.loadingOptions = false
  }
}

async function refreshState(env, entry) {
  if (!entry || entry.closed || env.disposed || entry.fetchingState) return
  entry.fetchingState = true
  try {
    const next = await rpcFor(env, entry)("state", {})
    if (entry.closed || env.disposed) return
    const previousDevice = deviceKey(entry.state)
    const changed = applyState(env, entry, next)
    if (changed) {
      const nextDevice = deviceKey(next)
      if (nextDevice !== previousDevice) {
        if (next && next.attached) {
          void loadDevices(env, entry)
          if (next.attached.kind === "ios") void loadDeviceOptions(env, entry)
        }
      }
      env.redraw()
    }
  } catch (cause) {
    if (entry.closed || env.disposed) return
    if (!entry.state) {
      const message = errorText(cause)
      if (entry.error !== message) {
        entry.error = message
        env.redraw()
      }
    }
  } finally {
    entry.fetchingState = false
  }
}

async function loadFrame(env, entry) {
  if (!entry || entry.closed || env.disposed || entry.fetchingFrame) return
  const state = entry.state
  if (!state || !state.attached || state.busy) return
  if (framesPaused(env, entry)) return
  entry.fetchingFrame = true
  try {
    const shot = await rpcFor(env, entry)("frame", {
      previous: entry.frameImage ? entry.frameToken : undefined,
    })
    if (entry.closed || env.disposed) return
    if (!shot || typeof shot !== "object") return
    entry.frameFetchedAt = Date.now()
    entry.frameBackoffMs = 0
    entry.frameRetryAt = 0
    let changed = false
    if (shot.unchanged) {
      if (typeof shot.token === "string") entry.frameToken = shot.token
      if (entry.frameError) {
        entry.frameError = undefined
        changed = true
      }
      if (entry.error) {
        entry.error = undefined
        changed = true
      }
      if (changed) env.redraw()
      return
    }
    if (typeof shot.png !== "string" || shot.png.length === 0) return
    if (shot.png !== entry.framePng && shot.png !== entry.pendingFramePng) {
      const image = stream.decodePngImage(
        env.Images,
        shot.png,
        stream.FRAME_MAX_SIZE,
      )
      if (!image) {
        const message = "Couldn’t decode the screenshot."
        entry.frameRetryAt = Date.now() + 1000
        if (entry.frameError !== message) {
          entry.frameError = message
          env.redraw()
        }
        return
      }
      const currentStatus = stream.imageStatus(env.Images, entry.frameImage)
      if (!entry.frameImage || currentStatus === "failed") {
        clearPendingFrame(env, entry)
        const previous = entry.frameImage
        entry.frameImage = image
        stream.replaceImage(env.Images, previous, image)
        entry.framePng = shot.png
        entry.frameWidth = shot.width
        entry.frameHeight = shot.height
        entry.frameActiveUntil = Date.now() + FRAME_FAST_WINDOW_MS
        changed = true
      } else {
        // Keep the current frame on screen until the next one finishes
        // decoding so replacing images never flashes the placeholder.
        const previousPending = entry.pendingFrameImage
        if (previousPending && entry.pendingFrameTimer) {
          cancelHandle(entry.pendingFrameTimer)
          entry.pendingFrameTimer = null
        }
        if (previousPending && previousPending !== image) {
          stream.replaceImage(env.Images, previousPending, null)
        }
        entry.pendingFrameImage = image
        entry.pendingFramePng = shot.png
        entry.pendingFrameWidth = shot.width
        entry.pendingFrameHeight = shot.height
        promotePendingFrame(env, entry)
      }
    }
    if (typeof shot.token === "string") entry.frameToken = shot.token
    if (entry.frameError) {
      entry.frameError = undefined
      changed = true
    }
    if (entry.error) {
      // A live frame means the device and RPC path recovered; clear stale
      // failures (for example a screenshot timeout while the simulator booted).
      entry.error = undefined
      changed = true
    }
    if (changed) env.redraw()
  } catch (cause) {
    if (entry.closed || env.disposed) return
    const message = errorText(cause)
    entry.frameFetchedAt = Date.now()
    entry.frameBackoffMs =
      entry.frameBackoffMs > 0
        ? Math.min(FRAME_MAX_BACKOFF_MS, entry.frameBackoffMs * 2)
        : 500
    entry.frameRetryAt = Date.now() + entry.frameBackoffMs
    if (entry.frameError !== message) {
      entry.frameError = message
      env.redraw()
    }
  } finally {
    entry.fetchingFrame = false
  }
}

function startPanel(env, entry) {
  entry.started = true
  task.spawn(async () => {
    await Promise.all([refreshState(env, entry), loadDevices(env, entry)])
    if (entry.closed || env.disposed) return
    if (entry.state && entry.state.attached) {
      if (entry.state.attached.kind === "ios") void loadDeviceOptions(env, entry)
      await loadFrame(env, entry)
    }
  })
  entry.pollTask = task.spawn(async () => {
    let tick = 0
    while (!env.disposed && !entry.closed) {
      await task.wait(FRAME_POLL_SECONDS)
      if (env.disposed || entry.closed) break
      tick += 1
      if (!entry.active) continue
      if (tick % STATE_POLL_TICKS === 0) void refreshState(env, entry)
      if (
        !surfaceRequested(entry) &&
        entry.videoUrl &&
        entry.videoFailedUrl !== entry.videoUrl &&
        videoFailed(env, entry)
      ) {
        entry.videoFailedUrl = entry.videoUrl
        markFrameActive(entry)
        env.redraw()
      }
      const now = Date.now()
      const interval =
        (now < (entry.frameActiveUntil || 0)
          ? FRAME_POLL_SECONDS
          : FRAME_SLOW_POLL_SECONDS) * 1000
      if (
        !framesPaused(env, entry) &&
        stream.shouldFetchFrame(entry) &&
        now >= (entry.frameRetryAt || 0) &&
        now - (entry.frameFetchedAt || 0) >= interval
      ) {
        void loadFrame(env, entry)
      }
    }
  })
}

function ensurePanel(env, props) {
  const sessionId =
    props && typeof props.sessionId === "string" ? props.sessionId : ""
  let entry = env.panels.get(sessionId)
  if (!entry || entry.closed) {
    entry = createPanelState(sessionId)
    if (props && typeof props.directory === "string") {
      entry.directory = props.directory
    }
    env.panels.set(sessionId, entry)
    startPanel(env, entry)
  }
  if (props && typeof props.directory === "string") {
    entry.directory = props.directory
  }
  const activeSession = props && props.active ? sessionId : null
  if (env.activePanelSession !== activeSession) {
    const previous = env.panels.get(env.activePanelSession)
    if (previous) previous.active = false
    env.activePanelSession = activeSession
  }
  const wasActive = entry.active
  entry.active = !!(props && props.active)
  if (entry.active !== wasActive) {
    syncSurface(env, entry)
  }
  if (entry.active && !wasActive) {
    void refreshState(env, entry)
    void loadDevices(env, entry)
    if (entry.state && entry.state.attached) void loadFrame(env, entry)
  }
  return entry
}

function onClose(env, props) {
  const sessionId = props && typeof props.sessionId === "string" ? props.sessionId : ""
  const entry = env.panels.get(sessionId)
  if (!entry) return
  env.Popover.Close()
  entry.closed = true
  entry.active = false
  if (entry.pollTask) {
    cancelHandle(entry.pollTask)
    entry.pollTask = null
  }
  clearKeyboard(entry)
  clearFrame(env, entry)
  env.panels.delete(sessionId)
  if (env.activePanelSession === sessionId) env.activePanelSession = null
}

function disposeAll(env) {
  for (const [sessionId, entry] of Array.from(env.panels.entries())) {
    entry.closed = true
    entry.active = false
    if (entry.pollTask) {
      cancelHandle(entry.pollTask)
      entry.pollTask = null
    }
    clearKeyboard(entry)
    clearFrame(env, entry)
    env.panels.delete(sessionId)
  }
  env.activePanelSession = null
}

function refreshAfterDeviceChange(env, sessionId) {
  const entry = env.panels.get(sessionId)
  if (!entry || entry.closed) return
  void loadDevices(env, entry)
  void refreshState(env, entry)
  if (entry.active && entry.state && entry.state.attached) {
    void loadFrame(env, entry)
  }
}

function refreshDevicesOnly(env, sessionId) {
  const entry = env.panels.get(sessionId)
  if (!entry || entry.closed) return
  void loadDevices(env, entry)
}

function clearFrameForSession(env, sessionId) {
  const entry = env.panels.get(sessionId)
  if (!entry) return
  clearFrame(env, entry)
  env.redraw()
}

function attachedUdidFor(env, sessionId) {
  const entry = env.panels.get(sessionId)
  const attached = currentAttached(entry)
  return attached && attached.udid ? attached.udid : undefined
}

function onStateChanged(env, sessionId, state) {
  const entry = env.panels.get(sessionId)
  if (!entry || entry.closed) return
  const previousDevice = deviceKey(entry.state)
  if (!applyState(env, entry, state)) return
  const nextDevice = deviceKey(state)
  if (nextDevice !== previousDevice) {
    void loadDevices(env, entry)
    if (state.attached && state.attached.kind === "ios") {
      void loadDeviceOptions(env, entry)
    }
  }
  env.redraw()
}

function perform(env, entry, run, options) {
  if (!entry || entry.closed || env.disposed || entry.pending) return
  entry.pending = true
  entry.error = undefined
  env.redraw()
  task.spawn(async () => {
    try {
      const result = await run()
      if (entry.closed || env.disposed) return
      if (isState(result)) {
        const previousDevice = deviceKey(entry.state)
        applyState(env, entry, result)
        const nextDevice = deviceKey(result)
        if (nextDevice !== previousDevice) {
          void loadDevices(env, entry)
          if (result.attached && result.attached.kind === "ios") {
            void loadDeviceOptions(env, entry)
          }
        }
      }
      if (options && typeof options.after === "function") options.after()
      scheduleFrame(
        env,
        entry,
        options && typeof options.frameDelay === "number" ? options.frameDelay : 40,
      )
      env.redraw()
    } catch (cause) {
      if (entry.closed || env.disposed) return
      entry.error = errorText(cause)
      env.redraw()
    } finally {
      entry.pending = false
      if (!env.disposed && !entry.closed) env.redraw()
    }
  })
}

function deviceAction(env, entry, method, input, options) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const opts = options || {}
  const rpc = rpcFor(env, entry)
  perform(
    env,
    entry,
    async () => {
      const result = await rpc(method, input || {})
      if (isState(result)) return result
      return await rpc("state", {})
    },
    {
      frameDelay: opts.frameDelay,
      after: () => {
        if (typeof opts.after === "function") opts.after()
        if (opts.reloadOptions) void loadDeviceOptions(env, entry)
        if (opts.reloadDevices) void loadDevices(env, entry)
        if (opts.refreshState) void refreshState(env, entry)
      },
    },
  )
}

function attach(env, entry, kind, id) {
  if (!entry || entry.closed || env.disposed) return
  if (isBusyEntry(entry)) return
  env.Popover.Close()
  const rpc = rpcFor(env, entry)
  const targetKind = kind === "android" ? "android" : "ios"
  perform(
    env,
    entry,
    () =>
      rpc("attach", {
        kind: targetKind,
        ...(id ? { id } : {}),
      }),
    {
      frameDelay: 350,
      after: () => {
        void loadDevices(env, entry)
      },
    },
  )
}

function detach(env, entry) {
  if (!entry || entry.closed || env.disposed) return
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(env, entry, () => rpc("detach", {}), {
    frameDelay: 40,
    after: () => {
      clearFrame(env, entry)
      void loadDevices(env, entry)
    },
  })
}

function press(env, entry, button) {
  deviceAction(env, entry, "button", { button }, { frameDelay: 60 })
}

function rotate(env, entry) {
  deviceAction(
    env,
    entry,
    "rotate",
    { direction: "right" },
    { frameDelay: 250, refreshState: true },
  )
}

function cancelBoot(env, entry) {
  if (!entry || entry.closed || env.disposed) return
  const rpc = rpcFor(env, entry)
  task.spawn(async () => {
    try {
      const next = await rpc("cancelBoot", {})
      if (entry.closed || env.disposed) return
      if (isState(next)) applyState(env, entry, next)
      env.redraw()
    } catch (cause) {
      if (entry.closed || env.disposed) return
      setEntryError(env, entry, errorText(cause))
    }
  })
}

function shutdown(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(env, entry, () => rpc("shutdown", {}), {
    frameDelay: 40,
    after: () => {
      clearFrame(env, entry)
      void loadDevices(env, entry)
    },
  })
}

function restart(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(env, entry, () => rpc("restart", {}), {
    frameDelay: 40,
    after: () => {
      clearFrame(env, entry)
      void loadDevices(env, entry)
      void refreshState(env, entry)
    },
  })
}

function refresh(env, entry) {
  if (!entry || entry.closed || env.disposed || isBusyEntry(entry)) return
  if (entry.pending) return
  const rpc = rpcFor(env, entry)
  perform(
    env,
    entry,
    async () => {
      const next = await rpc("state", {})
      let devices
      try {
        devices = await rpc("devices", {})
      } catch {
        devices = undefined
      }
      if (isState(next)) {
        const previousDevice = deviceKey(entry.state)
        applyState(env, entry, next)
        const nextDevice = deviceKey(next)
        if (nextDevice !== previousDevice && next.attached) {
          if (next.attached.kind === "ios") void loadDeviceOptions(env, entry)
        }
        if (Array.isArray(devices)) {
          entry.devices = devices
          entry.devicesLoaded = true
        }
        return undefined
      }
      return next
    },
    { frameDelay: 300 },
  )
}

function editAction(env, entry, modifiers, keycode) {
  deviceAction(env, entry, "keyCombo", { modifiers, keycode }, { frameDelay: 200 })
}

function pasteAction(env, entry) {
  deviceAction(
    env,
    entry,
    "paste",
    { fromMac: macClipboardEnabled(entry) },
    { frameDelay: 200 },
  )
}

function toggleMacClipboard(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(env, entry, () => rpc("setSettings", { macClipboard: !macClipboardEnabled(entry) }), {
    frameDelay: 40,
  })
}

function clipboardAction(env, entry, action) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(
    env,
    entry,
    async () => {
      const result = await rpc("clipboard", { action })
      env.Toast.Show({
        title: action === "get" ? "Copied from simulator" : "Sent to simulator",
        description:
          action === "get"
            ? result && result.text
              ? result.text.slice(0, 80)
              : "The simulator clipboard is empty."
            : "The Mac clipboard is now on the simulator.",
      })
      return await rpc("state", {})
    },
    { frameDelay: 40 },
  )
}

async function addMediaFiles(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  try {
    const paths = await env.Workspace.PickFileAsync({
      multiple: true,
      title: "Add photos, videos, or files",
    })
    if (!paths || paths.length === 0) return
    deviceAction(
      env,
      entry,
      "addMedia",
      { paths: [...paths] },
      {
        frameDelay: 40,
        after: () => {
          env.Toast.Show({
            title: "Added to simulator",
            description: `${paths.length} file${paths.length === 1 ? "" : "s"}`,
          })
        },
      },
    )
  } catch (cause) {
    setEntryError(env, entry, errorText(cause))
  }
}

function setAppearance(env, entry, appearance) {
  deviceAction(env, entry, "setAppearance", { appearance }, {
    frameDelay: 200,
    reloadOptions: true,
  })
}

function setStatusBar(env, entry, mode) {
  deviceAction(env, entry, "setStatusBar", { mode }, {
    frameDelay: 200,
    reloadOptions: true,
  })
}

function toggleSlowAnimations(env, entry) {
  const enabled = !(entry.deviceOptions && entry.deviceOptions.slowAnimations)
  deviceAction(env, entry, "setSlowAnimations", { enabled }, {
    frameDelay: 120,
    reloadOptions: true,
  })
}

function setKeyboard(env, entry, enabled) {
  deviceAction(env, entry, "setHardwareKeyboard", { enabled }, {
    frameDelay: 120,
    reloadOptions: true,
  })
}

function captureScreenshot(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(
    env,
    entry,
    async () => {
      const result = await rpc("saveScreenshot", { open: false })
      env.Toast.Show({
        title: "Screenshot saved",
        description: result && typeof result.path === "string" ? result.path : "",
      })
      return undefined
    },
    { frameDelay: 40 },
  )
}

function openScreenshotEditor(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  perform(
    env,
    entry,
    async () => {
      const shot = await rpc("screenshot", {})
      if (!shot || typeof shot.png !== "string" || shot.png.length === 0) {
        throw new Error("The screenshot was empty.")
      }
      if (shot.png !== entry.framePng) {
        const image = stream.decodePngImage(env.Images, shot.png)
        if (image) {
          clearPendingFrame(env, entry)
          const previous = entry.frameImage
          entry.frameImage = image
          stream.replaceImage(env.Images, previous, image)
          entry.framePng = shot.png
          entry.frameWidth = shot.width
          entry.frameHeight = shot.height
        }
      }
      const attached = currentAttached(entry)
      env.dialogs.editor.open({
        sessionID: entry.sessionId,
        png: shot.png,
        deviceName: attached && attached.name ? attached.name : "Simulator",
      })
      return undefined
    },
    { frameDelay: 40 },
  )
}

function toggleRecording(env, entry) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const rpc = rpcFor(env, entry)
  if (recordingEntry(entry)) {
    perform(
      env,
      entry,
      async () => {
        const result = await rpc("stopRecording", {})
        env.Toast.Show({
          title: "Recording saved",
          description: result && typeof result.path === "string" ? result.path : "",
        })
        return await rpc("state", {})
      },
      { frameDelay: 120 },
    )
    return
  }
  perform(env, entry, () => rpc("startRecording", {}), { frameDelay: 120 })
}

function zoomBy(env, entry, delta) {
  entry.zoom = Math.min(2, Math.max(0.5, entry.zoom + delta))
  env.redraw()
}

function setZoom(env, entry, value) {
  entry.zoom = Math.min(2, Math.max(0.5, value))
  env.redraw()
}

function openAddSimulator(env, entry) {
  if (!entry) return
  env.Popover.Close()
  env.dialogs.add.open({
    sessionID: entry.sessionId,
    platform: isAndroidEntry(entry) ? "android" : "ios",
    existingNames: entry.devices.map((device) => device.name),
  })
}

function openLifecycle(env, entry, mode) {
  const device = currentAttached(entry)
  if (!device) return
  env.Popover.Close()
  env.dialogs.lifecycle.open({
    sessionID: entry.sessionId,
    mode,
    deviceName: device.name,
    id: device.id,
    ...(device.udid ? { udid: device.udid } : {}),
  })
}

function openPreview(env, entry, mode) {
  if (!currentAttached(entry)) {
    env.Toast.Show({
      title: "No simulator attached",
      description: "Attach a device before opening a preview.",
    })
    return
  }
  env.Popover.Close()
  env.dialogs.preview.open({ sessionID: entry.sessionId, mode })
}

function openPicker(env, entry) {
  if (!entry) return
  void loadDevices(env, entry)
  env.Popover.Open({
    id: "device-picker",
    anchorKey: devicePickerKey(entry.sessionId),
    side: "bottom",
    align: "start",
    gap: 6,
    data: { sessionId: entry.sessionId },
  })
}

function togglePicker(env, entry) {
  if (!entry) return
  const isOpen = env.Popover.IsOpen("device-picker")
  if (!isOpen) void loadDevices(env, entry)
  env.Popover.Toggle({
    id: "device-picker",
    anchorKey: devicePickerKey(entry.sessionId),
    side: "bottom",
    align: "start",
    gap: 6,
    data: { sessionId: entry.sessionId },
  })
}

function sendLiveTouch(env, entry, phase, point) {
  const socket = entry && entry.surfaceSocket
  if (socket && entry.surfaceLive && surfaceRequested(entry)) {
    try {
      if (socket.Send(JSON.stringify({ type: "touch", phase, x: point.x, y: point.y }))) {
        return
      }
    } catch {
      // Fall through to the RPC path if the socket is going away.
    }
  }
  const method =
    phase === "down" ? "touchDown" : phase === "move" ? "touchMove" : "touchUp"
  const rpc = rpcFor(env, entry)
  const send = () =>
    rpc(method, {
      x: point.x,
      y: point.y,
      unit: "percent",
    })
  // A live touch can produce down, moves, and up within a few milliseconds.
  // Keep the RPCs ordered so the server's HID helper never receives a move
  // before its down (which it rejects with "no active touch").
  const run = entry.touchQueue ? entry.touchQueue.then(send, send) : send()
  entry.touchQueue = run.then(
    () => undefined,
    () => undefined,
  )
  void run.catch((cause) => {
    if (!entry.closed && !env.disposed) {
      setEntryError(env, entry, errorText(cause))
    }
  })
}

function liftScrollTouch(env, entry, send) {
  const state = entry && entry.scrollTouch
  if (!state) return
  if (state.timer) cancelHandle(state.timer)
  entry.scrollTouch = undefined
  if (send && !entry.closed && !env.disposed) {
    sendLiveTouch(env, entry, "up", { x: state.x, y: state.y })
  }
}

/**
 * Trackpad/wheel scrolling over the screen drives a continuous touch drag:
 * down on the first scroll event, moved by each delta (with momentum events
 * keeping the drag alive), then lifted after a short idle gap. Vertical drags
 * lift and re-anchor near the opposite safe side when they reach an edge;
 * horizontal drags rest at the edge so paged views do not snap back mid-scroll.
 */
function keyboardFor(entry) {
  if (!entry.keyboard) {
    entry.keyboard = { text: "", timer: null, queue: [], sending: false }
  }
  return entry.keyboard
}

function clearKeyboard(entry) {
  const keyboard = entry && entry.keyboard
  if (!keyboard) return
  if (keyboard.timer) {
    cancelHandle(keyboard.timer)
    keyboard.timer = null
  }
  keyboard.text = ""
  keyboard.queue = []
}

function flushKeyboardText(env, entry) {
  const keyboard = entry.keyboard
  if (!keyboard) return
  if (keyboard.timer) {
    cancelHandle(keyboard.timer)
    keyboard.timer = null
  }
  if (!keyboard.text) return
  const text = keyboard.text
  keyboard.text = ""
  keyboard.queue.push({ method: "type", input: { text } })
  pumpKeyboard(env, entry)
}

function pumpKeyboard(env, entry) {
  const keyboard = entry.keyboard
  if (!keyboard || keyboard.sending || keyboard.queue.length === 0) return
  if (entry.closed || env.disposed || !currentAttached(entry) || isBusyEntry(entry)) {
    keyboard.queue = []
    keyboard.text = ""
    return
  }
  const item = keyboard.queue.shift()
  keyboard.sending = true
  markFrameActive(entry)
  const rpc = rpcFor(env, entry)
  let pending
  try {
    pending = rpc(item.method, item.input)
  } catch (cause) {
    keyboard.sending = false
    setEntryError(env, entry, errorText(cause))
    return
  }
  void Promise.resolve(pending).then(
    () => {
      keyboard.sending = false
      if (entry.closed || env.disposed) return
      scheduleFrame(env, entry, 30)
      pumpKeyboard(env, entry)
    },
    (cause) => {
      keyboard.sending = false
      if (entry.closed || env.disposed) return
      setEntryError(env, entry, errorText(cause))
      pumpKeyboard(env, entry)
    },
  )
}

function sendKeyCommand(env, entry, command) {
  if (!command || !entry || entry.closed || env.disposed) return
  const keyboard = keyboardFor(entry)
  if (command.kind === "type") {
    keyboard.text += command.text
    if (!keyboard.timer) {
      keyboard.timer = task.delay(KEYBOARD_TEXT_FLUSH_SECONDS, () => {
        keyboard.timer = null
        flushKeyboardText(env, entry)
      })
    }
    return
  }
  // Non-text commands stay ordered after any pending text bursts.
  flushKeyboardText(env, entry)
  if (command.kind === "key") {
    keyboard.queue.push({ method: "key", input: { keycode: command.keycode } })
  } else if (command.kind === "keyCombo") {
    keyboard.queue.push({
      method: "keyCombo",
      input: { modifiers: command.modifiers, keycode: command.keycode },
    })
  } else if (command.kind === "paste") {
    keyboard.queue.push({
      method: "paste",
      input: { fromMac: macClipboardEnabled(entry) },
    })
  } else {
    return
  }
  pumpKeyboard(env, entry)
}

function onSurfaceKeyDown(env, entry, event) {
  if (!entry || entry.closed || env.disposed) return
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const command = keyEventCommand(event, isAndroidEntry(entry) ? "android" : "ios")
  if (!command) return
  markFrameActive(entry)
  sendKeyCommand(env, entry, command)
}

function onSurfaceScroll(env, entry, event) {
  if (!entry || entry.closed || env.disposed) return
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  if (entry.drag) return
  if (!(entry.state && entry.state.liveTouch === true)) return
  const delta = scrollTouchDelta(event)
  if (!delta) return
  markFrameActive(entry)
  const previous = entry.scrollTouch
  const plan = planScrollTouch(previous, delta)
  if (previous && previous.timer) cancelHandle(previous.timer)
  const state = (entry.scrollTouch = { x: plan.x, y: plan.y, timer: null })
  for (const touch of plan.events) {
    sendLiveTouch(env, entry, touch.phase, { x: touch.x, y: touch.y })
  }
  state.timer = task.delay(SCROLL_IDLE_LIFT_SECONDS, () => {
    const current = entry.scrollTouch
    if (!current) return
    current.timer = null
    liftScrollTouch(env, entry, true)
  })
}

function onSurfaceDown(env, entry, event) {
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  if (event && event.button && event.button !== "left" && event.button !== "none") {
    return
  }
  const point = pointerPoint(event)
  if (!point) return
  liftScrollTouch(env, entry, true)
  markFrameActive(entry)
  const live = !!(entry.state && entry.state.liveTouch === true)
  entry.drag = {
    startX: point.x,
    startY: point.y,
    x: point.x,
    y: point.y,
    moved: false,
    live,
    sentX: point.x,
    sentY: point.y,
  }
  if (live) sendLiveTouch(env, entry, "down", point)
}

function onSurfaceMove(env, entry, event) {
  const drag = entry.drag
  if (!drag) return
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  const point = pointerPoint(event)
  if (!point) return
  markFrameActive(entry)
  drag.x = point.x
  drag.y = point.y
  if (
    !drag.moved &&
    dragMoved({ x: drag.startX, y: drag.startY }, point, DRAG_MOVE_THRESHOLD)
  ) {
    drag.moved = true
  }
  if (!drag.live) return
  if (!shouldSendLiveMove({ x: drag.sentX, y: drag.sentY }, point)) return
  drag.sentX = point.x
  drag.sentY = point.y
  sendLiveTouch(env, entry, "move", point)
}

function onSurfaceUp(env, entry, event) {
  const drag = entry.drag
  entry.drag = undefined
  if (!drag) return
  if (!currentAttached(entry) || isBusyEntry(entry)) return
  markFrameActive(entry)
  const point = pointerPoint(event) || { x: drag.x, y: drag.y }
  if (drag.live) {
    sendLiveTouch(env, entry, "up", point)
    scheduleFrame(env, entry, 30)
    return
  }
  const rpc = rpcFor(env, entry)
  if (
    pointerGesture(
      { x: drag.startX, y: drag.startY },
      point,
      DRAG_TAP_THRESHOLD,
    ) === "swipe"
  ) {
    perform(
      env,
      entry,
      async () => {
        const result = await rpc("swipe", {
          startX: drag.startX,
          startY: drag.startY,
          endX: point.x,
          endY: point.y,
          unit: "percent",
          duration: SWIPE_DURATION,
        })
        if (isState(result)) return result
        return await rpc("state", {})
      },
      { frameDelay: 60 },
    )
    return
  }
  perform(
    env,
    entry,
    async () => {
      const result = await rpc("tap", {
        x: point.x,
        y: point.y,
        unit: "percent",
      })
      if (isState(result)) return result
      return await rpc("state", {})
    },
    { frameDelay: 40 },
  )
}

function dragPointerPoint(event) {
  if (!event || typeof event !== "object") return undefined
  if (typeof event.fx !== "number" || typeof event.fy !== "number") return undefined
  return {
    x: Math.min(1, Math.max(0, event.fx)),
    y: Math.min(1, Math.max(0, event.fy)),
  }
}

function onVideoDrag(env, entry, event) {
  if (!event || typeof event !== "object") return
  const point = dragPointerPoint(event)
  if (event.phase === "up" && event.cancelled) {
    const drag = entry.drag
    entry.drag = undefined
    if (!drag) return
    if (drag.live) sendLiveTouch(env, entry, "up", { x: drag.x, y: drag.y })
    return
  }
  if (!point) return
  const synthetic = { nx: point.x, ny: point.y, inside: true, button: "left" }
  if (event.phase === "down") onSurfaceDown(env, entry, synthetic)
  else if (event.phase === "move") onSurfaceMove(env, entry, synthetic)
  else if (event.phase === "up") onSurfaceUp(env, entry, synthetic)
}

function appearanceLabel(entry) {
  const value = entry.deviceOptions && entry.deviceOptions.appearance
  return value === "light" ? "Light" : value === "dark" ? "Dark" : "…"
}

function statusLabel(entry) {
  const value = entry.deviceOptions && entry.deviceOptions.statusBar
  return value === "live"
    ? "Live"
    : value === "9:41-full"
      ? "9:41"
      : value === "9:41"
        ? "9:41"
        : value === "custom"
          ? "Custom"
          : "…"
}

function buildEditItems(env, entry) {
  const attached = currentAttached(entry)
  const android = isAndroidEntry(entry)
  const canAct = !!attached && !isBusyEntry(entry)
  const items = []
  if (attached && !android) {
    items.push(
      { id: "undo", title: "Undo", keys: "mod+z", enabled: canAct },
      { id: "redo", title: "Redo", keys: "mod+shift+z", enabled: canAct },
      { kind: "separator" },
      { id: "cut", title: "Cut", keys: "mod+x", enabled: canAct },
      { id: "copy", title: "Copy", keys: "mod+c", enabled: canAct },
      { id: "paste", title: "Paste", keys: "mod+v", enabled: canAct },
      { id: "delete", title: "Delete", keys: "backspace", enabled: canAct },
      { id: "select-all", title: "Select all", keys: "mod+a", enabled: canAct },
      { kind: "separator" },
      {
        id: "toggle-mac-clipboard",
        title: "Use Mac clipboard when pasting",
        checked: macClipboardEnabled(entry),
        enabled: canAct,
      },
      { id: "clipboard-get", title: "Get clipboard", enabled: canAct },
      { id: "clipboard-send", title: "Send clipboard", enabled: canAct },
      { kind: "separator" },
    )
  }
  items.push(
    { id: "save-screenshot", title: "Save screenshot", enabled: canAct },
    { id: "annotate-screenshot", title: "Annotate screenshot", enabled: canAct },
  )
  if (!android) {
    items.push({
      id: "toggle-recording",
      title: recordingEntry(entry) ? "Stop recording" : "Record video",
      enabled: canAct,
    })
  }
  return items
}

function runEditAction(env, entry, id) {
  switch (id) {
    case "undo":
      editAction(env, entry, [227], 29)
      break
    case "redo":
      editAction(env, entry, [227, 225], 29)
      break
    case "cut":
      editAction(env, entry, [227], 27)
      break
    case "copy":
      editAction(env, entry, [227], 6)
      break
    case "paste":
      pasteAction(env, entry)
      break
    case "delete":
      editAction(env, entry, [], 42)
      break
    case "select-all":
      editAction(env, entry, [227], 4)
      break
    case "toggle-mac-clipboard":
      toggleMacClipboard(env, entry)
      break
    case "clipboard-get":
      clipboardAction(env, entry, "get")
      break
    case "clipboard-send":
      clipboardAction(env, entry, "send")
      break
    case "save-screenshot":
      captureScreenshot(env, entry)
      break
    case "annotate-screenshot":
      openScreenshotEditor(env, entry)
      break
    case "toggle-recording":
      toggleRecording(env, entry)
      break
  }
}

async function openEditMenu(env, entry) {
  try {
    const picked = await env.Menu.OpenAsync({
      anchorKey: menuKey(entry.sessionId, "edit"),
      items: buildEditItems(env, entry),
      label: "Edit",
      align: "start",
    })
    if (picked) runEditAction(env, entry, picked)
  } catch (cause) {
    setEntryError(env, entry, errorText(cause))
  }
}

function buildDeviceItems(env, entry) {
  const attached = currentAttached(entry)
  const android = isAndroidEntry(entry)
  const busy = isBusyEntry(entry)
  const options = entry.deviceOptions
  const canRotate = supportsRotation(
    attached && attached.kind,
    attached && attached.name,
  )
  const items = []
  items.push({
    id: "toggle-attach",
    title: attached ? "Detach simulator" : "Attach simulator",
    enabled: !busy,
  })
  if (attached && !android) {
    items.push(
      {
        id: "appearance",
        title: "Appearance",
        detail: appearanceLabel(entry),
        enabled: !busy,
        children: [
          {
            id: "appearance-light",
            title: "Light",
            checked: !!(options && options.appearance === "light"),
          },
          {
            id: "appearance-dark",
            title: "Dark",
            checked: !!(options && options.appearance === "dark"),
          },
        ],
      },
      {
        id: "keyboard",
        title: "Keyboard",
        enabled: !busy,
        children: [
          { id: "keyboard-soft", title: "Show on-screen keyboard" },
          { id: "keyboard-hardware", title: "Use hardware keyboard" },
        ],
      },
      { id: "add-media", title: "Add photos, videos, or files…", enabled: !busy },
      { kind: "separator" },
      {
        id: "slow-animations",
        title: "Slow animations",
        checked: !!(options && options.slowAnimations),
        enabled: !busy,
      },
      {
        id: "status-bar",
        title: "Status bar",
        detail: statusLabel(entry),
        enabled: !busy,
        children: [
          {
            id: "status-live",
            title: "Live",
            checked: !!(options && options.statusBar === "live"),
          },
          {
            id: "status-941",
            title: "9:41",
            checked: !!(options && options.statusBar === "9:41"),
          },
          {
            id: "status-941-full",
            title: "9:41, full signal and battery",
            checked: !!(options && options.statusBar === "9:41-full"),
          },
        ],
      },
      { kind: "separator" },
    )
  }
  if (attached) {
    items.push({ id: "home", title: "Home", enabled: !busy })
    if (android) {
      items.push(
        { id: "back", title: "Back", enabled: !busy },
        { id: "recents", title: "Recents", enabled: !busy },
      )
    } else {
      items.push(
        { id: "lock", title: "Lock", enabled: !busy },
        { id: "rotate", title: "Rotate device", enabled: !busy && canRotate },
        { id: "volume-up", title: "Volume up", enabled: !busy },
        { id: "volume-down", title: "Volume down", enabled: !busy },
      )
    }
    items.push(
      { id: "restart", title: "Restart", enabled: !busy },
      { id: "shutdown", title: "Shut down", enabled: !busy },
      { kind: "separator" },
    )
    if (android) {
      items.push(
        { id: "rename-avd", title: "Rename AVD…", enabled: !busy },
        { id: "wipe-avd", title: "Wipe data…", enabled: !busy, danger: true },
        { id: "delete-avd", title: "Delete AVD…", enabled: !busy, danger: true },
      )
    } else {
      items.push(
        { id: "rename", title: "Rename…", enabled: !busy },
        { id: "erase", title: "Erase…", enabled: !busy, danger: true },
        { id: "delete", title: "Delete…", enabled: !busy, danger: true },
      )
    }
    items.push({ kind: "separator" })
  }
  if (android) {
    items.push({ id: "launch-emulator", title: "Launch emulator…" })
  } else {
    items.push({ id: "add-simulator", title: "Add simulator…" })
  }
  items.push({ id: "refresh-devices", title: "Refresh devices", enabled: !busy })
  return items
}

function runDeviceMenuAction(env, entry, id) {
  switch (id) {
    case "toggle-attach":
      if (currentAttached(entry)) detach(env, entry)
      else openPicker(env, entry)
      break
    case "appearance-light":
      setAppearance(env, entry, "light")
      break
    case "appearance-dark":
      setAppearance(env, entry, "dark")
      break
    case "keyboard-soft":
      setKeyboard(env, entry, false)
      break
    case "keyboard-hardware":
      setKeyboard(env, entry, true)
      break
    case "add-media":
      void addMediaFiles(env, entry)
      break
    case "slow-animations":
      toggleSlowAnimations(env, entry)
      break
    case "status-live":
      setStatusBar(env, entry, "live")
      break
    case "status-941":
      setStatusBar(env, entry, "9:41")
      break
    case "status-941-full":
      setStatusBar(env, entry, "9:41-full")
      break
    case "home":
      press(env, entry, "home")
      break
    case "back":
      press(env, entry, "back")
      break
    case "recents":
      press(env, entry, "recents")
      break
    case "lock":
      press(env, entry, "lock")
      break
    case "rotate":
      rotate(env, entry)
      break
    case "volume-up":
      press(env, entry, "volume-up")
      break
    case "volume-down":
      press(env, entry, "volume-down")
      break
    case "restart":
      restart(env, entry)
      break
    case "shutdown":
      shutdown(env, entry)
      break
    case "rename":
      openLifecycle(env, entry, "rename")
      break
    case "erase":
      openLifecycle(env, entry, "erase")
      break
    case "delete":
      openLifecycle(env, entry, "delete")
      break
    case "rename-avd":
      openLifecycle(env, entry, "rename_avd")
      break
    case "wipe-avd":
      openLifecycle(env, entry, "wipe_avd")
      break
    case "delete-avd":
      openLifecycle(env, entry, "delete_avd")
      break
    case "launch-emulator":
      openPicker(env, entry)
      break
    case "add-simulator":
      openAddSimulator(env, entry)
      break
    case "refresh-devices":
      refresh(env, entry)
      break
  }
}

async function openDeviceMenu(env, entry) {
  try {
    const attached = currentAttached(entry)
    if (attached && attached.kind === "ios" && !entry.loadingOptions) {
      await loadDeviceOptions(env, entry)
    }
    if (!entry || entry.closed || env.disposed) return
    const picked = await env.Menu.OpenAsync({
      anchorKey: menuKey(entry.sessionId, "device"),
      items: buildDeviceItems(env, entry),
      label: "Device",
      align: "start",
    })
    if (picked) runDeviceMenuAction(env, entry, picked)
  } catch (cause) {
    setEntryError(env, entry, errorText(cause))
  }
}

async function openViewMenu(env, entry) {
  try {
    const attached = currentAttached(entry)
    const items = [
      { id: "zoom-in", title: "Zoom in", enabled: entry.zoom < 2 },
      { id: "zoom-out", title: "Zoom out", enabled: entry.zoom > 0.5 },
      { id: "zoom-fit", title: "Zoom to fit" },
      { kind: "separator" },
      { id: "mini-view", title: "Mini view", enabled: !!attached },
      { id: "popout", title: "Pop out", enabled: !!attached },
      { kind: "separator" },
      { id: "settings", title: "Simulator settings…" },
    ]
    const picked = await env.Menu.OpenAsync({
      anchorKey: menuKey(entry.sessionId, "view"),
      items,
      label: "View",
      align: "start",
    })
    if (!picked) return
    switch (picked) {
      case "zoom-in":
        zoomBy(env, entry, 0.15)
        break
      case "zoom-out":
        zoomBy(env, entry, -0.15)
        break
      case "zoom-fit":
        setZoom(env, entry, 1)
        break
      case "mini-view":
        openPreview(env, entry, "mini")
        break
      case "popout":
        openPreview(env, entry, "popout")
        break
      case "settings":
        env.Layout.OpenSettings("ios-simulator")
        break
    }
  } catch (cause) {
    setEntryError(env, entry, errorText(cause))
  }
}

function menuButton(env, entry, id, text, open) {
  return ui.button({
    ...MENU_BUTTON_STYLE,
    key: menuKey(entry.sessionId, id),
    text,
    menuTrigger: true,
    onPress: () => open(env, entry),
  })
}

function buildNoticeCard(key, title, body, extra) {
  return ui.box(
    {
      key,
      w: "full",
      px: 10,
      py: 8,
      radius: 8,
      fill: "status-warning-bg",
      border: "status-warning",
      borderWidth: 0.5,
    },
    [
      ui.col({ w: "full", gap: 4, align: "start" }, [
        ui.text(title, NOTICE_TITLE),
        ui.text(body, NOTICE_BODY),
        ...(extra || []),
      ]),
    ],
  )
}

function buildDockButton(icon, label, help, onPress, disabled, pressed, color) {
  return ui.iconButton({
    key: `sim-dock-${icon}`,
    icon,
    label,
    help,
    helpSide: "top",
    variant: "ghost-muted",
    size: "normal",
    disabled,
    pressed,
    ...(color ? { color } : {}),
    onPress,
  })
}

function buildBusyOverlay(env, entry) {
  const state = entry.state
  const text =
    state && state.actor === "agent"
      ? "Agent is using this device"
      : state && state.action === "boot"
        ? "Booting the device…"
        : state && state.action === "create"
          ? "Creating the device…"
          : state && state.action
            ? state.action
            : "Working…"
  const children = [
    ui.row(
      {
        pad: 10,
        gap: 8,
        radius: 10,
        fill: "surface-1",
        border: "border-base",
        borderWidth: 0.5,
        shadow: "floating",
        align: "center",
      },
      [
        ui.loader({ size: 14 }),
        ui.text(text, {
          size: 12,
          weight: "medium",
          color: "text-base",
          noWrap: true,
        }),
        ...(state && state.android && state.android.phase
          ? [
              ui.button({
                key: "sim-busy-cancel",
                text: "Cancel",
                variant: "neutral",
                size: "small",
                onPress: () => cancelBoot(env, entry),
              }),
            ]
          : []),
      ],
    ),
  ]
  return ui.box(
    {
      key: "sim-busy",
      pin: { left: 0, top: 0, right: 0, bottom: 0 },
      center: true,
      fill: ui.hex("#00000080"),
    },
    children,
  )
}

function buildEmptyState(env, entry, state, busy) {
  if (busy) {
    const bootingAndroid = !!(state && state.android && state.android.phase)
    const title = bootingAndroid
      ? "Booting the Android emulator…"
      : state && (state.action === "attach" || state.action === "boot")
        ? "Booting the simulator…"
        : "Working…"
    return ui.col(
      { key: "sim-empty", center: true, pad: 20, gap: 8, maxW: 340, align: "center" },
      [
        ui.loader({ size: 22 }),
        ui.text(title, {
          size: 14,
          weight: "semibold",
          color: "text-strong",
          textAlign: "center",
        }),
        ui.text("This can take a few seconds on the first boot.", {
          size: 12,
          lineHeight: 18,
          color: "text-muted",
          textAlign: "center",
          wrap: true,
        }),
        ...(state && state.android && state.android.phase
          ? [
              ui.button({
                key: "sim-empty-cancel",
                text: "Cancel",
                variant: "contrast",
                onPress: () => cancelBoot(env, entry),
              }),
            ]
          : []),
      ],
    )
  }
  const checks = []
  if (state && state.axe && state.axe.installed) {
    checks.push(
      ui.text("✓ Xcode and Simulator installed", {
        key: "sim-check-ios",
        size: 12,
        lineHeight: 18,
        color: "text-muted",
        textAlign: "center",
      }),
    )
  }
  if (state && state.android && state.android.adb && state.android.emulator) {
    checks.push(
      ui.text("✓ Android SDK and adb installed", {
        key: "sim-check-android",
        size: 12,
        lineHeight: 18,
        color: "text-muted",
        textAlign: "center",
      }),
    )
  }
  return ui.col(
    { key: "sim-empty", center: true, pad: 20, gap: 8, maxW: 340, align: "center" },
    [
      ui.text("Attach a simulator so OpenCode can see your app", {
        key: "sim-empty-title",
        size: 14,
        weight: "semibold",
        color: "text-strong",
        textAlign: "center",
        wrap: true,
      }),
      ui.text(
        "OpenCode will control this simulator and take screenshots of its entire screen.",
        {
          key: "sim-empty-body",
          size: 12,
          lineHeight: 18,
          color: "text-muted",
          textAlign: "center",
          wrap: true,
        },
      ),
      ui.text("Shut-down devices boot automatically.", {
        key: "sim-empty-auto",
        size: 12,
        lineHeight: 18,
        color: "text-muted",
        textAlign: "center",
        wrap: true,
      }),
      ...checks,
      ui.button({
        key: "sim-empty-attach",
        text: "Attach simulator",
        variant: "contrast",
        onPress: () => openPicker(env, entry),
      }),
    ],
  )
}

function buildBezel(env, entry, props, display, attached, busy, zoom, ratio, tablet) {
  const paneW =
    typeof props.width === "number" && props.width > 0 ? props.width : 520
  const paneH =
    typeof props.height === "number" && props.height > 0 ? props.height : 600
  const availW = Math.max(160, paneW - 36)
  const availH = Math.max(180, paneH - 190)
  const base = Math.min(availW, availH * ratio - 14, bezelMaxWidth(tablet))
  const bezelWidth = Math.max(170, base) * zoom
  const chrome = screenChrome(bezelWidth, tablet)
  const canAct = !busy
  const frameStatus = entry.frameImage
    ? (() => {
        try {
          const value = env.Images.State(entry.frameImage)
          return value && value.status ? value.status : "none"
        } catch {
          return "failed"
        }
      })()
    : "none"
  const surfaceLive = liveSurface(entry)
  const liveVideo = !surfaceLive && !surfaceRequested(entry) && !!videoUsable(env, entry)
  const hasFrame = !!entry.framePng && frameStatus !== "failed"
  const placeholder =
    !surfaceLive &&
    !liveVideo &&
    showsScreenPlaceholder({
      hasFrame,
      live: false,
      painted: false,
    })
  const screenChildren = []
  if (placeholder) {
    screenChildren.push(
      ui.box(
        {
          key: "sim-screen-empty",
          pin: { left: 0, top: 0, right: 0, bottom: 0 },
          center: true,
        },
        [
          ui.text(busy ? "Working…" : "Waiting for the screen…", {
            size: 13,
            color: "text-muted",
            textAlign: "center",
          }),
        ],
      ),
    )
  }
  if (surfaceLive) {
    screenChildren.push(
      ui.surface({
        key: "sim-surface",
        image: entry.surfaceImage,
        w: "full",
        h: "full",
        fit: "contain",
        radius: chrome.screenRadius,
        placeholder: "bg-base",
        label: `${attached.name} screen`,
        focusable: true,
        captureKeys: true,
        onKeyDown: canAct ? (event) => onSurfaceKeyDown(env, entry, event) : undefined,
        onPointerDown: canAct
          ? (event) => onSurfaceDown(env, entry, event)
          : undefined,
        onPointerMove: canAct
          ? (event) => onSurfaceMove(env, entry, event)
          : undefined,
        onPointerUp: canAct ? (event) => onSurfaceUp(env, entry, event) : undefined,
        onScroll: canAct ? (event) => onSurfaceScroll(env, entry, event) : undefined,
      }),
    )
  } else if (liveVideo) {
    screenChildren.push(
      ui.box(
        {
          key: "sim-video-wrap",
          w: "full",
          h: "full",
          label: `${attached.name} screen`,
          onDrag: canAct ? (event) => onVideoDrag(env, entry, event) : undefined,
        },
        [
          ui.video({
            key: "sim-video",
            src: entry.videoUrl,
            w: "full",
            h: "full",
            fit: "contain",
            radius: chrome.screenRadius,
            muted: true,
            loop: true,
            playing: true,
          }),
        ],
      ),
    )
  } else {
    screenChildren.push(
      ui.surface({
        key: "sim-surface",
        image: entry.frameImage,
        w: "full",
        h: "full",
        fit: "contain",
        placeholder: "bg-weak",
        label: `${attached.name} screen`,
        focusable: true,
        captureKeys: true,
        onKeyDown: canAct ? (event) => onSurfaceKeyDown(env, entry, event) : undefined,
        onPointerDown: canAct
          ? (event) => onSurfaceDown(env, entry, event)
          : undefined,
        onPointerMove: canAct
          ? (event) => onSurfaceMove(env, entry, event)
          : undefined,
        onPointerUp: canAct ? (event) => onSurfaceUp(env, entry, event) : undefined,
        onScroll: canAct ? (event) => onSurfaceScroll(env, entry, event) : undefined,
      }),
    )
  }
  if (busy) screenChildren.push(buildBusyOverlay(env, entry))
  return ui.box(
    {
      key: "sim-bezel",
      w: bezelWidth,
      pad: chrome.padding,
      radius: chrome.bezelRadius,
      fill: "bg-strong",
      border: "border-base",
      borderWidth: 1,
      shadow: "floating",
    },
    [
      ui.box(
        {
          key: "sim-screen",
          w: "full",
          aspect: ratio,
          radius: chrome.screenRadius,
          clip: true,
          fill: "bg-base",
        },
        screenChildren,
      ),
    ],
  )
}

function buildPanel(env, view, props, entry) {
  const state = entry.state
  const attached = currentAttached(entry)
  const display = displayFor(entry)
  const tablet = isTabletEntry(entry)
  const android = isAndroidEntry(entry)
  const busy = isBusyEntry(entry)
  const recording = recordingEntry(entry)
  const zoom = entry.zoom
  const ratio =
    display.width > 0 && display.height > 0 ? display.width / display.height : 1
  const error = shownError(entry)

  const menubar = ui.row(
    {
      key: "sim-menubar",
      w: "full",
      h: 36,
      px: 8,
      gap: 2,
      align: "center",
      shrink: false,
    },
    [
      menuButton(env, entry, "edit", "Edit", openEditMenu),
      menuButton(env, entry, "device", "Device", openDeviceMenu),
      menuButton(env, entry, "view", "View", openViewMenu),
      ...(recording
        ? [
            ui.pill({
              key: "sim-recording-pill",
              text: "Recording",
              icon: "ios-sim-record",
              tone: "danger",
            }),
          ]
        : []),
      ui.spacer({ key: "sim-menubar-spacer" }),
      ui.iconButton({
        key: "sim-zoom-out",
        icon: "minus",
        label: "Zoom out",
        help: "Zoom out",
        helpSide: "top",
        variant: "ghost-muted",
        size: "small",
        disabled: zoom <= 0.5,
        onPress: () => zoomBy(env, entry, -0.15),
      }),
      ui.button({
        key: "sim-zoom-fit",
        text: `${Math.round(zoom * 100)}%`,
        label: "Zoom to fit",
        help: "Zoom to fit",
        variant: "ghost-muted",
        size: "small",
        onPress: () => setZoom(env, entry, 1),
      }),
      ui.iconButton({
        key: "sim-zoom-in",
        icon: "plus",
        label: "Zoom in",
        help: "Zoom in",
        helpSide: "top",
        variant: "ghost-muted",
        size: "small",
        disabled: zoom >= 2,
        onPress: () => zoomBy(env, entry, 0.15),
      }),
    ],
  )

  const deviceRow = ui.row(
    { key: "sim-device-row", w: "full", px: 8, pb: 8, gap: 8, align: "center", shrink: false },
    [
      ui.box(
        {
          key: devicePickerKey(entry.sessionId),
          role: "button",
          focusable: true,
          label: attached ? `Simulator: ${attached.name}` : "Choose simulator",
          w: "full",
          grow: 1,
          minW: 0,
          px: 10,
          py: 6,
          radius: 8,
          fill: "surface-1",
          border: "border-base",
          borderWidth: 0.5,
          hover: "surface-hover",
          press: "surface-press",
          hoverTransition: "instant",
          onPress: () => togglePicker(env, entry),
        },
        [
          ui.row({ w: "full", gap: 8, align: "center" }, [
            ui.col({ grow: 1, shrink: true, minW: 0, gap: 1 }, [
              ui.text(attached ? attached.name : "Choose simulator", {
                size: 13,
                weight: "medium",
                lineHeight: 16,
                color: attached ? "text-base" : "text-muted",
                truncate: true,
                noWrap: true,
              }),
              ...(attached
                ? [
                    ui.text(
                      attached.kind === "android"
                        ? attached.runtime && attached.runtime !== "Android"
                          ? `Android · ${attached.runtime}`
                          : "Android"
                        : attached.runtime,
                      {
                        size: 11,
                        lineHeight: 14,
                        color: "text-weaker",
                        truncate: true,
                        noWrap: true,
                      },
                    ),
                  ]
                : []),
            ]),
            ...(attached
              ? [
                  ui.text(`${display.width}×${display.height}`, {
                    size: 11,
                    lineHeight: 14,
                    color: "text-weaker",
                    tabular: true,
                    noWrap: true,
                  }),
                ]
              : []),
            ui.icon("chevron-down", { size: 14, color: "icon-weak" }),
          ]),
        ],
      ),
    ],
  )

  const children = [
    menubar,
    deviceRow,
    ui.divider({ key: "sim-top-divider", color: "border-weak" }),
  ]

  if (stateHelpers.axeMissing(entry)) {
    children.push(
      ui.box({ key: "sim-axe-wrap", w: "full", px: 8, pt: 8 }, [
        buildNoticeCard(
          "sim-axe-notice",
          "AXe is needed for taps, typing, and live control.",
          "The screen still updates through simctl.",
          [
            ui.box(
              {
                key: "sim-axe-command",
                px: 8,
                py: 4,
                radius: 4,
                fill: "surface-2",
              },
              [
                ui.text("brew install cameroncooke/axe/axe", {
                  size: 12,
                  mono: true,
                  selectable: true,
                  color: "text-base",
                }),
              ],
            ),
            ui.button({
              key: "sim-axe-check",
              text: "Check again",
              variant: "neutral",
              size: "small",
              onPress: () => attach(env, entry, "ios"),
            }),
          ],
        ),
      ]),
    )
  }
  if (stateHelpers.androidMissing(entry)) {
    const androidState = state && state.android ? state.android : {}
    children.push(
      ui.box({ key: "sim-android-wrap", w: "full", px: 8, pt: 8 }, [
        buildNoticeCard(
          "sim-android-notice",
          "Android SDK or adb is missing.",
          androidState.error ||
            "Install Android Studio and the Android SDK to use emulators.",
          [
            ui.button({
              key: "sim-android-setup",
              text: "Open Android Studio setup",
              variant: "neutral",
              size: "small",
              onPress: () =>
                env.System.OpenExternal("https://developer.android.com/studio"),
            }),
          ],
        ),
      ]),
    )
  }

  const stageChildren = []
  if (attached) {
    try {
      stageChildren.push(
        buildBezel(env, entry, props, display, attached, busy, zoom, ratio, tablet),
      )
    } catch {
      stageChildren.push(
        ui.text("Waiting for the screen…", {
          key: "sim-stage-fallback",
          size: 13,
          color: "text-muted",
        }),
      )
    }
  } else {
    stageChildren.push(buildEmptyState(env, entry, state, busy))
  }
  children.push(
    ui.box(
      {
        key: "sim-stage",
        w: "full",
        grow: 1,
        minH: 0,
        pad: 8,
        center: zoom <= 1,
        scrollX: zoom > 1,
        scrollY: zoom > 1,
        fill: "bg-weak",
      },
      stageChildren,
    ),
  )

  if (error) {
    children.push(
      ui.box({ key: "sim-error-wrap", w: "full", px: 8, pt: 6, shrink: false }, [
        ui.box(
          {
            key: "sim-error",
            w: "full",
            px: 10,
            py: 8,
            radius: 6,
            fill: "status-danger-bg",
            border: "status-danger",
            borderWidth: 0.5,
          },
          [ui.text(error, ERROR_TEXT)],
        ),
      ]),
    )
  }

  const canAct = !!attached && !busy
  const canRotate = supportsRotation(attached && attached.kind, attached && attached.name)
  const dockButtons = android
    ? [
        buildDockButton(
          "ios-sim-home",
          "Home",
          "Home",
          () => press(env, entry, "home"),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-back",
          "Back",
          "Back",
          () => press(env, entry, "back"),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-recents",
          "Recents",
          "Recents",
          () => press(env, entry, "recents"),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-screenshot",
          "Screenshot",
          "Screenshot",
          () => captureScreenshot(env, entry),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-annotate",
          "Annotate",
          "Annotate",
          () => openScreenshotEditor(env, entry),
          !canAct,
          false,
        ),
      ]
    : [
        buildDockButton(
          "ios-sim-home",
          "Home",
          "Home",
          () => press(env, entry, "home"),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-rotate",
          "Rotate the device",
          canRotate
            ? "Rotate the device"
            : "Rotation needs an Android emulator, iPhone Duo, or physical device",
          () => rotate(env, entry),
          !canRotate || !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-screenshot",
          "Screenshot",
          "Screenshot",
          () => captureScreenshot(env, entry),
          !canAct,
          false,
        ),
        buildDockButton(
          "ios-sim-record",
          recording ? "Stop recording" : "Record video",
          recording ? "Stop recording" : "Record video",
          () => toggleRecording(env, entry),
          !canAct,
          recording,
          recording ? "status-danger" : undefined,
        ),
        buildDockButton(
          "ios-sim-annotate",
          "Annotate",
          "Annotate",
          () => openScreenshotEditor(env, entry),
          !canAct,
          false,
        ),
      ]

  children.push(
    ui.row(
      {
        key: "sim-dock-row",
        w: "full",
        py: 8,
        justify: "center",
        align: "center",
        shrink: false,
      },
      [
        ui.row(
          {
            key: "sim-dock",
            gap: 4,
            pad: 4,
            radius: 12,
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 0.5,
            align: "center",
          },
          dockButtons,
        ),
      ],
    ),
  )

  return ui.col(
    {
      key: `sim-panel-${entry.sessionId}`,
      w: "full",
      h: "full",
      gap: 0,
      fill: "bg-base",
    },
    children,
  )
}

function panelVersion(env, entry, props, view) {
  const status = stream.imageStatus(env.Images, entry.frameImage)
  const video = entry.videoUrl ? `${videoFailed(env, entry) ? "failed" : "active"}` : "none"
  const surface = liveSurface(entry)
    ? "live"
    : surfaceRequested(entry)
      ? "starting"
      : stateSurfaceUrl(entry)
        ? "fallback"
        : "none"
  const w = props && typeof props.width === "number" ? props.width : 0
  const h = props && typeof props.height === "number" ? props.height : 0
  const active = props && props.active ? 1 : 0
  const placement = props && props.placement ? props.placement : ""
  return memoVersion(
    env,
    view,
    `${w}x${h}:${active}:${placement}:${status}:${video}:${surface}`,
  )
}

function renderPanel(env, view, props) {
  const entry = ensurePanel(env, props)
  return view.Memo(
    `simulator-panel-${props.sessionId}`,
    panelVersion(env, entry, props, view),
    () => buildPanel(env, view, props, entry),
  )
}

function pickerRow(env, entry, key, label, onPress, opts) {
  const disabled = !!(opts && opts.disabled)
  return ui.row(
    {
      ...PICKER_ROW,
      key,
      label,
      disabled,
      opacity: disabled ? 0.5 : undefined,
      onPress: disabled ? undefined : onPress,
    },
    [
      ...(opts && opts.icon
        ? [ui.icon(opts.icon, { size: 14, color: "icon-weak" })]
        : []),
      ui.text(label, {
        size: 13,
        lineHeight: 18,
        color: disabled ? "text-weaker" : "text-base",
        truncate: true,
        grow: 1,
        shrink: true,
        minW: 0,
      }),
      ...(opts && opts.current
        ? [ui.icon("check", { size: 14, color: "icon-base" })]
        : []),
    ],
  )
}

function buildDevicePicker(env, entry, sessionId) {
  if (!entry) {
    return ui.col(
      {
        key: "device-picker",
        w: 310,
        pad: 10,
        gap: 6,
        radius: 8,
        fill: "surface-1",
        shadow: "floating",
        border: "border-weak",
        borderWidth: 0.5,
      },
      [
        ui.text("No simulator panel is open for this session.", {
          size: 13,
          color: "text-muted",
          wrap: true,
        }),
      ],
    )
  }
  const attached = currentAttached(entry)
  const busy = isBusyEntry(entry)
  const children = []
  const allDevices = /** @type {any[]} */ (entry.devices)
  const groups = [
    {
      title: "Booted",
      devices: groupDevices(allDevices, "ios").booted,
    },
    {
      title: "Available (will boot)",
      devices: groupDevices(allDevices, "ios").available,
    },
    {
      title: "Android — running",
      devices: groupDevices(allDevices, "android").booted,
    },
    {
      title: "Android — stopped",
      devices: groupDevices(allDevices, "android").available,
    },
  ]
  let shown = 0
  for (const group of groups) {
    if (group.devices.length === 0) continue
    if (shown > 0) {
      // Groups read as sections; a tiny gap keeps headings legible.
      children.push(ui.spacer({ key: `picker-gap-${shown}`, h: 4 }))
    }
    children.push(
      ui.text(group.title, PICKER_HEADING, {
        key: `picker-heading-${shown}`,
        w: "full",
        px: 8,
        pt: 4,
        pb: 2,
      }),
    )
    for (const device of group.devices) {
      const current = !!(
        attached &&
        attached.id === device.id &&
        attached.kind === device.kind
      )
      children.push(
        ui.row(
          {
            ...PICKER_ROW,
            key: `picker-device-${device.kind}-${device.id}`,
            label: device.name,
            w: "full",
            onPress: () => attach(env, entry, device.kind, device.id),
          },
          [
            ui.col({ grow: 1, shrink: true, minW: 0, gap: 1 }, [
              ui.text(device.name, {
                size: 13,
                lineHeight: 17,
                color: "text-base",
                truncate: true,
                noWrap: true,
              }),
              ui.text(device.runtime, {
                size: 11,
                lineHeight: 14,
                color: "text-weaker",
                truncate: true,
                noWrap: true,
              }),
            ]),
            ...(current
              ? [ui.icon("check", { size: 14, color: "icon-base" })]
              : []),
          ],
        ),
      )
      shown += 1
    }
  }
  if (entry.devices.length === 0) {
    children.push(
      ui.text(
        entry.loadingDevices && !entry.devicesLoaded
          ? "Loading devices…"
          : "No simulators found. Create an AVD in Android Studio or a simulator in Xcode.",
        {
          key: "picker-empty",
          w: "full",
          px: 8,
          py: 8,
          size: 12,
          lineHeight: 18,
          color: "text-muted",
          wrap: true,
        },
      ),
    )
  }
  children.push(ui.divider({ key: "picker-divider", color: "border-weak", my: 4 }))
  children.push(
    pickerRow(env, entry, "picker-add", "Add simulator…", () => {
      env.Popover.Close()
      openAddSimulator(env, entry)
    }),
  )
  if (attached) {
    children.push(
      pickerRow(
        env,
        entry,
        "picker-detach",
        "Detach simulator",
        () => {
          env.Popover.Close()
          detach(env, entry)
        },
        { disabled: busy },
      ),
      pickerRow(
        env,
        entry,
        "picker-shutdown",
        `Shut down ${attached.name}`,
        () => {
          env.Popover.Close()
          shutdown(env, entry)
        },
        { disabled: busy },
      ),
    )
  }
  children.push(
    pickerRow(env, entry, "picker-refresh", "Refresh devices", () => {
      void loadDevices(env, entry)
      env.redraw()
    }),
  )
  return ui.col(
    {
      key: "device-picker",
      w: 310,
      pad: 6,
      gap: 2,
      radius: 8,
      fill: "surface-1",
      shadow: "floating",
      border: "border-weak",
      borderWidth: 0.5,
      maxH: 460,
      scrollY: true,
    },
    children,
  )
}

function renderDevicePicker(env, view, props) {
  const data = props && props.data
  const sessionId = data && typeof data.sessionId === "string" ? data.sessionId : ""
  const entry = env.panels.get(sessionId)
  return view.Memo(
    `sim-device-picker-${sessionId}`,
    memoVersion(
      env,
      view,
      entry
        ? `${entry.devices.length}:${entry.loadingDevices ? 1 : 0}:${
            entry.devicesLoaded ? 1 : 0
          }`
        : "none",
    ),
    () => buildDevicePicker(env, entry, sessionId),
  )
}

module.exports = {
  attach,
  attachedUdidFor,
  cancelBoot,
  clearFrameForSession,
  disposeAll,
  ensurePanel,
  loadDevices,
  loadFrame,
  onClose,
  onStateChanged,
  openAddSimulator,
  openLifecycle,
  openPreview,
  refreshAfterDeviceChange,
  refreshDevicesOnly,
  refreshState,
  renderDevicePicker,
  renderPanel,
  detach,
  press,
  refresh,
  restart,
  rotate,
  shutdown,
  toggleRecording,
}
