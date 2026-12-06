import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { usePlugin } from "@opencode/plugin/gui"
import { AndroidStream } from "./android-view"
import { AddSimulatorDialog } from "./add-simulator-dialog"
import {
  DeviceLifecycleDialog,
  type DeviceLifecycleMode,
} from "./device-lifecycle-dialog"
import { ScreenshotEditor } from "./screenshot-editor"
import { SimulatorPreviewHost, type PreviewMode } from "./preview"
import { sessionRpc } from "./session-rpc"
import { AndroidVideoStream } from "./android-video-view"
import {
  mergeCreationChoices,
  type CreateDeviceInput,
  type DeviceCreationOptions,
} from "./creation"
import { errorText } from "./errors"
import {
  bezelMaxWidth,
  groupDevices,
  isTabletDisplay,
  sameStreamDevice,
  screenChrome,
  showsScreenPlaceholder,
  supportsRotation,
  toggleDevicePicker,
  togglePaneMenu,
  usesAndroidVideo,
} from "./panel-stream"
import { H264CanvasPlayer, webCodecsAvailable } from "./player"
import {
  SimulatorRpc,
  type DeviceKind,
  type SimulatorDevice,
  type SimulatorDisplay,
  type SimulatorFrame,
  type SimulatorState,
} from "./rpc"

const fallbackDisplay: SimulatorDisplay = {
  width: 402,
  height: 874,
  scale: 3,
  orientation: "portrait",
}

function isState(value: unknown): value is SimulatorState {
  return (
    !!value &&
    typeof value === "object" &&
    "busy" in value &&
    ("axe" in value || "android" in value || "settings" in value)
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

type PanelIcon =
  | "refresh"
  | "plus"
  | "circle-x"
  | "outline-photo"
  | "outline-video"
  | "pencil-line"
  | "outline-magnifier-minus"
  | "outline-maximize"
  | "outline-magnifier-plus"
  | "dot-grid"
  | "lock"
  | "outline-rotate-clockwise"
  | "stop"

type DockGlyph = "home" | "back" | "recents" | "rotate" | "screenshot" | "record" | "annotate"

function Glyph(props: { name: DockGlyph }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.5,
    "stroke-linecap": "round" as const,
    "stroke-linejoin": "round" as const,
  }

  switch (props.name) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z" />
        </svg>
      )
    case "back":
      return (
        <svg {...common}>
          <path d="M15.5 10H5" />
          <path d="m9 5.5-4.5 4.5L9 14.5" />
        </svg>
      )
    case "recents":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="12" height="12" rx="1.6" />
        </svg>
      )
    case "rotate":
      return (
        <svg {...common}>
          <path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7" />
          <path d="M15.5 3.8v3.4h-3.4" />
        </svg>
      )
    case "screenshot":
      return (
        <svg {...common}>
          <path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z" />
          <circle cx="10" cy="11.2" r="2.7" />
        </svg>
      )
    case "record":
      return (
        <svg {...common}>
          <rect x="3.5" y="6" width="9" height="8" rx="1.5" />
          <path d="m12.5 8.4 4-2.1v7.4l-4-2.1z" />
        </svg>
      )
    case "annotate":
      return (
        <svg {...common}>
          <path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z" />
          <path d="m12.6 4.8 2.6 2.6" />
        </svg>
      )
  }
}

function DockButton(props: {
  glyph: DockGlyph
  label: string
  onClick?: () => void
  disabled?: boolean
  pressed?: boolean
  class?: string
}) {
  const ctx = usePlugin()
  return (
    <ctx.ui.Tooltip value={props.label}>
      <button
        type="button"
        class={`oc-sim-dockbtn ${props.class ?? ""}`}
        aria-label={props.label}
        aria-pressed={props.pressed}
        disabled={props.disabled}
        onClick={props.onClick}
      >
        <Glyph name={props.glyph} />
      </button>
    </ctx.ui.Tooltip>
  )
}

function TipButton(props: {
  icon: PanelIcon
  label: string
  onClick?: () => void
  disabled?: boolean
  pressed?: boolean
  variant?: "ghost" | "ghost-muted" | "neutral"
  size?: "small" | "normal" | "large"
  class?: string
}) {
  const ctx = usePlugin()
  return (
    <ctx.ui.Tooltip value={props.label}>
      <ctx.ui.IconButton
        icon={props.icon}
        label={props.label}
        onClick={props.onClick}
        disabled={props.disabled}
        pressed={props.pressed}
        variant={props.variant ?? "ghost-muted"}
        size={props.size ?? "normal"}
        class={props.class}
      />
    </ctx.ui.Tooltip>
  )
}

/**
 * The helper writes whole H.264 NAL chunks, exactly like Claude's frame
 * stream. Decode them with WebCodecs and paint the newest frame directly onto
 * a canvas; only fall back to an fMP4 <video> when WebCodecs is unavailable.
 */
function LiveStream(props: {
  url: string
  fallbackUrl?: string
  live: boolean
  onLive: (live: boolean) => void
}) {
  const [mode, setMode] = createSignal<"canvas" | "video">(
    webCodecsAvailable() ? "canvas" : "video",
  )
  let canvas: HTMLCanvasElement | undefined
  let player: H264CanvasPlayer | undefined
  const [ready, setReady] = createSignal(false)

  onMount(() => {
    if (mode() !== "canvas" || !canvas) return
    const instance = new H264CanvasPlayer(canvas, {
      onLive: () => props.onLive(true),
      onError: () => {
        props.onLive(false)
        instance.stop()
        if (player === instance) player = undefined
        setMode("video")
      },
    })
    player = instance
    setReady(true)
  })

  createEffect(() => {
    const url = props.url
    if (!ready() || mode() !== "canvas" || !player) return
    player.start(url)
  })

  onCleanup(() => {
    player?.stop()
    player = undefined
  })

  return (
    <Show
      when={mode() === "canvas"}
      fallback={
        <Show when={props.fallbackUrl}>
          {(url) => (
            <video
              class="oc-sim-stream"
              data-live={props.live ? "true" : "false"}
              src={url()}
              autoplay
              muted
              playsinline
              onLoadedData={(event) => {
                props.onLive(true)
                void event.currentTarget.play().catch(() => undefined)
              }}
              onError={() => props.onLive(false)}
            />
          )}
        </Show>
      }
    >
      <canvas
        ref={(element) => {
          canvas = element
        }}
        class="oc-sim-stream"
        data-live={props.live ? "true" : "false"}
      />
    </Show>
  )
}

export function SimulatorPanel(props: { sessionID?: string }) {
  const ctx = usePlugin()
  const client = () =>
    sessionRpc(ctx.client.rpc(SimulatorRpc), props.sessionID ?? "")

  const [state, setState] = createSignal<SimulatorState>()
  const [frame, setFrame] = createSignal<SimulatorFrame>()
  const [devices, setDevices] = createSignal<readonly SimulatorDevice[]>([])
  const [error, setError] = createSignal<string>()
  const [pending, setPending] = createSignal(false)
  const [pickerOpen, setPickerOpen] = createSignal(false)
  const [ripple, setRipple] = createSignal<{ x: number; y: number; id: number }>()
  const [stage, setStage] = createSignal({ width: 0, height: 0 })
  const [zoom, setZoom] = createSignal(1)
  const [menu, setMenu] = createSignal<"edit" | "device" | "view">()
  const [submenu, setSubmenu] = createSignal<"appearance" | "keyboard" | "status">()
  const [deviceOptions, setDeviceOptions] = createSignal<{
    appearance: "light" | "dark" | "unknown"
    statusBar: "live" | "9:41" | "9:41-full" | "custom"
    slowAnimations: boolean
  }>()
  const [streamLive, setStreamLive] = createSignal(false)
  const [androidPainted, setAndroidPainted] = createSignal(false)
  const [addOpen, setAddOpen] = createSignal(false)
  const [addPlatform, setAddPlatform] = createSignal<"ios" | "android">("ios")
  const [addChoices, setAddChoices] = createSignal<DeviceCreationOptions>()
  const [addLoading, setAddLoading] = createSignal(false)
  const [addSubmitting, setAddSubmitting] = createSignal(false)
  const [addError, setAddError] = createSignal<string>()
  const [lifecycle, setLifecycle] = createSignal<{
    mode: DeviceLifecycleMode
    deviceName: string
    udid?: string
    id: string
  }>()
  const [lifecycleSubmitting, setLifecycleSubmitting] = createSignal(false)
  const [lifecycleError, setLifecycleError] = createSignal<string>()
  const [editorOpen, setEditorOpen] = createSignal(false)
  const [editorPng, setEditorPng] = createSignal<string>()
  const [editorSaving, setEditorSaving] = createSignal(false)
  const [editorError, setEditorError] = createSignal<string>()

  let stageElement: HTMLDivElement | undefined
  let disposed = false
  let fetching = false
  let addRequest = 0
  let pollTimer: ReturnType<typeof setInterval> | undefined
  let frameTimer: ReturnType<typeof setTimeout> | undefined
  let rippleTimer: ReturnType<typeof setTimeout> | undefined
  let offChanged: (() => void) | undefined
  let offActivity: (() => void) | undefined
  let observer: ResizeObserver | undefined
  let drag:
    | {
        startX: number
        startY: number
        x: number
        y: number
        moved: boolean
        live: boolean
        sentX: number
        sentY: number
      }
    | undefined
  let suppressClickUntil = 0

  const attached = () => state()?.attached
  const streamUrl = () => state()?.streamUrl
  const display = () => state()?.display ?? fallbackDisplay
  const tablet = () => {
    const next = display()
    const scale = attached()?.kind === "android" ? next.scale : 1
    return isTabletDisplay({
      width: next.width / scale,
      height: next.height / scale,
    })
  }
  const busy = () => !!(state()?.busy || pending())
  const isAndroid = () =>
    attached()?.kind === "android" ||
    state()?.kind === "android" ||
    !!state()?.android?.phase
  const androidVideo = () => state()?.android?.video ?? "png"
  const androidMissing = () => {
    const android = state()?.android
    return !!android && (!android.adb || !android.emulator)
  }
  const axeMissing = () => !isAndroid() && state()?.axe?.installed === false
  const shownError = () => error() ?? state()?.error
  const ratio = () => display().width / display().height
  const canRotate = () =>
    supportsRotation(attached()?.kind, attached()?.name)
  const recording = () => state()?.recording === true
  const macClipboard = () => state()?.settings.macClipboard ?? true
  const appearanceLabel = () => {
    const value = deviceOptions()?.appearance
    return value === "light" ? "Light" : value === "dark" ? "Dark" : "…"
  }
  const statusLabel = () => {
    const value = deviceOptions()?.statusBar
    return value === "live" ? "Live" : value === "9:41-full" ? "9:41" : value === "9:41" ? "9:41" : "Custom"
  }

  let streamDevice: string | undefined
  let androidVideoFamily = false
  createEffect(() => {
    const video = usesAndroidVideo(androidVideo())
    if (video !== androidVideoFamily) {
      androidVideoFamily = video
      setAndroidPainted(false)
      setStreamLive(false)
    }
  })
  createEffect(() => {
    const next = attached()?.id
    if (!sameStreamDevice(streamDevice, next)) {
      // A device switch keeps neither the old canvas nor the old screenshot:
      // both would be stretched into the new screen while its stream starts.
      streamDevice = next
      setFrame(undefined)
      setStreamLive(false)
      setAndroidPainted(false)
    }
    if (!streamUrl()) {
      setStreamLive(false)
      setAndroidPainted(false)
    }
  })

  function runMenu(run: () => void): void {
    setMenu(undefined)
    setSubmenu(undefined)
    run()
  }

  async function loadDeviceOptions(): Promise<void> {
    if (!attached() || attached()!.kind !== "ios") return
    try {
      setDeviceOptions(await client().deviceOptions({}))
    } catch {
      // The menu still works; labels fall back to placeholders.
    }
  }

  function openSubmenu(next: "appearance" | "keyboard" | "status"): void {
    setSubmenu((current) => (current === next ? undefined : next))
  }

  function deviceAction(run: () => Promise<unknown>): void {
    setSubmenu(undefined)
    void perform(
      async () => {
        await run()
        await loadDeviceOptions()
        return client().state({})
      },
      {
        frameDelay: 200,
        after: () => setMenu(undefined),
      },
    )
  }

  function applyAppearance(appearance: "light" | "dark"): void {
    deviceAction(() => client().setAppearance({ appearance }))
  }

  function applyStatusBar(mode: "live" | "9:41" | "9:41-full"): void {
    deviceAction(() => client().setStatusBar({ mode }))
  }

  function toggleSlowAnimations(): void {
    deviceAction(() =>
      client().setSlowAnimations({ enabled: !deviceOptions()?.slowAnimations }),
    )
  }

  function setKeyboard(enabled: boolean): void {
    deviceAction(() => client().setHardwareKeyboard({ enabled }))
  }

  async function addMediaFiles(): Promise<void> {
    const desktop = ctx.desktop
    if (!desktop) {
      setError("Picking files needs the desktop app.")
      return
    }
    try {
      const paths = await desktop.pick({
        multiple: true,
        title: "Add photos, videos, or files",
      })
      if (paths.length === 0) return
      deviceAction(async () => {
        await client().addMedia({ paths: [...paths] })
        ctx.toast.show({
          title: "Added to simulator",
          description: `${paths.length} file${paths.length === 1 ? "" : "s"}`,
        })
      })
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  function editAction(modifiers: number[], keycode: number): void {
    void perform(
      async () => {
        await client().keyCombo({ modifiers, keycode })
        return client().state({})
      },
      { frameDelay: 200, after: () => setMenu(undefined) },
    )
  }

  function pasteAction(): void {
    void perform(
      async () => {
        await client().paste({ fromMac: macClipboard() })
        return client().state({})
      },
      { frameDelay: 200, after: () => setMenu(undefined) },
    )
  }

  function toggleMacClipboard(): void {
    void perform(() => client().setSettings({ macClipboard: !macClipboard() }))
  }

  function clipboardAction(action: "get" | "send"): void {
    void perform(
      async () => {
        const result = await client().clipboard({ action })
        ctx.toast.show({
          title: action === "get" ? "Copied from simulator" : "Sent to simulator",
          description:
            action === "get"
              ? result.text
                ? result.text.slice(0, 80)
                : "The simulator clipboard is empty."
              : "The Mac clipboard is now on the simulator.",
        })
        return client().state({})
      },
      { after: () => setMenu(undefined) },
    )
  }

  function toggleMenu(next: "edit" | "device" | "view"): void {
    const nextState = togglePaneMenu(
      { menu: menu(), pickerOpen: pickerOpen() },
      next,
    )
    setMenu(nextState.menu)
    setSubmenu(undefined)
    setPickerOpen(nextState.pickerOpen)
  }

  const bezelWidth = createMemo(() => {
    const size = stage()
    if (!size.width || !size.height) return (tablet() ? 480 : 320) * zoom()
    const width = Math.min(
      size.width - 20,
      (size.height - 20) * ratio() - 14,
      bezelMaxWidth(tablet()),
    )
    return Math.max(170, width) * zoom()
  })

  const chrome = createMemo(() => screenChrome(bezelWidth(), tablet()))

  function zoomBy(delta: number): void {
    setZoom((value) => clamp(value + delta, 0.5, 2))
  }

  function openPreview(mode: PreviewMode): void {
    if (!attached()) {
      ctx.toast.show({
        title: "No simulator attached",
        description: "Attach a device before opening a preview.",
      })
      return
    }
    ctx.dialogs.open((dialog) => (
      <SimulatorPreviewHost
        dialog={dialog}
        initialMode={mode}
        sessionID={props.sessionID ?? ""}
      />
    ))
  }

  async function refreshState(): Promise<void> {
    try {
      const next = await client().state({})
      if (!disposed) setState(next)
    } catch (cause) {
      if (!disposed && !state()) setError(errorText(cause))
    }
  }

  async function loadDevices(): Promise<void> {
    try {
      const next = await client().devices({})
      if (!disposed) setDevices(next)
    } catch (cause) {
      if (!disposed) setError(errorText(cause))
    }
  }

  async function loadFrame(): Promise<void> {
    if (disposed || fetching) return
    if (streamLive()) return
    if (!attached() || state()?.busy) return
    if (typeof document !== "undefined" && document.hidden) return
    fetching = true
    try {
      const next = await client().screenshot({})
      if (!disposed) {
        setFrame(next)
        setError(undefined)
      }
    } catch (cause) {
      if (!disposed && !streamLive()) setError(errorText(cause))
    } finally {
      fetching = false
    }
  }

  function scheduleFrame(delay = 40): void {
    if (frameTimer) clearTimeout(frameTimer)
    frameTimer = setTimeout(() => {
      frameTimer = undefined
      void loadFrame()
    }, delay)
  }

  async function perform(
    run: () => Promise<unknown>,
    options: { frameDelay?: number; after?: () => void } = {},
  ): Promise<void> {
    if (pending()) return
    setPending(true)
    setError(undefined)
    try {
      const result = await run()
      if (isState(result)) setState(result)
      options.after?.()
      scheduleFrame(options.frameDelay)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  function attach(kind: DeviceKind = "ios", id?: string): void {
    setPickerOpen(false)
    void perform(() => client().attach({ kind, id }), {
      frameDelay: 350,
      after: () => void loadDevices(),
    })
  }

  function detach(): void {
    void perform(() => client().detach({}), {
      after: () => {
        setFrame(undefined)
        void loadDevices()
      },
    })
  }

  function press(
    button: "home" | "lock" | "volume-up" | "volume-down" | "back" | "recents",
  ): void {
    void perform(() => client().button({ button }), { frameDelay: 60 })
  }

  let fallingBackToPng = false
  function fallbackToPng(): void {
    if (fallingBackToPng) return
    fallingBackToPng = true
    void client()
      .setVideo({ kind: "png" })
      .then((next) => {
        if (isState(next)) setState(next)
      })
      .catch((cause) => setError(errorText(cause)))
      .finally(() => {
        fallingBackToPng = false
      })
  }

  function cancelBoot(): void {
    void client()
      .cancelBoot({})
      .then((next) => {
        if (isState(next)) setState(next)
      })
      .catch((cause) => setError(errorText(cause)))
  }

  function rotate(): void {
    void perform(() => client().rotate({ direction: "right" }), {
      frameDelay: 250,
      after: () => void refreshState(),
    })
  }

  function refresh(): void {
    void perform(
      async () => {
        await refreshState()
        await loadDevices()
        await loadFrame()
      },
      { frameDelay: 300 },
    )
  }

  function shutdown(): void {
    if (!attached() || busy()) return
    void perform(() => client().shutdown({}), {
      after: () => {
        setFrame(undefined)
        void loadDevices()
      },
    })
  }

  function restart(): void {
    if (!attached() || busy()) return
    void perform(() => client().restart({}), {
      after: () => {
        setFrame(undefined)
        void loadDevices()
        void refreshState()
      },
    })
  }

  function openLifecycle(mode: DeviceLifecycleMode): void {
    const device = attached()
    if (!device) return
    setPickerOpen(false)
    setAddOpen(false)
    setMenu(undefined)
    setSubmenu(undefined)
    setLifecycleError(undefined)
    setLifecycleSubmitting(false)
    setLifecycle({
      mode,
      deviceName: device.name,
      ...(device.udid ? { udid: device.udid } : {}),
      id: device.id,
    })
  }

  function closeLifecycle(): void {
    if (lifecycleSubmitting()) return
    setLifecycle(undefined)
    setLifecycleError(undefined)
  }

  function submitLifecycle(name?: string): void {
    const dialog = lifecycle()
    if (!dialog || lifecycleSubmitting()) return
    const udid = dialog.udid ?? attached()?.udid
    setLifecycleSubmitting(true)
    setLifecycleError(undefined)
    const request = (() => {
      switch (dialog.mode) {
        case "rename":
          return client().rename({
            ...(udid ? { udid } : {}),
            name: name ?? dialog.deviceName,
          })
        case "rename_avd":
          return client().renameAvd({
            id: dialog.id,
            name: name ?? dialog.deviceName,
          })
        case "erase":
          return client().erase({ ...(udid ? { udid } : {}) })
        case "delete":
          return client().deleteDevice({ ...(udid ? { udid } : {}) })
        case "wipe_avd":
          return client().wipeAvd({ id: dialog.id })
        case "delete_avd":
          return client().deleteAvd({ name: dialog.id })
      }
    })()
    void request
      .then(async (next) => {
        if (isState(next)) setState(next)
        setLifecycle(undefined)
        setLifecycleSubmitting(false)
        setFrame(undefined)
        ctx.toast.show({
          title: {
            rename: "Simulator renamed",
            rename_avd: "Android emulator renamed",
            erase: "Simulator erased",
            delete: "Simulator deleted",
            wipe_avd: "Android emulator wiped",
            delete_avd: "Android emulator deleted",
          }[dialog.mode],
          description: dialog.deviceName,
        })
        await loadDevices()
        await refreshState()
      })
      .catch((cause) => {
        setLifecycleError(errorText(cause))
        setLifecycleSubmitting(false)
      })
  }

  function captureScreenshot(): void {
    if (!attached() || busy()) return
    void perform(async () => {
      const result = await client().saveScreenshot({ open: false })
      ctx.toast.show({
        title: "Screenshot saved",
        description: result.path,
      })
    })
  }

  function openScreenshotEditor(): void {
    if (!attached() || busy()) return
    void perform(async () => {
      const shot = await client().screenshot({})
      setFrame(shot)
      setEditorPng(shot.png)
      setEditorError(undefined)
      setEditorSaving(false)
      setEditorOpen(true)
    })
  }

  function closeScreenshotEditor(): void {
    if (editorSaving()) return
    setEditorOpen(false)
    setEditorPng(undefined)
    setEditorError(undefined)
  }

  function saveEditedScreenshot(png: string): void {
    if (editorSaving()) return
    setEditorSaving(true)
    setEditorError(undefined)
    void client()
      .saveScreenshot({ open: false, png })
      .then((result) => {
        setEditorOpen(false)
        setEditorSaving(false)
        setEditorPng(undefined)
        ctx.toast.show({
          title: "Screenshot saved",
          description: result.path,
        })
      })
      .catch((cause) => {
        setEditorError(errorText(cause))
        setEditorSaving(false)
      })
  }

  function toggleRecording(): void {
    if (!attached() || busy()) return
    if (recording()) {
      void perform(async () => {
        const result = await client().stopRecording({})
        ctx.toast.show({ title: "Recording saved", description: result.path })
        await refreshState()
      })
      return
    }
    void perform(() => client().startRecording({}))
  }

  function openSimulatorApp(): void {
    setPickerOpen(false)
    void perform(async () => {
      await client().addSimulator({})
      ctx.toast.show({
        title: "Simulator app opened",
        description: "Use File > New Simulator to add a device.",
      })
    })
  }

  async function loadAddChoices(platform = addPlatform()): Promise<void> {
    const request = ++addRequest
    setAddLoading(true)
    setAddError(undefined)
    try {
      const choices = await client().deviceCreationOptions({ platform })
      if (disposed || request !== addRequest) return
      setAddChoices((previous) =>
        mergeCreationChoices(previous, platform, choices),
      )
    } catch (cause) {
      if (!disposed && request === addRequest) setAddError(errorText(cause))
    } finally {
      if (!disposed && request === addRequest) setAddLoading(false)
    }
  }

  function openAddSimulator(): void {
    setPickerOpen(false)
    setMenu(undefined)
    setLifecycle(undefined)
    const platform = isAndroid() ? "android" : "ios"
    setAddPlatform(platform)
    setAddChoices(undefined)
    setAddError(undefined)
    setAddOpen(true)
    void loadAddChoices(platform)
  }

  function createDevice(input: CreateDeviceInput): void {
    setAddSubmitting(true)
    setError(undefined)
    setAddError(undefined)
    void client()
      .createDevice(input)
      .then(async () => {
        setAddOpen(false)
        setAddSubmitting(false)
        ctx.toast.show({
          title:
            input.platform === "ios" ? "Simulator created" : "Emulator created",
          description: `Booting and attaching ${input.name}…`,
        })
        await loadDevices()
        await refreshState()
      })
      .catch((cause) => {
        setAddError(errorText(cause))
        void loadDevices()
      })
      .finally(() => setAddSubmitting(false))
  }

  function localPoint(event: PointerEvent | MouseEvent): { x: number; y: number } {
    const element = event.currentTarget as HTMLElement
    const rect = element.getBoundingClientRect()
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    }
  }

  function rippleAt(point: { x: number; y: number }): void {
    setRipple({ x: point.x * 100, y: point.y * 100, id: Date.now() })
    if (rippleTimer) clearTimeout(rippleTimer)
    rippleTimer = setTimeout(() => setRipple(undefined), 520)
  }

  function sendTap(point: { x: number; y: number }): void {
    rippleAt(point)
    void perform(() => client().tap({ x: point.x, y: point.y, unit: "percent" }), {
      frameDelay: 40,
    })
  }

  function sendLiveTouch(
    phase: "down" | "move" | "up",
    point: { x: number; y: number },
  ): void {
    const request =
      phase === "down"
        ? client().touchDown({ x: point.x, y: point.y, unit: "percent" })
        : phase === "move"
          ? client().touchMove({ x: point.x, y: point.y, unit: "percent" })
          : client().touchUp({ x: point.x, y: point.y, unit: "percent" })
    void request.catch((cause) => setError(errorText(cause)))
  }

  function swipeFrom(start: { startX: number; startY: number }, x: number, y: number): void {
    void perform(
      () =>
        client().swipe({
          startX: start.startX,
          startY: start.startY,
          endX: x,
          endY: y,
          unit: "percent",
          duration: 0.25,
        }),
      { frameDelay: 60 },
    )
  }

  function pointerDown(event: PointerEvent): void {
    if (busy() || !attached()) return
    if (event.button > 0) return
    const element = event.currentTarget as HTMLElement
    try {
      element.setPointerCapture(event.pointerId)
    } catch {
      // A lost capture only affects drag tracking; taps still work.
    }
    const point = localPoint(event)
    const live = state()?.liveTouch === true
    drag = {
      startX: point.x,
      startY: point.y,
      x: point.x,
      y: point.y,
      moved: false,
      live,
      sentX: point.x,
      sentY: point.y,
    }
    rippleAt(point)
    if (live) sendLiveTouch("down", point)
  }

  function pointerMove(event: PointerEvent): void {
    const current = drag
    if (!current) return
    const point = localPoint(event)
    current.x = point.x
    current.y = point.y
    if (Math.hypot(point.x - current.startX, point.y - current.startY) >= 0.006) {
      current.moved = true
    }
    if (!current.live) return
    if (point.x === current.sentX && point.y === current.sentY) return
    current.sentX = point.x
    current.sentY = point.y
    sendLiveTouch("move", point)
  }

  function pointerUp(event: PointerEvent): void {
    const start = drag
    drag = undefined
    if (!start) return
    const point = localPoint(event)
    const moved =
      Math.hypot(point.x - start.startX, point.y - start.startY) >= 0.014
    suppressClickUntil = Date.now() + 400

    if (start.live) {
      sendLiveTouch("up", point)
      scheduleFrame(30)
      return
    }

    if (moved) {
      swipeFrom(start, point.x, point.y)
      return
    }
    sendTap(point)
  }

  function clickScreen(event: MouseEvent): void {
    if (Date.now() < suppressClickUntil) return
    if (busy() || !attached()) return
    sendTap(localPoint(event))
  }

  function pointerCancel(): void {
    const start = drag
    drag = undefined
    if (!start?.live) return
    void client()
      .touchUp({})
      .catch((cause) => setError(errorText(cause)))
    scheduleFrame(30)
  }

  createEffect(() => {
    if (menu() === "device" && attached()?.kind === "ios") {
      void loadDeviceOptions()
    } else {
      setSubmenu(undefined)
    }
  })

  onMount(() => {
    void (async () => {
      await refreshState()
      await loadDevices()
      await loadFrame()
    })()

    pollTimer = setInterval(() => void loadFrame(), 120)

    offChanged = client().events.on("changed", (event) => {
      if (
        !disposed &&
        event.data.sessionID === (props.sessionID ?? "")
      ) {
        setState(event.data.state)
      }
    })
    offActivity = client().events.on("activity", (event) => {
      if (
        !disposed &&
        event.data.sessionID === (props.sessionID ?? "") &&
        event.data.active
      ) {
        void refreshState()
      }
    })

    observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setStage({ width: rect.width, height: rect.height })
    })
    if (stageElement) observer.observe(stageElement)
  })

  onCleanup(() => {
    disposed = true
    if (pollTimer) clearInterval(pollTimer)
    if (frameTimer) clearTimeout(frameTimer)
    if (rippleTimer) clearTimeout(rippleTimer)
    offChanged?.()
    offActivity?.()
    observer?.disconnect()
  })

  const iosGroups = () => groupDevices(devices(), "ios")
  const androidGroups = () => groupDevices(devices(), "android")

  const pickerButton = (device: SimulatorDevice) => {
    const current = device.id === attached()?.id
    return (
      <button
        type="button"
        class="oc-sim-picker-item"
        data-current={current ? "true" : "false"}
        onClick={() => attach(device.kind, device.id)}
      >
        <span class="oc-sim-picker-name">{device.name}</span>
        <span class="oc-sim-picker-runtime">{device.runtime}</span>
        <span class="oc-sim-picker-check">{current ? "✓" : ""}</span>
      </button>
    )
  }

  return (
    <div class="oc-sim">
      <div class="oc-sim-menurow">
        <button
          type="button"
          class="oc-sim-menu"
          data-open={menu() === "edit" ? "true" : "false"}
          onClick={() => toggleMenu("edit")}
        >
          Edit <span class="oc-sim-menu-chevron">⌄</span>
        </button>
        <button
          type="button"
          class="oc-sim-menu"
          data-open={menu() === "device" ? "true" : "false"}
          onClick={() => toggleMenu("device")}
        >
          Device <span class="oc-sim-menu-chevron">⌄</span>
        </button>
        <button
          type="button"
          class="oc-sim-menu"
          data-open={menu() === "view" ? "true" : "false"}
          onClick={() => toggleMenu("view")}
        >
          View <span class="oc-sim-menu-chevron">⌄</span>
        </button>

        <div class="oc-sim-zoom">
          <TipButton
            icon="outline-magnifier-minus"
            label="Zoom out"
            disabled={zoom() <= 0.5}
            onClick={() => zoomBy(-0.15)}
          />
          <ctx.ui.Tooltip value="Zoom to fit">
            <button
              type="button"
              class="oc-sim-zoom-fit"
              aria-label="Zoom to fit"
              onClick={() => setZoom(1)}
            >
              {Math.round(zoom() * 100)}%
            </button>
          </ctx.ui.Tooltip>
          <TipButton
            icon="outline-magnifier-plus"
            label="Zoom in"
            disabled={zoom() >= 2}
            onClick={() => zoomBy(0.15)}
          />
        </div>
      </div>

      <div class="oc-sim-device-row">
        <button
          type="button"
          class="oc-sim-device"
          aria-expanded={pickerOpen()}
          onClick={() => {
            const opening = !pickerOpen()
            const next = toggleDevicePicker({
              menu: menu(),
              pickerOpen: pickerOpen(),
            })
            setMenu(next.menu)
            setPickerOpen(next.pickerOpen)
            if (opening) void loadDevices()
          }}
        >
          <span class="oc-sim-device-text">
            <span class="oc-sim-device-name">
              {attached()?.name ?? "Choose simulator"}
            </span>
            <Show when={attached()}>
              <span class="oc-sim-device-meta">
                {attached()!.kind === "android"
                  ? attached()!.runtime && attached()!.runtime !== "Android"
                    ? `Android · ${attached()!.runtime}`
                    : "Android"
                  : attached()!.runtime}
              </span>
            </Show>
          </span>
          <span class="oc-sim-chevron">⌄</span>
        </button>
        <Show when={pickerOpen()}>
          <div class="oc-sim-picker">
            <Show when={iosGroups().booted.length > 0}>
              <div class="oc-sim-picker-heading">Booted</div>
              <For each={iosGroups().booted}>{pickerButton}</For>
            </Show>
            <Show when={iosGroups().available.length > 0}>
              <div class="oc-sim-picker-heading">Available (will boot)</div>
              <For each={iosGroups().available}>{pickerButton}</For>
            </Show>
            <Show when={androidGroups().booted.length > 0}>
              <div class="oc-sim-picker-heading">Android — running</div>
              <For each={androidGroups().booted}>{pickerButton}</For>
            </Show>
            <Show when={androidGroups().available.length > 0}>
              <div class="oc-sim-picker-heading">Android — stopped</div>
              <For each={androidGroups().available}>{pickerButton}</For>
            </Show>
            <Show when={devices().length === 0}>
              <div class="oc-sim-picker-empty">
                No simulators found. Create an AVD in Android Studio or a simulator
                in Xcode.
              </div>
            </Show>
            <div class="oc-sim-picker-footer">
              <button type="button" class="oc-sim-picker-item" onClick={openAddSimulator}>
                <span class="oc-sim-picker-name">Add simulator…</span>
              </button>
              <Show when={attached()}>
                <button
                  type="button"
                  class="oc-sim-picker-item"
                  onClick={() => {
                    setPickerOpen(false)
                    detach()
                  }}
                >
                  <span class="oc-sim-picker-name">Detach simulator</span>
                </button>
                <button
                  type="button"
                  class="oc-sim-picker-item"
                  onClick={() => {
                    setPickerOpen(false)
                    shutdown()
                  }}
                >
                  <span class="oc-sim-picker-name">Shut down {attached()!.name}</span>
                </button>
              </Show>
              <button
                type="button"
                class="oc-sim-picker-item"
                onClick={() => void loadDevices()}
              >
                <span class="oc-sim-picker-name">Refresh devices</span>
              </button>
            </div>
          </div>
        </Show>

      </div>
      <div class="oc-sim-divider" />

      <Show when={menu()}>
        <div class="oc-sim-menu-backdrop" onClick={() => setMenu(undefined)} />
        <div
          class="oc-sim-menu-pop"
          style={{
            left: menu() === "device" ? "36px" : menu() === "view" ? "84px" : "0px",
          }}
        >
          <Show when={menu() === "edit"}>
            <Show when={attached() && !isAndroid()}>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([227], 29)}
              >
                <span>Undo</span>
                <span class="oc-sim-menu-shortcut">⌘Z</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([227, 225], 29)}
              >
                <span>Redo</span>
                <span class="oc-sim-menu-shortcut">⇧⌘Z</span>
              </button>
              <div class="oc-sim-menu-divider" />
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([227], 27)}
              >
                <span>Cut</span>
                <span class="oc-sim-menu-shortcut">⌘X</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([227], 6)}
              >
                <span>Copy</span>
                <span class="oc-sim-menu-shortcut">⌘C</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={pasteAction}
              >
                <span>Paste</span>
                <span class="oc-sim-menu-shortcut">⌘V</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([], 42)}
              >
                <span>Delete</span>
                <span class="oc-sim-menu-shortcut">⌫</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => editAction([227], 4)}
              >
                <span>Select all</span>
                <span class="oc-sim-menu-shortcut">⌘A</span>
              </button>
              <div class="oc-sim-menu-divider" />
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={toggleMacClipboard}
              >
                <span>Use Mac clipboard when pasting</span>
                <Show when={macClipboard()}>
                  <span class="oc-sim-menu-check">✓</span>
                </Show>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => clipboardAction("get")}
              >
                <span>Get clipboard</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => clipboardAction("send")}
              >
                <span>Send clipboard</span>
              </button>
              <div class="oc-sim-menu-divider" />
            </Show>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={!attached() || busy()}
              onClick={() => runMenu(() => captureScreenshot())}
            >
              <span>Save screenshot</span>
            </button>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={!attached() || busy()}
              onClick={() => runMenu(() => openScreenshotEditor())}
            >
              <span>Annotate screenshot</span>
            </button>
            <Show when={!isAndroid()}>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={!attached() || busy()}
                onClick={() => runMenu(toggleRecording)}
              >
                <span>{recording() ? "Stop recording" : "Record video"}</span>
              </button>
            </Show>
          </Show>

          <Show when={menu() === "device"}>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={busy()}
              onClick={() =>
                runMenu(() => {
                  if (attached()) {
                    detach()
                  } else {
                    void loadDevices()
                    setPickerOpen(true)
                  }
                })
              }
            >
              <span>{attached() ? "Detach simulator" : "Attach simulator"}</span>
            </button>
            <Show when={attached() && !isAndroid()}>
              <div class="oc-sim-menu-row">
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => openSubmenu("appearance")}
                >
                  <span>Appearance</span>
                  <span class="oc-sim-menu-value">{appearanceLabel()}</span>
                  <span class="oc-sim-menu-arrow">›</span>
                </button>
                <Show when={submenu() === "appearance"}>
                  <div class="oc-sim-submenu">
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => applyAppearance("light")}
                    >
                      <span>Light</span>
                      <Show when={deviceOptions()?.appearance === "light"}>
                        <span class="oc-sim-menu-check">✓</span>
                      </Show>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => applyAppearance("dark")}
                    >
                      <span>Dark</span>
                      <Show when={deviceOptions()?.appearance === "dark"}>
                        <span class="oc-sim-menu-check">✓</span>
                      </Show>
                    </button>
                  </div>
                </Show>
              </div>
              <div class="oc-sim-menu-row">
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => openSubmenu("keyboard")}
                >
                  <span>Keyboard</span>
                  <span class="oc-sim-menu-arrow">›</span>
                </button>
                <Show when={submenu() === "keyboard"}>
                  <div class="oc-sim-submenu">
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => setKeyboard(false)}
                    >
                      <span>Show on-screen keyboard</span>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => setKeyboard(true)}
                    >
                      <span>Use hardware keyboard</span>
                    </button>
                  </div>
                </Show>
              </div>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={busy()}
                onClick={() => void addMediaFiles()}
              >
                <span>Add photos, videos, or files…</span>
              </button>
              <div class="oc-sim-menu-divider" />
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={busy()}
                onClick={toggleSlowAnimations}
              >
                <span>Slow animations</span>
                <Show when={deviceOptions()?.slowAnimations}>
                  <span class="oc-sim-menu-check">✓</span>
                </Show>
              </button>
              <div class="oc-sim-menu-row">
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => openSubmenu("status")}
                >
                  <span>Status bar</span>
                  <span class="oc-sim-menu-value">{statusLabel()}</span>
                  <span class="oc-sim-menu-arrow">›</span>
                </button>
                <Show when={submenu() === "status"}>
                  <div class="oc-sim-submenu">
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => applyStatusBar("live")}
                    >
                      <span>Live</span>
                      <Show when={deviceOptions()?.statusBar === "live"}>
                        <span class="oc-sim-menu-check">✓</span>
                      </Show>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => applyStatusBar("9:41")}
                    >
                      <span>9:41</span>
                      <Show when={deviceOptions()?.statusBar === "9:41"}>
                        <span class="oc-sim-menu-check">✓</span>
                      </Show>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      onClick={() => applyStatusBar("9:41-full")}
                    >
                      <span>9:41, full signal and battery</span>
                      <Show when={deviceOptions()?.statusBar === "9:41-full"}>
                        <span class="oc-sim-menu-check">✓</span>
                      </Show>
                    </button>
                  </div>
                </Show>
              </div>
              <div class="oc-sim-menu-divider" />
            </Show>
            <Show when={attached()}>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={busy()}
                onClick={() => runMenu(() => press("home"))}
              >
                <span>Home</span>
              </button>
              <Show
                when={isAndroid()}
                fallback={
                  <>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      disabled={busy()}
                      onClick={() => runMenu(() => press("lock"))}
                    >
                      <span>Lock</span>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      disabled={!canRotate() || busy()}
                      onClick={() => runMenu(rotate)}
                    >
                      <span>Rotate device</span>
                    </button>
                  </>
                }
              >
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => runMenu(() => press("back"))}
                >
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => runMenu(() => press("recents"))}
                >
                  <span>Recents</span>
                </button>
              </Show>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={busy()}
                onClick={() => runMenu(restart)}
              >
                <span>Restart</span>
              </button>
              <button
                type="button"
                class="oc-sim-menu-item"
                disabled={busy()}
                onClick={() => runMenu(shutdown)}
              >
                <span>Shut down</span>
              </button>
              <div class="oc-sim-menu-divider" />
              <Show
                when={isAndroid()}
                fallback={
                  <>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      disabled={busy()}
                      onClick={() => runMenu(() => openLifecycle("rename"))}
                    >
                      <span>Rename…</span>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      disabled={busy()}
                      onClick={() => runMenu(() => openLifecycle("erase"))}
                    >
                      <span>Erase…</span>
                    </button>
                    <button
                      type="button"
                      class="oc-sim-menu-item"
                      disabled={busy()}
                      onClick={() => runMenu(() => openLifecycle("delete"))}
                    >
                      <span>Delete…</span>
                    </button>
                  </>
                }
              >
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => runMenu(() => openLifecycle("rename_avd"))}
                >
                  <span>Rename AVD…</span>
                </button>
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => runMenu(() => openLifecycle("wipe_avd"))}
                >
                  <span>Wipe data…</span>
                </button>
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  disabled={busy()}
                  onClick={() => runMenu(() => openLifecycle("delete_avd"))}
                >
                  <span>Delete AVD…</span>
                </button>
              </Show>
              <div class="oc-sim-menu-divider" />
            </Show>
            <Show
              when={isAndroid()}
              fallback={
                <button
                  type="button"
                  class="oc-sim-menu-item"
                  onClick={() => runMenu(openAddSimulator)}
                >
                  <span>Add simulator…</span>
                </button>
              }
            >
              <button
                type="button"
                class="oc-sim-menu-item"
                onClick={() =>
                  runMenu(() => {
                    void loadDevices()
                    setPickerOpen(true)
                  })
                }
              >
                <span>Launch emulator…</span>
              </button>
            </Show>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={busy()}
              onClick={() => runMenu(refresh)}
            >
              <span>Refresh devices</span>
            </button>
          </Show>

          <Show when={menu() === "view"}>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={zoom() >= 2}
              onClick={() => runMenu(() => zoomBy(0.15))}
            >
              Zoom in
            </button>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={zoom() <= 0.5}
              onClick={() => runMenu(() => zoomBy(-0.15))}
            >
              Zoom out
            </button>
            <button
              type="button"
              class="oc-sim-menu-item"
              onClick={() => runMenu(() => setZoom(1))}
            >
              Zoom to fit
            </button>
            <div class="oc-sim-menu-divider" />
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={!attached()}
              onClick={() => runMenu(() => openPreview("mini"))}
            >
              Mini view
            </button>
            <button
              type="button"
              class="oc-sim-menu-item"
              disabled={!attached()}
              onClick={() => runMenu(() => openPreview("popout"))}
            >
              Pop out
            </button>
            <div class="oc-sim-menu-divider" />
            <button
              type="button"
              class="oc-sim-menu-item"
              onClick={() => runMenu(() => ctx.layout.settings("ios-simulator"))}
            >
              Simulator settings…
            </button>
          </Show>
        </div>
      </Show>

      <Show when={axeMissing()}>
        <div class="oc-sim-notice">
          <strong>AXe is needed for taps, typing, and live control.</strong>
          <span>The screen still updates through simctl.</span>
          <code>brew install cameroncooke/axe/axe</code>
          <button type="button" onClick={() => attach("ios")}>
            Check again
          </button>
        </div>
      </Show>

      <Show when={androidMissing()}>
        <div class="oc-sim-notice">
          <strong>Android SDK or adb is missing.</strong>
          <span>
            {state()?.android?.error ??
              "Install Android Studio and the Android SDK to use emulators."}
          </span>
          <a
            href="https://developer.android.com/studio"
            target="_blank"
            rel="noreferrer"
          >
            Open Android Studio setup
          </a>
        </div>
      </Show>

      <div
        class="oc-sim-stage"
        style={{
          overflow: zoom() > 1 ? "auto" : "hidden",
          "align-items": zoom() > 1 ? "flex-start" : "center",
          "justify-content": zoom() > 1 ? "flex-start" : "center",
        }}
        ref={(element) => {
          stageElement = element
        }}
      >
        <Show
          when={attached()}
          fallback={
            <Show
              when={busy()}
              fallback={
                <div class="oc-sim-empty">
                  <strong>Attach a simulator so OpenCode can see your app</strong>
                  <span>
                    OpenCode will control this simulator and take screenshots of its
                    entire screen.
                  </span>
                  <span>Shut-down devices boot automatically.</span>
                  <Show when={state()?.axe?.installed}>
                    <span class="oc-sim-check">✓ Xcode and Simulator installed</span>
                  </Show>
                  <Show when={state()?.android?.adb && state()?.android?.emulator}>
                    <span class="oc-sim-check">✓ Android SDK and adb installed</span>
                  </Show>
                  <button
                    type="button"
                    class="oc-sim-primary"
                    disabled={busy()}
                    onClick={() => {
                      void loadDevices()
                      setPickerOpen(true)
                    }}
                  >
                    Attach simulator
                  </button>
                </div>
              }
            >
              <div class="oc-sim-empty">
                <span class="oc-sim-spinner oc-sim-spinner-lg" />
                <strong>
                  {state()?.android?.phase
                    ? "Booting the Android emulator…"
                    : state()?.action === "attach" ||
                        state()?.action === "boot"
                      ? "Booting the simulator…"
                      : "Working…"}
                </strong>
                <span>This can take a few seconds on the first boot.</span>
                <Show when={state()?.android?.phase}>
                  <button
                    type="button"
                    class="oc-sim-primary"
                    onClick={cancelBoot}
                  >
                    Cancel
                  </button>
                </Show>
              </div>
            </Show>
          }
        >
          <div
            class="oc-sim-bezel"
            data-kind={tablet() ? "tablet" : "phone"}
            style={`width: ${bezelWidth()}px; padding: ${chrome().padding}px; border-radius: ${chrome().bezelRadius}px`}
          >
            <Show when={attached() && !isAndroid()}>
              <div
                class="oc-sim-hardware"
                data-orientation={display().orientation}
                data-kind={tablet() ? "tablet" : "phone"}
              >
                <button
                  type="button"
                  class="oc-sim-hardware-button oc-sim-volume-down"
                  title="Volume down"
                  aria-label="Volume down"
                  disabled={busy()}
                  onClick={() => press("volume-down")}
                />
                <button
                  type="button"
                  class="oc-sim-hardware-button oc-sim-volume-up"
                  title="Volume up"
                  aria-label="Volume up"
                  disabled={busy()}
                  onClick={() => press("volume-up")}
                />
                <button
                  type="button"
                  class="oc-sim-hardware-button oc-sim-power"
                  title="Power"
                  aria-label="Power"
                  disabled={busy()}
                  onClick={() => press("lock")}
                />
              </div>
            </Show>
            <div
              class="oc-sim-screen"
              style={`aspect-ratio: ${display().width} / ${display().height}; border-radius: ${chrome().screenRadius}px`}
              data-busy={busy() ? "true" : "false"}
              onPointerDown={pointerDown}
              onPointerMove={pointerMove}
              onPointerUp={pointerUp}
              onPointerCancel={pointerCancel}
              onClick={clickScreen}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Show
                when={showsScreenPlaceholder({
                  hasFrame: !!frame(),
                  live: streamLive(),
                  painted: androidPainted(),
                })}
              >
                <div class="oc-sim-screen-empty">
                  <Show when={pending() || state()?.busy} fallback="Waiting for the screen…">
                    Working…
                  </Show>
                </div>
              </Show>

              <Show when={frame()}>
                <img
                  class="oc-sim-shot"
                  src={`data:image/png;base64,${frame()!.png}`}
                  alt={`${attached()?.name ?? "iOS Simulator"} screen`}
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                />
              </Show>

              <Show when={attached()?.id} keyed>
                <Show when={isAndroid()} fallback={
                  <Show when={streamUrl()}>
                    {(url) => (
                      <LiveStream
                        url={url()}
                        fallbackUrl={state()?.streamFallbackUrl}
                        live={streamLive()}
                        onLive={(live) => setStreamLive(live)}
                      />
                    )}
                  </Show>
                }>
                  <Show when={streamUrl()}>
                    {(url) => (
                      <Show
                        when={usesAndroidVideo(androidVideo())}
                        fallback={
                          <AndroidStream
                            url={url()}
                            live={streamLive()}
                            onLive={(live) => setStreamLive(live)}
                            onPainted={() => setAndroidPainted(true)}
                          />
                        }
                      >
                        <AndroidVideoStream
                          url={url()}
                          live={streamLive()}
                          onLive={(live) => setStreamLive(live)}
                          onPainted={() => setAndroidPainted(true)}
                          onUnavailable={fallbackToPng}
                          onFailed={fallbackToPng}
                        />
                      </Show>
                    )}
                  </Show>
                </Show>
              </Show>

              <Show when={ripple()}>
                <span
                  class="oc-sim-ripple"
                  style={{
                    left: `${ripple()!.x}%`,
                    top: `${ripple()!.y}%`,
                  }}
                />
              </Show>

              <Show when={busy()}>
                <div class="oc-sim-busy" onClick={(event) => event.stopPropagation()}>
                  <span class="oc-sim-spinner" />
                  <span class="oc-sim-busy-text">
                    {state()?.actor === "agent"
                      ? "Agent is using this device"
                      : state()?.action === "boot"
                        ? "Booting the device…"
                        : state()?.action === "create"
                          ? "Creating the device…"
                          : state()?.action ?? "Working…"}
                  </span>
                  <Show when={state()?.android?.phase}>
                    <button
                      type="button"
                      class="oc-sim-busy-cancel"
                      onClick={(event) => {
                        event.stopPropagation()
                        cancelBoot()
                      }}
                    >
                      Cancel
                    </button>
                  </Show>
                </div>
              </Show>
            </div>
          </div>
        </Show>
      </div>

      <Show when={shownError()}>
        <div class="oc-sim-error">{shownError()}</div>
      </Show>

      <div class="oc-sim-dockrow">
        <div class="oc-sim-dock">
          <Show
            when={isAndroid()}
            fallback={
              <>
                <DockButton
                  glyph="home"
                  label="Home"
                  disabled={!attached() || busy()}
                  onClick={() => press("home")}
                />
                <DockButton
                  glyph="rotate"
                  label={
                    canRotate()
                      ? "Rotate the device"
                      : "Rotation needs an Android emulator, iPhone Duo, or physical device"
                  }
                  disabled={!canRotate() || busy()}
                  onClick={rotate}
                />
                <DockButton
                  glyph="screenshot"
                  label="Screenshot"
                  disabled={!attached() || busy()}
                  onClick={() => captureScreenshot()}
                />
                <DockButton
                  glyph="record"
                  label={recording() ? "Stop recording" : "Record video"}
                  pressed={recording()}
                  class={recording() ? "oc-sim-recording" : undefined}
                  disabled={!attached() || busy()}
                  onClick={toggleRecording}
                />
                <DockButton
                  glyph="annotate"
                  label="Annotate"
                  disabled={!attached() || busy()}
                  onClick={() => openScreenshotEditor()}
                />
              </>
            }
          >
            <DockButton
              glyph="home"
              label="Home"
              disabled={!attached() || busy()}
              onClick={() => press("home")}
            />
            <DockButton
              glyph="back"
              label="Back"
              disabled={!attached() || busy()}
              onClick={() => press("back")}
            />
            <DockButton
              glyph="recents"
              label="Recents"
              disabled={!attached() || busy()}
              onClick={() => press("recents")}
            />
            <DockButton
              glyph="screenshot"
              label="Screenshot"
              disabled={!attached() || busy()}
              onClick={() => captureScreenshot()}
            />
            <DockButton
              glyph="annotate"
              label="Annotate"
              disabled={!attached() || busy()}
              onClick={() => openScreenshotEditor()}
            />
          </Show>
        </div>
      </div>

      <AddSimulatorDialog
        open={addOpen()}
        platform={addPlatform()}
        choices={addChoices()}
        existingNames={devices().map((device) => device.name)}
        loading={addLoading()}
        submitting={addSubmitting()}
        error={addError()}
        onClose={() => {
          setAddOpen(false)
          setAddError(undefined)
        }}
        onPlatformChange={(platform) => {
          setAddPlatform(platform)
          setAddError(undefined)
          void loadAddChoices(platform)
        }}
        onCreate={createDevice}
        onOpenSimulatorApp={() => {
          setAddOpen(false)
          openSimulatorApp()
        }}
      />

      <DeviceLifecycleDialog
        open={lifecycle() !== undefined}
        mode={lifecycle()?.mode ?? "rename"}
        deviceName={lifecycle()?.deviceName ?? ""}
        submitting={lifecycleSubmitting()}
        error={lifecycleError()}
        onClose={closeLifecycle}
        onSubmit={submitLifecycle}
      />

      <ScreenshotEditor
        open={editorOpen()}
        png={editorPng()}
        deviceName={attached()?.name ?? "Simulator"}
        saving={editorSaving()}
        error={editorError()}
        onClose={closeScreenshotEditor}
        onSave={saveEditedScreenshot}
      />
    </div>
  )
}
