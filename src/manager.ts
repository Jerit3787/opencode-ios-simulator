import { spawn, type ChildProcess } from "node:child_process"
import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { basename, join } from "node:path"
import {
  AxeServe,
  axeDisplays,
  axeSnapshotID,
  axeStatus,
  axeTapLabel,
  axeTapRef,
  axeType,
  type AxeStatus,
} from "./axe"
import {
  RustAx,
  RustAxError,
  rustAxBinary,
  rustAxFallbackEligible,
} from "./rust-ax"
import { AndroidManager } from "./android/manager"
import type {
  AndroidAvd,
  AndroidAvdCreateOptions,
  AndroidBackend,
  AndroidDeviceProfile,
} from "./android/types"
import {
  defaultDisplayFor,
  displayAtTurns,
  displayFromPixels,
  nextTurns,
  orientationNameForTurns,
  turnsForDisplay,
} from "./display"
import { BuildManager } from "./builds"
import {
  validateCreateDeviceInput,
  type CreateDeviceInput,
  type DeviceCreationOptions,
} from "./creation"
import {
  duoPath,
  duoPosture,
  duoSetPosture,
  duoSwipe,
  duoTap,
  readActiveDuoDisplay,
  simulatorDisplayFor,
  type DuoDisplay,
} from "./duo"
import { HidHelper, ensureHidBinary, hidConnectionLost } from "./hid"
import { writePreviewsPage } from "./previews"
import { findCrashReport, formatCrashReport, type CrashReportMatch } from "./crashes"
import { androidKey, iosKey, type NamedKey } from "./keys"
import { SimulatorStream, type SurfaceControlMessage } from "./stream"
import { TouchStream } from "./touch"
import {
  DEFAULT_STREAM_SETTINGS,
  normalizeStreamSettings,
  type StreamSettings,
} from "./settings"
import {
  addMedia,
  bootDevice,
  createSimctlDevice,
  deleteSimctlDevice,
  eraseSimctlDevice,
  getClipboard,
  getDevice,
  listIosRuntimes,
  appBundleID,
  installAndLaunch,
  buildApp,
  installApp,
  readAppLogs,
  launchApp,
  listDevices,
  openUrl,
  renameSimctlDevice,
  parseLaunchPid,
  pickDefaultDevice,
  runCommand,
  jpegScreenshotToFile,
  screenshotDisplayFor,
  screenshotToFile,
  setClipboard,
  setSimulatorAppearance,
  setSimulatorSlowAnimations,
  setStatusBarMode,
  shutdownDevice,
  simulatorAppearance,
  statusBarMode,
  type SimctlDevice,
  type StatusBarMode,
} from "./simctl"
import type {
  DeviceKind,
  SimulatorAxe,
  SimulatorDevice,
  SimulatorDisplay,
  SimulatorState,
} from "./rpc"

function postureError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  if (/unsupported|no hinge/i.test(message)) {
    return new Error(
      "This simulator has no hinge. Posture works on iPhone Duo simulators.",
    )
  }
  return error instanceof Error ? error : new Error(message)
}

function isDuoDevice(device: { deviceTypeIdentifier?: string }): boolean {
  return device.deviceTypeIdentifier === "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo"
}

function cleanFlowName(value: string): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f/\\:]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim()
  return cleaned || "Flow"
}

type Actor = "agent" | "human"
type Emit = (
  name: "changed" | "activity",
  data:
    | { state: SimulatorState }
    | { sessionID: string; active: boolean; action: string },
) => void

export type Screenshot = {
  path: string
  png: string
  pixelWidth: number
  pixelHeight: number
  width: number
  height: number
  scale: number
}

export type PreviewFrame = Screenshot & {
  unchanged?: boolean
  token?: string
}

export type TapTarget = {
  x?: number
  y?: number
  unit?: "points" | "percent"
  hold?: number
  label?: string
  id?: string
  ref?: string
  elementType?: string
}

export type SimulatorManagerOptions = {
  loadSettings?: () => Promise<unknown>
  saveSettings?: (settings: StreamSettings) => Promise<void>
  android?: AndroidBackend
  /** How long a wait_for_debugger launch may stay held. Defaults to 90 seconds. */
  debuggerWaitMs?: number
  /** Override the screenshot save folder. Defaults to Desktop, then tmp. */
  saveDirectory?: () => Promise<string>
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function pngSize(buffer: Buffer): { width: number; height: number } | undefined {
  if (buffer.length < 24) return undefined
  if (buffer.readUInt32BE(0) !== 0x89504e47) return undefined
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

function two(value: number): string {
  return String(value).padStart(2, "0")
}

function fileStamp(now = new Date()): string {
  return [
    now.getFullYear(),
    two(now.getMonth() + 1),
    two(now.getDate()),
    "-",
    two(now.getHours()),
    two(now.getMinutes()),
    two(now.getSeconds()),
  ].join("")
}

export function recordVideoArgs(
  udid: string,
  path: string,
  fps = 15,
): string[] {
  return [
    "record-video",
    "--udid",
    udid,
    "--fps",
    String(fps),
    "--follow-active-display",
    "--output",
    path,
  ]
}

function safeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "simulator"
}

function toDevice(device: SimctlDevice): SimulatorDevice {
  return {
    id: device.udid,
    kind: "ios",
    udid: device.udid,
    name: device.name,
    runtime: device.runtime,
    state: device.state,
    booted: device.booted,
    ...(device.deviceTypeIdentifier
      ? { deviceTypeIdentifier: device.deviceTypeIdentifier }
      : {}),
  }
}

export function toAndroidDevice(avd: AndroidAvd): SimulatorDevice {
  return {
    id: avd.name,
    kind: "android",
    ...(avd.serial ? { serial: avd.serial } : {}),
    name: avd.name,
    runtime: avd.runtime ?? "Android",
    state: avd.state,
    booted: avd.booted,
  }
}

export class SimulatorManager {
  private attached?: { device: SimctlDevice; display: SimulatorDisplay }
  private android?: AndroidManager
  private serve?: AxeServe
  private hid?: HidHelper
  private iosTurns = new Map<string, number>()
  private orientationGuardUntil = 0
  private stream?: SimulatorStream
  private streamEpoch = 0
  private recorder?: { child: ChildProcess; path: string; stopping: boolean }
  private duoDisplayId?: number
  private duoScreen?: { width: number; height: number; rotation: number }
  private axe: AxeStatus = {
    installed: false,
    error: "AXe hasn't been checked yet.",
  }
  private busy = false
  private touchStream?: TouchStream
  private touchUdid?: string
  private actor?: Actor
  private action?: string
  private error?: string
  private inputError?: string
  private emitters = new Set<Emit>()
  private queue: Promise<unknown> = Promise.resolve()
  private disposed = false
  private snapshotID?: string
  private snapshotBackend?: "axe" | "rust"
  private rustAx?: RustAx
  private rustAxReady?: Promise<boolean>
  private slowAnimationsEnabled = false
  private builds?: BuildManager
  private androidLaunchedPackage?: string
  private softwareKeyboardVisible?: boolean
  private flow?: { folder: string; step: number }
  private settings: StreamSettings = DEFAULT_STREAM_SETTINGS
  private previewCache?: {
    signature: string
    token: string
    dataUrl: string
    width: number
    height: number
    scale: number
    pixelWidth: number
    pixelHeight: number
  }
  private previewRevision = 0
  private readonly previewInstance = Math.random().toString(36).slice(2, 8)
  private readonly directory = join(tmpdir(), "opencode-ios-simulator")

  constructor(private readonly options: SimulatorManagerOptions = {}) {}

  addEmitter(emit: Emit): () => void {
    this.emitters.add(emit)
    return () => this.emitters.delete(emit)
  }

  async init(): Promise<void> {
    if (this.options.loadSettings) {
      try {
        this.settings = normalizeStreamSettings(await this.options.loadSettings())
      } catch {
        this.settings = DEFAULT_STREAM_SETTINGS
      }
    }
    await mkdir(this.directory, { recursive: true })
    this.builds = new BuildManager({
      directory: join(this.directory, "builds"),
    })
    this.axe = await axeStatus()
    try {
      this.stream = new SimulatorStream({
        onSurfaceTouch: (message) => this.handleSurfaceTouch(message),
      })
      await this.stream.listen()
    } catch {
      this.stream = undefined
    }
    if (this.options.android) {
      this.android = new AndroidManager({
        backend: this.options.android,
        width: this.settings.androidWidth,
        bitrate: this.settings.bitrate,
        onChange: () => this.notify(),
      })
      await this.android.init()
    }
  }

  dispose(): void {
    this.disposed = true
    void this.touchStream?.close()
    this.touchStream = undefined
    this.touchUdid = undefined
    this.serve?.dispose()
    this.serve = undefined
    this.rustAx?.dispose()
    this.rustAx = undefined
    this.rustAxReady = undefined
    this.hid?.dispose()
    this.hid = undefined
    this.stream?.dispose()
    this.stream = undefined
    this.android?.dispose()
    this.android = undefined
    if (this.recorder) {
      this.recorder.stopping = true
      this.recorder.child.kill("SIGINT")
      this.recorder = undefined
    }
    this.emitters.clear()
  }

  private notify(): void {
    const state = this.state()
    for (const emit of this.emitters) emit("changed", { state })
  }

  private broadcastActivity(sessionID: string, active: boolean, action: string): void {
    for (const emit of this.emitters) emit("activity", { sessionID, active, action })
  }

  private axeState(): SimulatorAxe {
    return {
      installed: this.axe.installed,
      ...(this.axe.version ? { version: this.axe.version } : {}),
      ...(this.axe.error ? { error: this.axe.error } : {}),
    }
  }

  private androidStatus(): SimulatorState["android"] {
    const state = this.android?.state()
    if (!state) return undefined
    const error = state.error ?? state.tools.error
    return {
      adb: state.tools.adb,
      emulator: state.tools.emulator,
      gRPC: state.gRPC,
      ...(state.video ? { video: state.video } : {}),
      ...(state.phase ? { phase: state.phase } : {}),
      ...(error ? { error } : {}),
    }
  }

  private get attachedKind(): DeviceKind | undefined {
    if (this.attached) return "ios"
    const android = this.android?.state()
    if (android?.attached || android?.phase) return "android"
    return undefined
  }

  private get androidAttached(): boolean {
    return !!this.android?.state().attached
  }

  state(): SimulatorState {
    const settings = {
      scale: this.settings.scale,
      bitrate: this.settings.bitrate,
      androidWidth: this.settings.androidWidth,
      macClipboard: this.settings.macClipboard,
    }
    const androidState = this.android?.state()
    const androidStatus = this.androidStatus()
    if (androidState?.attached) {
      return {
        kind: "android",
        attached: toAndroidDevice(androidState.attached),
        ...(androidState.display
          ? {
              display: {
                width: androidState.display.width,
                height: androidState.display.height,
                scale: androidState.display.density / 160,
                orientation:
                  androidState.display.width > androidState.display.height
                    ? "landscape"
                    : "portrait",
              },
            }
          : {}),
        ...(androidStatus ? { android: androidStatus } : {}),
        busy: this.busy,
        recording: false,
        liveTouch: true,
        settings,
        ...(androidState.streamUrl ? { streamUrl: androidState.streamUrl } : {}),
        ...(this.actor ? { actor: this.actor } : {}),
        ...(this.action ? { action: this.action } : {}),
        ...(this.error || androidState.error
          ? { error: this.error ?? androidState.error }
          : {}),
      }
    }
    return {
      ...(this.attached
        ? { kind: "ios" as const }
        : androidState?.phase
          ? { kind: "android" as const }
          : {}),
      ...(androidStatus ? { android: androidStatus } : {}),
      axe: this.axeState(),
      busy: this.busy,
      recording: !!this.recorder,
      liveTouch: this.hid !== undefined && !this.hid.closed && this.hid.liveTouch,
      settings,
      ...(this.attached ? { attached: toDevice(this.attached.device) } : {}),
      ...(this.attached && this.stream
        ? {
            streamUrl: this.stream.url(
              this.attached.device.udid,
              this.streamEpoch,
              this.settings,
              this.duoDisplayId,
              this.duoScreen,
            ),
            streamFallbackUrl: this.stream.fallbackUrl(
              this.attached.device.udid,
              this.streamEpoch,
              this.settings,
              this.duoDisplayId,
              this.duoScreen,
            ),
            streamHlsUrl: this.stream.hlsUrl(
              this.attached.device.udid,
              this.streamEpoch,
              this.settings,
              this.duoDisplayId,
              this.duoScreen,
            ),
            ...(this.duoDisplayId === undefined && this.attached.display
              ? {
                  streamSurfaceUrl: this.stream.surfaceUrl(
                    this.attached.device.udid,
                    this.streamEpoch,
                    this.settings,
                    {
                      width: this.attached.display.width,
                      height: this.attached.display.height,
                      scale: this.attached.display.scale,
                    },
                  ),
                }
              : {}),
          }
        : {}),
      ...(this.attached?.display ? { display: this.attached.display } : {}),
      ...(this.actor ? { actor: this.actor } : {}),
      ...(this.action ? { action: this.action } : {}),
      ...(this.error ? { error: this.error } : {}),
    }
  }

  async setSettings(
    scale?: number,
    bitrate?: number,
    androidWidth?: number,
    macClipboard?: boolean,
  ): Promise<SimulatorState> {
    const next = normalizeStreamSettings({
      scale: scale === undefined ? this.settings.scale : scale,
      bitrate: bitrate === undefined ? this.settings.bitrate : bitrate,
      androidWidth:
        androidWidth === undefined ? this.settings.androidWidth : androidWidth,
      macClipboard:
        macClipboard === undefined ? this.settings.macClipboard : macClipboard,
    })
    const changed =
      next.scale !== this.settings.scale ||
      next.bitrate !== this.settings.bitrate ||
      next.androidWidth !== this.settings.androidWidth
    const widthChanged = next.androidWidth !== this.settings.androidWidth
    const bitrateChanged = next.bitrate !== this.settings.bitrate
    this.settings = next
    if (changed) this.streamEpoch = Date.now()
    this.error = undefined
    try {
      await this.options.saveSettings?.(next)
    } catch (error) {
      this.error = message(error)
    }
    if (widthChanged || bitrateChanged) {
      try {
        await this.android?.setVideoSettings(next.androidWidth, next.bitrate)
      } catch (error) {
        this.error = message(error)
      }
    }
    this.notify()
    return this.state()
  }

  async setVideo(kind: "png"): Promise<SimulatorState> {
    await this.android?.setVideo(kind)
    this.error = undefined
    this.notify()
    return this.state()
  }

  async androidSystemImages(): Promise<string[]> {
    if (!this.android) throw new Error("Android emulator support is not configured.")
    return this.android.systemImages()
  }

  async androidDeviceProfiles(): Promise<AndroidDeviceProfile[]> {
    if (!this.android) throw new Error("Android emulator support is not configured.")
    return this.android.deviceProfiles()
  }

  async createAndroidAvd(options: AndroidAvdCreateOptions): Promise<AndroidAvd> {
    if (!this.android) throw new Error("Android emulator support is not configured.")
    const avd = await this.android.createAvd(options)
    this.notify()
    return avd
  }

  async deviceCreationOptions(
    platform?: "ios" | "android",
  ): Promise<DeviceCreationOptions> {
    let ios: DeviceCreationOptions["ios"] = []
    let iosError: string | undefined
    if (platform !== "android") {
      try {
        ios = await listIosRuntimes()
      } catch (error) {
        iosError = message(error)
      }
    }
    let android: DeviceCreationOptions["android"] = {
      images: [],
      devices: [],
    }
    if (platform !== "ios") {
      if (this.android) {
        try {
          const [images, devices] = await Promise.all([
            this.android.systemImages(),
            this.android.deviceProfiles(),
          ])
          android = { images, devices }
        } catch (error) {
          android = { images: [], devices: [], error: message(error) }
        }
      } else {
        android = {
          images: [],
          devices: [],
          error: "Android emulator support is not configured.",
        }
      }
    }
    const kind = this.state().kind
    return {
      ios,
      android,
      ...(iosError ? { iosError } : {}),
      ...(kind ? { platform: kind } : {}),
    }
  }

  async createDevice(input: CreateDeviceInput): Promise<SimulatorState> {
    const options = await this.deviceCreationOptions(input.platform)
    const invalid = validateCreateDeviceInput(input, options)
    if (invalid) {
      const cause =
        input.platform === "ios" ? options.iosError : options.android.error
      throw new Error(cause ?? invalid)
    }
    const name = input.name.trim()

    if (input.platform === "ios") {
      const udid = await createSimctlDevice(
        name,
        input.deviceTypeId,
        input.runtimeId,
      )
      this.bootCreatedDevice({ kind: "ios", id: udid }, name)
      return this.state()
    }

    const avd = await this.createAndroidAvd({
      name,
      image: input.image,
      device: input.deviceId,
    })
    this.bootCreatedDevice({ kind: "android", id: avd.name }, name)
    return this.state()
  }

  private bootCreatedDevice(
    target: { kind: DeviceKind; id: string },
    name: string,
  ): void {
    void this.enqueue(async () => {
      if (this.disposed) return
      this.busy = true
      this.actor = "human"
      this.action = "boot"
      this.error = undefined
      this.notify()
      try {
        await this.attach({ ...target, boot: true })
      } catch (error) {
        this.error = `Created ${name}, but it could not boot: ${message(error)}`
      } finally {
        this.busy = false
        this.actor = undefined
        this.action = undefined
        this.notify()
      }
    })
  }

  async list(kind?: DeviceKind): Promise<SimulatorDevice[]> {
    if (kind === "android") {
      if (!this.android) return []
      try {
        return (await this.android.list()).map(toAndroidDevice)
      } catch {
        return []
      }
    }

    let ios: SimulatorDevice[] = []
    try {
      ios = (await listDevices()).map(toDevice)
    } catch {
      // Android-only Macs may not have Xcode or simctl.
    }
    if (kind === "ios") return ios

    let android: SimulatorDevice[] = []
    if (this.android) {
      try {
        android = (await this.android.list()).map(toAndroidDevice)
      } catch {
        // An unavailable Android SDK must not hide the iOS list.
      }
    }
    return [...ios, ...android]
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  human<T>(action: string, fn: () => Promise<T>): Promise<T> {
    return this.run("human", undefined, action, fn)
  }

  agent<T>(sessionID: string, action: string, fn: () => Promise<T>): Promise<T> {
    return this.run("agent", sessionID, action, fn)
  }

  private run<T>(
    actor: Actor,
    sessionID: string | undefined,
    action: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    return this.enqueue(async () => {
      if (this.disposed) throw new Error("The simulator plugin has stopped.")
      this.busy = true
      this.actor = actor
      this.action = action
      this.error = undefined
      this.notify()
      if (actor === "agent" && sessionID) {
        this.broadcastActivity(sessionID, true, action)
      }
      try {
        return await fn()
      } catch (error) {
        this.error = message(error)
        throw error
      } finally {
        this.busy = false
        this.actor = undefined
        this.action = undefined
        this.notify()
        if (actor === "agent" && sessionID) {
          this.broadcastActivity(sessionID, false, action)
        }
      }
    })
  }

  private async displayFor(device: SimctlDevice): Promise<SimulatorDisplay> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const display = await axeDisplays(device.udid)
        return {
          width: display.width,
          height: display.height,
          scale: display.scale,
          orientation: display.orientation,
        }
      } catch {
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 250))
        }
      }
    }
    if (this.attached?.device.udid === device.udid) {
      return this.attached.display
    }
    return defaultDisplayFor(device.name)
  }

  private ensureRustAx(): RustAx | undefined {
    if (!this.attached) return undefined
    if (
      this.rustAx &&
      !this.rustAx.closed &&
      this.rustAx.udid === this.attached.device.udid
    ) {
      return this.rustAx
    }
    const binary = rustAxBinary()
    if (!binary) {
      this.rustAx?.dispose()
      this.rustAx = undefined
      this.rustAxReady = undefined
      return undefined
    }
    this.rustAx?.dispose()
    this.rustAx = undefined
    const client = new RustAx(this.attached.device.udid, binary)
    this.rustAx = client
    this.rustAxReady = client.ready().then(
      () => true,
      () => {
        client.dispose()
        if (this.rustAx === client) {
          this.rustAx = undefined
          this.rustAxReady = undefined
        }
        return false
      },
    )
    return client
  }

  private async readyRustAx(): Promise<RustAx | undefined> {
    const client = this.rustAx
    if (!client) return undefined
    const ready = this.rustAxReady ? await this.rustAxReady : true
    return ready && this.rustAx === client && !client.closed ? client : undefined
  }

  private async ensureServeQuiet(): Promise<void> {
    if (!this.attached) return
    if (this.rustAx) return
    if (!this.axe.installed) return
    if (this.serve && !this.serve.closed && this.serve.udid === this.attached.device.udid) return
    this.serve?.dispose()
    this.serve = new AxeServe(this.attached.device.udid)
    try {
      await this.serve.ping()
    } catch (error) {
      this.serve.dispose()
      this.serve = undefined
      this.error = message(error)
    }
  }

  private async ensureHid(): Promise<HidHelper | undefined> {
    if (!this.attached) return undefined
    const udid = this.attached.device.udid
    if (this.hid && !this.hid.closed && this.hid.udid === udid) return this.hid

    this.hid?.dispose()
    this.hid = undefined
    if (!(await ensureHidBinary())) return undefined

    let helper: HidHelper | undefined
    helper = new HidHelper(udid, () => {
      if (this.hid !== helper) return
      this.hid = undefined
      this.notify()
    })
    try {
      await helper.ready()
    } catch {
      helper.dispose()
      return undefined
    }
    this.hid = helper
    return helper
  }

  private discardHid(helper: HidHelper): void {
    if (this.hid === helper) this.hid = undefined
    helper.dispose()
    this.notify()
  }

  private async withOptionalHid<T>(
    run: (helper: HidHelper) => Promise<T>,
  ): Promise<{ value: T } | undefined> {
    let helper = await this.ensureHid()
    if (!helper) return undefined
    try {
      return { value: await run(helper) }
    } catch (error) {
      if (!hidConnectionLost(error)) throw error
      // The helper process outlives simulator shutdowns and reboots, but its
      // HID connection does not. Replace it and retry the operation once.
      this.discardHid(helper)
      helper = await this.ensureHid()
      if (!helper) return undefined
      return { value: await run(helper) }
    }
  }

  private async withRequiredHid<T>(
    run: (helper: HidHelper) => Promise<T>,
    missing: string,
  ): Promise<T> {
    const result = await this.withOptionalHid(run)
    if (!result) throw new Error(missing)
    return result.value
  }

  private async withServe<T>(run: (serve: AxeServe) => Promise<T>): Promise<T> {
    const first = await this.getServe()
    try {
      return await run(first)
    } catch (error) {
      if (!/remote automation session|Timed out creating/i.test(message(error))) throw error
      first.dispose()
      if (this.serve === first) this.serve = undefined
      await new Promise((resolve) => setTimeout(resolve, 600))
      return run(await this.getServe())
    }
  }

  private async getServe(): Promise<AxeServe> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (!this.axe.installed) {
      throw new Error(this.axe.error ?? "AXe isn't installed. Run: brew install cameroncooke/axe/axe")
    }
    if (!this.serve || this.serve.closed || this.serve.udid !== this.attached.device.udid) {
      this.serve?.dispose()
      this.serve = new AxeServe(this.attached.device.udid)
      try {
        await this.serve.ping()
      } catch (error) {
        this.serve.dispose()
        this.serve = undefined
        throw error
      }
    }
    return this.serve
  }

  private async resolveAttachKind(opts: {
    kind?: DeviceKind
    id?: string
    udid?: string
  }): Promise<DeviceKind> {
    if (opts.kind) return opts.kind
    if (opts.udid) return "ios"
    if (opts.id && this.android) {
      try {
        if ((await this.android.list()).some((avd) => avd.name === opts.id)) {
          return "android"
        }
      } catch {
        // Fall back to iOS when the Android tools are unavailable.
      }
    }
    return this.attachedKind ?? "ios"
  }

  async attach(opts: {
    kind?: DeviceKind
    id?: string
    udid?: string
    boot?: boolean
  } = {}): Promise<SimulatorState> {
    const kind = await this.resolveAttachKind(opts)
    if (kind === "android") {
      if (!this.android) {
        throw new Error("Android emulator support is not configured.")
      }
      if (this.attached) await this.detach()
      await this.android.attach({ id: opts.id, boot: opts.boot })
      // Keep the IME out of the way so focusing a field does not resize the
      // app between the AI's screenshot and its next tap.
      await this.android.setSoftwareKeyboard(false).catch(() => undefined)
      this.error = undefined
      this.notify()
      return this.state()
    }

    if (this.androidAttached) await this.android!.detach()
    const udid = opts.id ?? opts.udid
    await mkdir(this.directory, { recursive: true })
    if (!this.axe.installed) this.axe = await axeStatus()

    if (this.attached && (!udid || udid === this.attached.device.udid)) {
      this.attached.display = await this.displayFor(this.attached.device)
      this.iosTurns.set(
        this.attached.device.udid,
        turnsForDisplay(this.attached.display),
      )
      this.ensureRustAx()
      await this.ensureServeQuiet()
      await this.applyDefaultKeyboard(await this.ensureHid())
      if (isDuoDevice(this.attached.device)) {
        const active = await readActiveDuoDisplay(
          this.attached.device.udid,
        ).catch(() => undefined)
        if (active) this.syncDuoDisplay(active)
      } else {
        this.duoDisplayId = undefined
        this.duoScreen = undefined
      }
      this.error = undefined
      this.notify()
      return this.state()
    }

    let device: SimctlDevice | undefined
    if (udid) {
      device = await getDevice(udid)
      if (!device) throw new Error(`No simulator with UDID ${udid}.`)
    } else {
      const devices = await listDevices()
      if (devices.length === 0) {
        throw new Error(
          "No iOS simulators are available. Install an iOS runtime in Xcode, then try again.",
        )
      }
      device = pickDefaultDevice(devices)
    }

    if (!device) throw new Error("Couldn't choose a simulator.")
    if (!device.booted) {
      if (opts.boot === false) {
        throw new Error(`${device.name} is shut down. Attach with boot enabled to start it.`)
      }
      device = await bootDevice(device.udid)
    }

    if (this.serve && this.serve.udid !== device.udid) {
      this.serve.dispose()
      this.serve = undefined
    }

    void this.touchStream?.close()
    this.touchStream = undefined
    this.touchUdid = undefined
    this.attached = {
      device,
      display: await this.displayFor(device),
    }
    this.duoDisplayId = undefined
    this.duoScreen = undefined
    this.streamEpoch = Date.now()
    this.snapshotID = undefined
    this.snapshotBackend = undefined
    this.error = undefined
    this.ensureRustAx()
    await this.ensureServeQuiet()
    await this.applyDefaultKeyboard(await this.ensureHid())
    this.attached.display = await this.displayFor(device)
    this.iosTurns.set(device.udid, turnsForDisplay(this.attached.display))
    if (isDuoDevice(device)) {
      const active = await readActiveDuoDisplay(device.udid).catch(() => undefined)
      if (active) this.syncDuoDisplay(active)
    }
    this.notify()
    return this.state()
  }

  async detach(): Promise<SimulatorState> {
    if (this.androidAttached || this.android?.state().phase) {
      if (!this.androidAttached) this.android?.cancelBoot()
      await this.android!.detach()
      this.error = undefined
      this.notify()
      return this.state()
    }
    void this.touchStream?.close()
    this.touchStream = undefined
    this.touchUdid = undefined
    this.serve?.dispose()
    this.serve = undefined
    this.rustAx?.dispose()
    this.rustAx = undefined
    this.hid?.dispose()
    this.hid = undefined
    if (this.attached) this.iosTurns.delete(this.attached.device.udid)
    this.attached = undefined
    this.duoDisplayId = undefined
    this.duoScreen = undefined
    this.orientationGuardUntil = 0
    this.streamEpoch = Date.now()
    this.snapshotID = undefined
    this.snapshotBackend = undefined
    this.error = undefined
    this.notify()
    return this.state()
  }

  async boot(opts: {
    kind?: DeviceKind
    id?: string
    udid?: string
  } = {}): Promise<SimulatorState> {
    return this.attach({ kind: opts.kind, id: opts.id, udid: opts.udid, boot: true })
  }

  async shutdown(opts: {
    kind?: DeviceKind
    id?: string
    udid?: string
  } = {}): Promise<SimulatorState> {
    const kind =
      opts.kind ??
      (this.androidAttached
        ? "android"
        : opts.udid
          ? "ios"
          : this.attachedKind ?? "ios")
    if (kind === "android") {
      if (!this.android) {
        throw new Error("Android emulator support is not configured.")
      }
      await this.android.shutdown(opts.id)
      this.error = undefined
      this.notify()
      return this.state()
    }

    const target = opts.id ?? opts.udid ?? this.attached?.device.udid
    if (!target) throw new Error("No simulator is attached.")
    if (this.attached?.device.udid === target) {
      await shutdownDevice(target)
      await this.detach()
    } else {
      await shutdownDevice(target)
    }
    this.error = undefined
    this.notify()
    return this.state()
  }

  async restart(opts: {
    kind?: DeviceKind
    id?: string
    udid?: string
  } = {}): Promise<SimulatorState> {
    const kind =
      opts.kind ??
      (this.androidAttached
        ? "android"
        : opts.udid
          ? "ios"
          : this.attachedKind ?? "ios")
    if (kind === "android") {
      if (!this.android) {
        throw new Error("Android emulator support is not configured.")
      }
      await this.android.restart(opts.id)
      this.error = undefined
      this.notify()
      return this.state()
    }

    const target = opts.udid ?? opts.id ?? this.attached?.device.udid
    if (!target) throw new Error("No simulator is attached.")
    await this.shutdown({ kind: "ios", udid: target })
    return this.boot({ kind: "ios", udid: target })
  }

  async renameDevice(opts: {
    udid?: string
    name: string
  }): Promise<SimulatorState> {
    const target = opts.udid ?? this.attached?.device.udid
    if (!target) throw new Error("No simulator is attached.")
    const name = opts.name.trim()
    if (!name) throw new Error("A simulator name is required.")
    await renameSimctlDevice(target, name)
    if (this.attached?.device.udid === target) {
      this.attached.device = { ...this.attached.device, name }
    }
    this.error = undefined
    this.notify()
    return this.state()
  }

  async eraseDevice(opts: { udid?: string } = {}): Promise<SimulatorState> {
    const target = opts.udid ?? this.attached?.device.udid
    if (!target) throw new Error("No simulator is attached.")
    const device = await getDevice(target)
    if (!device) throw new Error(`No simulator with UDID ${target}.`)
    if (this.attached?.device.udid === target) {
      await this.shutdown({ kind: "ios", udid: target })
    } else if (device.booted) {
      await shutdownDevice(target)
    }
    await eraseSimctlDevice(target)
    this.error = undefined
    this.notify()
    return this.state()
  }

  async deleteDevice(opts: { udid?: string } = {}): Promise<SimulatorState> {
    const target = opts.udid ?? this.attached?.device.udid
    if (!target) throw new Error("No simulator is attached.")
    const device = await getDevice(target)
    if (!device) throw new Error(`No simulator with UDID ${target}.`)
    if (this.attached?.device.udid === target) {
      await this.shutdown({ kind: "ios", udid: target })
    } else if (device.booted) {
      await shutdownDevice(target)
    }
    await deleteSimctlDevice(target)
    this.error = undefined
    this.notify()
    return this.state()
  }

  async deleteAndroidAvd(name: string): Promise<SimulatorState> {
    if (!this.android) {
      throw new Error("Android emulator support is not configured.")
    }
    await this.android.deleteAvd(name)
    this.error = undefined
    this.notify()
    return this.state()
  }

  async renameAndroidAvd(
    name: string,
    newName: string,
  ): Promise<SimulatorState> {
    if (!this.android) {
      throw new Error("Android emulator support is not configured.")
    }
    await this.android.renameAvd(name, newName)
    this.error = undefined
    this.notify()
    return this.state()
  }

  async wipeAndroidAvd(name: string): Promise<SimulatorState> {
    if (!this.android) {
      throw new Error("Android emulator support is not configured.")
    }
    await this.android.wipeAvd(name)
    this.error = undefined
    this.notify()
    return this.state()
  }

  cancelBoot(): void {
    this.android?.cancelBoot()
    this.notify()
  }

  private async capture(): Promise<Screenshot> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    const path = join(this.directory, `${udid}.png`)

    const isDuo = isDuoDevice(this.attached.device)
    let screenshotDisplay: string | undefined
    if (isDuo) {
      const active = await readActiveDuoDisplay(udid).catch(() => undefined)
      if (active) {
        this.syncDuoDisplay(active)
        screenshotDisplay = String(active.displayId)
      } else {
        screenshotDisplay =
          screenshotDisplayFor(
            await this.posture()
              .then((posture) => posture.state)
              .catch(() => undefined),
          ) ?? "primary-1"
      }
    }

    let pixelWidth = 0
    let pixelHeight = 0
    try {
      if (this.axe.installed && !isDuo && !this.rustAx) {
        const serve = await this.getServe()
        const result = await serve.screenshot(path)
        pixelWidth = result.pixelWidth
        pixelHeight = result.pixelHeight
      } else {
        await screenshotToFile(udid, path, screenshotDisplay)
      }
    } catch (error) {
      if (!this.axe.installed || isDuo) throw error
      await screenshotToFile(udid, path, screenshotDisplay)
    }

    const buffer = await readFile(path)
    const size = pngSize(buffer)
    pixelWidth = pixelWidth || size?.width || 0
    pixelHeight = pixelHeight || size?.height || 0

    const turns = this.iosTurns.get(this.attached.device.udid)
    const keptLandscape = turns !== undefined && turns % 2 === 1
    if (
      pixelWidth &&
      pixelHeight &&
      !keptLandscape &&
      Date.now() >= this.orientationGuardUntil
    ) {
      const next = displayFromPixels(
        this.attached.device.name,
        pixelWidth,
        pixelHeight,
        this.attached.display,
      )
      if (next) {
        this.attached.display = next
        this.iosTurns.set(
          this.attached.device.udid,
          turnsForDisplay(next),
        )
        this.notify()
      }
    }

    const display = this.attached.display
    return {
      path,
      png: buffer.toString("base64"),
      pixelWidth,
      pixelHeight,
      width: display.width,
      height: display.height,
      scale: display.scale,
    }
  }

  private async androidFrame(): Promise<Screenshot> {
    if (!this.android) {
      throw new Error("Android emulator support is not configured.")
    }
    const shot = await this.android.screenshot()
    return {
      path: "",
      png: shot.png.toString("base64"),
      pixelWidth: shot.pixelWidth,
      pixelHeight: shot.pixelHeight,
      width: shot.width,
      height: shot.height,
      scale: shot.scale,
    }
  }

  captureFrame(): Promise<Screenshot> {
    if (this.androidAttached) return this.androidFrame()
    return this.enqueue(() => this.capture())
  }

  captureForTool(): Promise<Screenshot> {
    if (this.androidAttached) return this.androidFrame()
    return this.capture()
  }

  private previewResponse(
    signature: string,
    frame: {
      dataUrl: string
      pixelWidth: number
      pixelHeight: number
      width: number
      height: number
      scale: number
    },
    previous?: string,
  ): PreviewFrame {
    let cache = this.previewCache
    if (!cache || cache.signature !== signature || cache.dataUrl !== frame.dataUrl) {
      cache = {
        ...frame,
        signature,
        token: `${this.previewInstance}-${++this.previewRevision}`,
      }
      this.previewCache = cache
    }
    const base = {
      path: "",
      pixelWidth: cache.pixelWidth,
      pixelHeight: cache.pixelHeight,
      width: cache.width,
      height: cache.height,
      scale: cache.scale,
      token: cache.token,
    }
    if (previous === cache.token) {
      return { ...base, png: "", unchanged: true }
    }
    return { ...base, png: cache.dataUrl }
  }

  private async helperPreviewJpeg(): Promise<string | undefined> {
    try {
      const result = await this.withOptionalHid((helper) => helper.screenshotJpeg())
      return result?.value
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      // A real device-state failure should fail fast instead of paying the
      // simctl fallback timeout, otherwise every poll repeats the wait.
      if (/not\s*booted|shutdown|invalid device state/i.test(text)) throw error
      return undefined
    }
  }

  /**
   * Screenshot-polled pane frame. Uses the persistent HID helper's
   * FBSimulatorControl JPEG capture (~25ms) with a simctl JPEG fallback, and
   * answers `unchanged` for the pane's last token so static screens do not
   * re-transfer or re-upload megabytes on every poll.
   */
  async captureFramePreview(previous?: string): Promise<PreviewFrame> {
    if (this.androidAttached) {
      const shot = await this.androidFrame()
      const dataUrl = shot.png.startsWith("data:")
        ? shot.png
        : `data:image/png;base64,${shot.png}`
      return this.previewResponse(
        `android:${shot.width}x${shot.height}:${shot.scale}`,
        { ...shot, dataUrl },
        previous,
      )
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const device = this.attached.device
    const udid = device.udid
    let image: string | undefined
    if (!isDuoDevice(device)) {
      image = await this.helperPreviewJpeg()
    }
    if (!image) {
      if (!isDuoDevice(device)) {
        const current = await getDevice(udid)
        if (!current?.booted) {
          throw new Error(
            `Simulator ${current?.name ?? udid} is not booted. Current state: ${current?.state ?? "unknown"}.`,
          )
        }
      }
      const path = join(this.directory, `${udid}-preview.jpg`)
      let screenshotDisplay: string | undefined
      if (isDuoDevice(device)) {
        const active = await readActiveDuoDisplay(udid).catch(() => undefined)
        if (active) {
          this.syncDuoDisplay(active)
          screenshotDisplay = String(active.displayId)
        } else {
          screenshotDisplay =
            screenshotDisplayFor(
              await this.posture()
                .then((posture) => posture.state)
                .catch(() => undefined),
            ) ?? "primary-1"
        }
      }
      await jpegScreenshotToFile(udid, path, screenshotDisplay)
      const buffer = await readFile(path)
      if (buffer.length === 0) throw new Error("The screenshot was empty.")
      image = buffer.toString("base64")
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const display = this.attached.display
    const dataUrl = image.startsWith("data:")
      ? image
      : `data:image/jpeg;base64,${image}`
    return this.previewResponse(
      `ios:${udid}:${device.deviceTypeIdentifier ?? ""}:${display.width}x${display.height}:${display.scale}`,
      {
        dataUrl,
        width: display.width,
        height: display.height,
        scale: display.scale,
        pixelWidth: Math.round(display.width * display.scale),
        pixelHeight: Math.round(display.height * display.scale),
      },
      previous,
    )
  }

  async deviceOptions(): Promise<{
    appearance: "light" | "dark" | "unknown"
    statusBar: StatusBarMode
    slowAnimations: boolean
  }> {
    if (this.androidAttached) {
      return { appearance: "unknown", statusBar: "live", slowAnimations: false }
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    const [appearance, statusBar] = await Promise.all([
      simulatorAppearance(udid),
      statusBarMode(udid),
    ])
    return { appearance, statusBar, slowAnimations: this.slowAnimationsEnabled }
  }

  async setAppearance(appearance: "light" | "dark"): Promise<void> {
    if (this.androidAttached) {
      await this.android!.setAppearance(appearance)
      return
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    await setSimulatorAppearance(this.attached.device.udid, appearance)
  }

  async setStatusBar(mode: StatusBarMode): Promise<void> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    await setStatusBarMode(this.attached.device.udid, mode)
  }

  async addMedia(paths: string[]): Promise<void> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    await addMedia(this.attached.device.udid, paths)
  }

  async keyCombo(modifiers: number[], keycode: number): Promise<void> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (await this.withOptionalHid((helper) => helper.keyCombo(modifiers, keycode))) return
    await this.withServe((serve) => serve.keyCombo(modifiers, keycode))
  }

  async clipboard(action: "get" | "send"): Promise<string> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    if (action === "get") {
      const text = await getClipboard(udid)
      await runCommand("pbcopy", [], { input: text })
      return text
    }
    const host = await runCommand("pbpaste", [])
    if (host.code !== 0) throw new Error(host.stderr.trim() || "Couldn't read the Mac clipboard.")
    const text = host.stdout.toString()
    await setClipboard(udid, text)
    return text
  }

  async paste(fromMac: boolean): Promise<void> {
    if (fromMac) await this.clipboard("send")
    await this.keyCombo([227], 25)
  }

  async setSlowAnimations(enabled: boolean): Promise<void> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    await setSimulatorSlowAnimations(this.attached.device.udid, enabled)
    this.slowAnimationsEnabled = enabled
  }

  private async applyDefaultKeyboard(
    helper: HidHelper | undefined,
  ): Promise<void> {
    if (!helper) return
    try {
      await helper.keyboard(true)
      this.softwareKeyboardVisible = false
    } catch {
      // Without the native helper the simulator still works; leave the
      // software keyboard as the Simulator app has it.
    }
  }

  async setHardwareKeyboard(enabled: boolean): Promise<void> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    await this.withRequiredHid(
      (helper) => helper.keyboard(enabled),
      "The software keyboard needs the native simulator helper.",
    )
    this.softwareKeyboardVisible = !enabled
  }

  async appearance(): Promise<"light" | "dark" | "unknown"> {
    if (this.androidAttached) return this.android!.appearance()
    if (!this.attached) throw new Error("Attach a simulator first.")
    return simulatorAppearance(this.attached.device.udid)
  }

  /**
   * Sets the on-screen keyboard's visibility without blind toggling. iOS only
   * exposes the hardware-keyboard switch, so remembering the last value lets
   * repeated "show"/"hide" requests stay idempotent for this session.
   */
  async setSoftwareKeyboard(
    visible: boolean,
  ): Promise<{ before?: boolean; after: boolean }> {
    if (this.androidAttached) {
      await this.android!.setSoftwareKeyboard(visible)
      return { before: undefined, after: visible }
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const before = this.softwareKeyboardVisible
    if (before === visible) return { before, after: visible }
    await this.setHardwareKeyboard(!visible)
    this.softwareKeyboardVisible = visible
    return { before, after: visible }
  }

  async deviceClipboard(): Promise<string> {
    if (this.androidAttached) return this.android!.deviceClipboard()
    if (!this.attached) throw new Error("Attach a simulator first.")
    return getClipboard(this.attached.device.udid)
  }

  async setDeviceClipboard(text: string): Promise<void> {
    if (this.androidAttached) {
      await this.android!.setDeviceClipboard(text)
      return
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    await setClipboard(this.attached.device.udid, text)
  }

  async pressKey(name: NamedKey, count = 1): Promise<void> {
    const presses = Math.max(1, Math.min(20, Math.trunc(count)))
    if (this.androidAttached) {
      for (let index = 0; index < presses; index += 1) {
        const mapped = androidKey(name)
        if (typeof mapped === "number") await this.android!.key(mapped)
        else await this.android!.keyCombo(mapped.modifiers, mapped.keycode)
      }
      return
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const press = iosKey(name)
    for (let index = 0; index < presses; index += 1) {
      if (press.modifiers.length > 0) {
        await this.keyCombo(press.modifiers, press.keycode)
      } else {
        await this.key(press.keycode)
      }
    }
  }

  async touchPath(
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void> {
    if (this.androidAttached) {
      await this.android!.touchPath(points)
      return
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (isDuoDevice(this.attached.device)) {
      const display = await readActiveDuoDisplay(this.attached.device.udid)
      this.syncDuoDisplay(display)
      await duoPath(this.attached.device.udid, points)
      return
    }
    await this.withRequiredHid(
      (helper) => helper.touchPath(points),
      "Touch paths need the native simulator helper.",
    )
  }

  async touch2Path(
    points: Array<{
      x1: number
      y1: number
      x2: number
      y2: number
      dtMs?: number
    }>,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    if (this.androidAttached) {
      await this.android!.touch2Path(points, unit)
      return
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    await this.withRequiredHid(
      (helper) => helper.touch2Path(points),
      "Two-finger touch paths need the native simulator helper.",
    )
  }

  async airplaneMode(enabled: boolean): Promise<void> {
    if (!this.androidAttached) {
      throw new Error("airplane_mode is only available on Android emulators.")
    }
    await this.android!.airplaneMode(enabled)
  }

  debugTarget(): {
    pid?: number
    bundleID?: string
    udid?: string
  } {
    return {
      ...(this.launched?.pid ? { pid: this.launched.pid } : {}),
      ...(this.launched?.bundleID
        ? { bundleID: this.launched.bundleID }
        : {}),
      ...(this.attached?.device.udid
        ? { udid: this.attached.device.udid }
        : {}),
    }
  }

  async posture(): Promise<{
    degrees: number
    state: "closed" | "open" | "half_open"
    litScreen: "outer" | "inner"
  }> {
    if (this.androidAttached) {
      throw new Error("Posture is only available on iPhone Duo simulators.")
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (isDuoDevice(this.attached.device)) {
      const value = await duoPosture(this.attached.device.udid)
      this.syncDuoDisplay(value.display)
      return {
        degrees: value.degrees,
        state: value.state,
        litScreen: value.litScreen,
      }
    }
    const value = await this.withRequiredHid(
      (helper) =>
        helper.posture().catch((error) => {
          throw postureError(error)
        }),
      "Posture needs the native simulator helper.",
    )
    const state =
      value.degrees <= 5
        ? "closed"
        : value.degrees >= 175
          ? "open"
          : "half_open"
    return {
      degrees: value.degrees,
      state,
      litScreen: state === "closed" ? "outer" : "inner",
    }
  }

  private syncDuoDisplay(display: DuoDisplay): void {
    if (!this.attached) return
    const next = simulatorDisplayFor(display)
    const current = this.attached.display
    const rotation =
      display.orientation === "rot90"
        ? 90
        : display.orientation === "rot180"
          ? 180
          : display.orientation === "rot270"
            ? 270
            : 0
    const screen = {
      width: display.pixelWidth,
      height: display.pixelHeight,
      rotation,
    }
    const changed =
      this.duoDisplayId !== display.displayId ||
      this.duoScreen?.width !== screen.width ||
      this.duoScreen?.height !== screen.height ||
      this.duoScreen?.rotation !== screen.rotation ||
      current.width !== next.width ||
      current.height !== next.height ||
      current.scale !== next.scale ||
      current.orientation !== next.orientation
    this.duoDisplayId = display.displayId
    this.duoScreen = screen
    if (!changed) return
    this.streamEpoch = Date.now()
    this.attached.display = next
    this.iosTurns.set(this.attached.device.udid, turnsForDisplay(next))
    this.notify()
  }

  async setPosture(
    state: "closed" | "open" | "half_open",
    angle?: number,
  ): Promise<{
    degrees: number
    state: "closed" | "open" | "half_open"
    litScreen: "outer" | "inner"
  }> {
    if (this.androidAttached) {
      throw new Error("Posture is only available on iPhone Duo simulators.")
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const degrees =
      state === "closed" ? 0 : state === "open" ? 180 : (angle ?? 90)
    if (!Number.isFinite(degrees) || degrees < 0 || degrees > 180) {
      throw new Error("The hinge angle must be between 0 and 180 degrees.")
    }
    if (isDuoDevice(this.attached.device)) {
      const value = await duoSetPosture(this.attached.device.udid, state, angle)
      this.syncDuoDisplay(value.display)
      return {
        degrees: value.degrees,
        state: value.state,
        litScreen: value.litScreen,
      }
    }
    const value = await this.withRequiredHid(
      (helper) =>
        helper.setPosture(degrees).catch((error) => {
          throw postureError(error)
        }),
      "Posture needs the native simulator helper.",
    )
    const actual =
      value.degrees <= 5
        ? "closed"
        : value.degrees >= 175
          ? "open"
          : "half_open"
    return {
      degrees: value.degrees,
      state: actual,
      litScreen: actual === "closed" ? "outer" : "inner",
    }
  }

  async crashReport(options: { bundleID?: string } = {}): Promise<{
    text: string
    report?: CrashReportMatch
  }> {
    if (this.androidAttached) {
      const text = await this.android!.crashReport({
        ...(options.bundleID || this.androidLaunchedPackage
          ? { bundleID: options.bundleID ?? this.androidLaunchedPackage }
          : {}),
      })
      return {
        text:
          text ??
          `No Android crash report for ${
            options.bundleID ?? this.androidLaunchedPackage ?? "the app"
          } since the capture started. Use logs with level=error to see the last messages before it.`,
      }
    }
    const bundleID = options.bundleID ?? this.launched?.bundleID
    if (!bundleID) {
      throw new Error(
        "No app has been launched. Pass bundleID or launch the app first.",
      )
    }
    const since = this.launched?.startedAt
    const report = await findCrashReport({
      ...(bundleID ? { bundleID } : {}),
      ...(since === undefined ? {} : { since }),
    })
    if (!report) {
      return {
        text:
          `No crash report for ${bundleID} since the capture started` +
          `${since ? ` (${new Date(since).toISOString()})` : ""}. ` +
          "Use logs with level=error to see the last messages before it.",
      }
    }
    const device = this.attached?.device.name
    const previous =
      since !== undefined &&
      report.capturedAt !== undefined &&
      report.capturedAt < since
    return {
      text: formatCrashReport(report, {
        ...(device ? { device } : {}),
        previous,
      }),
      report,
    }
  }

  async flowCapture(options: {
    title: string
    note?: string
    flow?: string
  }): Promise<{
    path: string
    folder: string
    step: number
    png: string
    width: number
    height: number
  }> {
    const shot = await this.captureForTool()
    const device = this.attached?.device.name ?? "Android"
    const flowName = cleanFlowName(options.flow ?? device)
    const folder = join(homedir(), "Desktop", `${flowName} Flow`)
    if (this.flow?.folder !== folder) {
      this.flow = { folder, step: 0 }
    }
    await mkdir(folder, { recursive: true })
    const step = (this.flow?.step ?? 0) + 1
    this.flow = { folder, step }
    const fileName = `${String(step).padStart(2, "0")} ${cleanFlowName(options.title)}.png`
    const path = join(folder, fileName)
    await writeFile(path, Buffer.from(shot.png, "base64"))
    const lines = [
      `# ${flowName} flow`,
      "",
      `${String(step).padStart(2, "0")}. ${options.title}`,
      "",
      `![${options.title}](<${fileName}>)`,
      ...(options.note ? ["", options.note] : []),
      "",
    ].join("\n")
    await writeFile(join(folder, "flow.md"), lines, { flag: "a" })
    return {
      path,
      folder,
      step,
      png: shot.png,
      width: shot.width,
      height: shot.height,
    }
  }

  async describe(agent: boolean): Promise<string> {
    if (this.androidAttached) return this.android!.describe(agent)
    const rustAx = await this.readyRustAx()
    if (rustAx) {
      try {
        const result = await rustAx.describe(agent)
        const snapshotID = axeSnapshotID(result)
        if (agent && snapshotID) {
          this.snapshotID = snapshotID
          this.snapshotBackend = "rust"
        }
        return this.describeText(result)
      } catch {
        // A failed Rust capture falls back to AXe for this attach; keeping a
        // broken helper would only add a 15-second delay to every call.
        rustAx.dispose()
        if (this.rustAx === rustAx) {
          this.rustAx = undefined
          this.rustAxReady = undefined
        }
      }
    }
    return this.withServe(async (serve) => {
      const result = await serve.describe(agent)
      const snapshotID = axeSnapshotID(result)
      if (agent && snapshotID) {
        this.snapshotID = snapshotID
        this.snapshotBackend = "axe"
      }
      return this.describeText(result)
    })
  }

  private describeText(result: unknown): string {
    const text = JSON.stringify(result, null, 2)
    return text.length > 80_000 ? `${text.slice(0, 80_000)}\n… truncated` : text
  }

  private adoptCapture(
    capture: { snapshotID?: string } | undefined,
    backend: "axe" | "rust",
  ): void {
    if (!capture?.snapshotID) return
    this.snapshotID = capture.snapshotID
    this.snapshotBackend = backend
  }

  private point(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): { x: number; y: number } {
    if (!this.attached) throw new Error("Attach a simulator first.")
    const display = this.attached.display
    return unit === "percent"
      ? { x: clamp(x, 0, 1) * display.width, y: clamp(y, 0, 1) * display.height }
      : { x: clamp(x, 0, display.width), y: clamp(y, 0, display.height) }
  }

  private async liveHid(): Promise<HidHelper> {
    if (!this.attached) throw new Error("Attach a simulator first.")
    const helper = await this.ensureHid()
    if (!helper?.liveTouch) {
      throw new Error("Live touch isn't available for this simulator.")
    }
    return helper
  }

  private async withLiveHid<T>(run: (helper: HidHelper) => Promise<T>): Promise<T> {
    const helper = await this.liveHid()
    try {
      return await run(helper)
    } catch (error) {
      if (!hidConnectionLost(error)) throw error
      this.discardHid(helper)
      return await run(await this.liveHid())
    }
  }

  private touchStreamFor(): TouchStream {
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    if (this.touchStream && this.touchUdid === udid) return this.touchStream
    void this.touchStream?.close()
    this.touchStream = new TouchStream(
      (phase, x, y, current) => this.dispatchTouch(phase, x, y, current),
      (error) => {
        const next = message(error)
        this.inputError = next
        if (this.error !== next) {
          this.error = next
          this.notify()
        }
      },
      () => {
        if (this.inputError === undefined) return
        const cleared = this.error === this.inputError
        this.inputError = undefined
        if (!cleared) return
        this.error = undefined
        this.notify()
      },
    )
    this.touchUdid = udid
    return this.touchStream
  }

  private handleSurfaceTouch(message: SurfaceControlMessage): void {
    if (this.disposed || this.androidAttached || !this.attached) return
    const run =
      message.phase === "down"
        ? this.touchDown(message.x, message.y, "percent")
        : message.phase === "move"
          ? this.touchMove(message.x, message.y, "percent")
          : this.touchUp(message.x, message.y, "percent")
    void run.catch(() => undefined)
  }

  private async dispatchTouch(
    phase: "down" | "move" | "up",
    x: number,
    y: number,
    current: () => boolean,
  ): Promise<void> {
    // The stream survives long enough to lift a held contact. Never let that
    // lift (or a queued move) leak onto a different simulator after attach.
    if (!this.attached || this.touchUdid !== this.attached.device.udid) return
    if (phase === "down") {
      await this.withLiveHid((helper) => helper.touchDown(x, y))
      return
    }
    if (phase === "move") {
      await this.withLiveHid((helper) => helper.touchMove(x, y))
      return
    }
    await this.withLiveHid(async (helper) => {
      await helper.touchUp(x, y)
      if (!current()) return
      await helper.touchUp(x, y)
    })
  }

  async touchDown(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    if (this.androidAttached) {
      return this.android!.touchDown(x, y, unit)
    }
    const point = this.point(x, y, unit)
    const stream = this.touchStreamFor()
    if (stream.active) void stream.liftHeld()
    void stream.enqueue("down", point)
  }

  async touchMove(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    if (this.androidAttached) {
      return this.android!.touchMove(x, y, unit)
    }
    if (!this.touchStream?.active) return
    const point = this.point(x, y, unit)
    void this.touchStream.enqueue("move", point)
  }

  async touchUp(
    x?: number,
    y?: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    if (this.androidAttached) {
      return this.android!.touchUp(x, y, unit)
    }
    const stream = this.touchStream
    if (!stream) return
    if (x === undefined || y === undefined) {
      void stream.liftHeld()
      return
    }
    void stream.enqueue("up", this.point(x, y, unit))
  }

  async tap(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
    hold?: number,
  ): Promise<unknown> {
    if (this.androidAttached) {
      await this.android!.tap(x, y, unit)
      return undefined
    }
    if (this.attached && isDuoDevice(this.attached.device)) {
      const display = await readActiveDuoDisplay(this.attached.device.udid)
      this.syncDuoDisplay(display)
      const point = this.point(x, y, unit)
      await duoTap(this.attached.device.udid, point.x, point.y, hold)
      return undefined
    }
    const point = this.point(x, y, unit)
    const helper = await this.ensureHid()
    if (!helper) return this.withServe((serve) => serve.tap(point.x, point.y, hold))
    const stream = this.touchStreamFor()
    if (stream.active) await stream.liftHeld()
    await stream.enqueue("down", point)
    if (hold && hold > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(hold, 10) * 1000))
    }
    await stream.enqueue("up", point)
    await stream.drain()
    return undefined
  }

  async tapTarget(target: TapTarget): Promise<unknown> {
    if (this.androidAttached) {
      if (!target.ref) {
        throw new Error("Android tap targets need a describe ref or x/y coordinates.")
      }
      return this.android!.tapTarget(target.ref)
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    if (target.ref) {
      if (!this.snapshotID) throw new Error("Run the describe action before tapping a ref.")
      if (this.snapshotBackend === "rust") {
        const rustAx = await this.readyRustAx()
        if (!rustAx) throw new Error("The Rust accessibility helper isn't ready.")
        try {
          const result = await rustAx.tapRef(
            this.snapshotID,
            target.ref,
            target.hold,
          )
          this.adoptCapture(result.capture, "rust")
          return result
        } catch (error) {
          if (error instanceof RustAxError && error.capture?.snapshotID) {
            this.snapshotID = error.capture.snapshotID
          }
          throw error
        }
      }
      const capture = await axeTapRef(udid, this.snapshotID, target.ref)
      this.adoptCapture(capture, "axe")
      return capture
    }
    const rustAx = await this.readyRustAx()
    if (rustAx) {
      try {
        const result = await rustAx.tapSelector(target, target.hold)
        this.adoptCapture(result.capture, "rust")
        return result
      } catch (error) {
        if (!rustAxFallbackEligible(error)) throw error
      }
    }
    const capture = await axeTapLabel(udid, {
      label: target.label,
      id: target.id,
      elementType: target.elementType,
    })
    this.adoptCapture(capture, "axe")
    return capture
  }

  async swipe(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    unit: "points" | "percent" = "points",
    duration?: number,
  ): Promise<unknown> {
    if (this.androidAttached) {
      await this.android!.swipe(startX, startY, endX, endY, unit, duration)
      return undefined
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (isDuoDevice(this.attached.device)) {
      const current = await readActiveDuoDisplay(this.attached.device.udid)
      this.syncDuoDisplay(current)
      const display = this.attached.display
      const point = (x: number, y: number) =>
        unit === "percent"
          ? { x: clamp(x, 0, 1) * display.width, y: clamp(y, 0, 1) * display.height }
          : { x: clamp(x, 0, display.width), y: clamp(y, 0, display.height) }
      const start = point(startX, startY)
      const end = point(endX, endY)
      await duoSwipe(
        this.attached.device.udid,
        start.x,
        start.y,
        end.x,
        end.y,
        duration,
      )
      return undefined
    }
    const display = this.attached.display
    const point = (x: number, y: number) =>
      unit === "percent"
        ? { x: clamp(x, 0, 1) * display.width, y: clamp(y, 0, 1) * display.height }
        : { x: clamp(x, 0, display.width), y: clamp(y, 0, display.height) }
    const start = point(startX, startY)
    const end = point(endX, endY)
    const result = await this.withOptionalHid((helper) =>
      helper.swipe(start.x, start.y, end.x, end.y, duration),
    )
    if (result) return result.value
    return this.withServe((serve) => serve.swipe(start.x, start.y, end.x, end.y, duration))
  }

  async type(text: string): Promise<void> {
    if (this.androidAttached) return this.android!.type(text)
    if (!this.attached) throw new Error("Attach a simulator first.")
    const rustAx = await this.readyRustAx()
    if (rustAx) {
      try {
        const result = await rustAx.type(
          text,
          this.snapshotBackend === "rust" ? this.snapshotID : undefined,
        )
        this.adoptCapture(result.capture, "rust")
        return
      } catch (error) {
        if (error instanceof RustAxError && error.capture?.snapshotID) {
          this.snapshotID = error.capture.snapshotID
        }
        if (!rustAxFallbackEligible(error)) throw error
      }
    }
    await axeType(this.attached.device.udid, text)
  }

  async button(
    button:
      | "home"
      | "lock"
      | "siri"
      | "side-button"
      | "apple-pay"
      | "volume-up"
      | "volume-down"
      | "back"
      | "recents",
  ): Promise<unknown> {
    if (this.androidAttached) {
      if (button === "volume-up") {
        await this.android!.key(24)
        return undefined
      }
      if (button === "volume-down") {
        await this.android!.key(25)
        return undefined
      }
      if (button !== "home" && button !== "back" && button !== "recents") {
        throw new Error(`Android emulators don't support the ${button} button.`)
      }
      await this.android!.button(button)
      return undefined
    }
    if (button === "back" || button === "recents") {
      throw new Error(`iOS Simulators don't support the ${button} button.`)
    }
    if (button === "volume-up" || button === "volume-down") {
      await this.withRequiredHid(
        (helper) => helper.volume(button === "volume-up" ? "up" : "down"),
        "Volume needs the native HID helper.",
      )
      return undefined
    }
    const result = await this.withOptionalHid((helper) => helper.button(button))
    if (result) return result.value
    return this.withServe((serve) => serve.button(button))
  }

  async key(keycode: number): Promise<unknown> {
    if (this.androidAttached) {
      await this.android!.key(keycode)
      return undefined
    }
    const result = await this.withOptionalHid((helper) => helper.key(keycode))
    if (result) return result.value
    return this.withServe((serve) => serve.key(keycode))
  }

  async rotate(direction: "left" | "right" = "right"): Promise<unknown> {
    if (this.androidAttached) {
      await this.android!.rotate(direction)
      this.notify()
      return this.state()
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const udid = this.attached.device.udid
    const current =
      this.iosTurns.get(udid) ?? turnsForDisplay(this.attached.display)
    const turns = nextTurns(current, direction)
    const rotated = await this.withOptionalHid((helper) =>
      helper.orientation(orientationNameForTurns(turns)),
    )
    if (!rotated) {
      await this.withServe((serve) => serve.rotate(direction))
    }
    this.iosTurns.set(udid, turns)
    this.attached.display = displayAtTurns(this.attached.display, turns)
    if (isDuoDevice(this.attached.device)) {
      const active = await readActiveDuoDisplay(udid).catch(() => undefined)
      if (active) this.syncDuoDisplay(active)
    }
    this.orientationGuardUntil = Date.now() + 3500
    this.notify()
    return this.state()
  }

  async openUrl(url: string): Promise<string> {
    if (this.androidAttached) {
      await this.android!.openUrl(url)
      return url
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    return openUrl(this.attached.device.udid, url)
  }

  private launched?: { bundleID: string; pid?: number; startedAt: number }
  private debuggerWait?: {
    bundleID: string
    udid: string
    pid?: number
    startedAt: number
    timer: NodeJS.Timeout
  }

  private rememberLaunch(bundleID: string, output: string): void {
    const pid = Number(/: (\d+)/.exec(output)?.[1])
    this.launched = {
      bundleID,
      ...(Number.isFinite(pid) && pid > 0 ? { pid } : {}),
      startedAt: Date.now(),
    }
  }

  async launch(
    bundleID: string,
    terminate = false,
    waitForDebugger = false,
  ): Promise<string> {
    if (this.androidAttached) {
      if (waitForDebugger) {
        throw new Error("wait_for_debugger is only available on iOS simulators.")
      }
      await this.android!.launch(bundleID)
      this.androidLaunchedPackage = bundleID
      return ""
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    this.clearDebuggerWait(true)
    const udid = this.attached.device.udid
    const output = await launchApp(udid, bundleID, {
      terminate,
      waitForDebugger,
    })
    this.rememberLaunch(bundleID, output)
    if (waitForDebugger) this.armDebuggerWait(bundleID, udid, output)
    return output
  }

  private armDebuggerWait(bundleID: string, udid: string, output: string): void {
    this.clearDebuggerWait(true)
    const pid = parseLaunchPid(output)
    if (pid === undefined) {
      void runCommand("xcrun", ["simctl", "terminate", udid, bundleID]).catch(
        () => undefined,
      )
      throw new Error(
        `${bundleID} was launched waiting for a debugger, but simctl did not report its pid, so it was terminated.`,
      )
    }
    const timeoutMs = this.options.debuggerWaitMs ?? 90_000
    const timer = setTimeout(() => {
      if (this.debuggerWait?.timer !== timer) return
      this.debuggerWait = undefined
      void runCommand("xcrun", ["simctl", "terminate", udid, bundleID])
        .catch(() => undefined)
        .then(() => {
          const seconds = Math.round(timeoutMs / 1000)
          this.error =
            `${bundleID} was terminated after waiting ${seconds} second${seconds === 1 ? "" : "s"} for a debugger.`
          this.notify()
        })
    }, timeoutMs)
    timer.unref?.()
    this.debuggerWait = {
      bundleID,
      udid,
      pid,
      startedAt: Date.now(),
      timer,
    }
  }

  private clearDebuggerWait(terminate = false): void {
    const wait = this.debuggerWait
    if (!wait) return
    clearTimeout(wait.timer)
    this.debuggerWait = undefined
    if (terminate) {
      void runCommand("xcrun", ["simctl", "terminate", wait.udid, wait.bundleID]).catch(
        () => undefined,
      )
    }
  }

  /** Called by ios_debugger after lldb attaches to a held launch. */
  debuggerAttached(pid?: number): boolean {
    const wait = this.debuggerWait
    if (!wait) return false
    if (pid !== undefined && wait.pid !== undefined && pid !== wait.pid) {
      return false
    }
    clearTimeout(wait.timer)
    this.debuggerWait = undefined
    return true
  }

  debuggerWaitState(): { bundleID: string; pid?: number; elapsedMs: number } | undefined {
    if (!this.debuggerWait) return undefined
    return {
      bundleID: this.debuggerWait.bundleID,
      ...(this.debuggerWait.pid === undefined
        ? {}
        : { pid: this.debuggerWait.pid }),
      elapsedMs: Date.now() - this.debuggerWait.startedAt,
    }
  }

  async launchApp(options: {
    path?: string
    bundleID?: string
    terminate?: boolean
    udid?: string
    waitForDebugger?: boolean
  }): Promise<{
    bundleID: string
    output: string
    installed: boolean
    waitingForDebugger?: boolean
  }> {
    if (this.androidAttached) {
      if (options.waitForDebugger) {
        throw new Error("wait_for_debugger is only available on iOS simulators.")
      }
      if (!options.bundleID) {
        throw new Error("Android launches need a package name.")
      }
      await this.android!.launch(options.bundleID)
      this.androidLaunchedPackage = options.bundleID
      return { bundleID: options.bundleID, output: "", installed: false }
    }
    if (
      !this.attached ||
      (options.udid !== undefined && this.attached.device.udid !== options.udid)
    ) {
      await this.attach({
        kind: "ios",
        ...(options.udid ? { id: options.udid } : {}),
        boot: true,
      })
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (options.path) {
      this.clearDebuggerWait(true)
      const udid = this.attached.device.udid
      const result = await installAndLaunch(
        udid,
        options.path,
        options.bundleID,
        options.terminate !== false,
        options.waitForDebugger === true,
      )
      this.rememberLaunch(result.bundleID, result.output)
      if (options.waitForDebugger) {
        this.armDebuggerWait(result.bundleID, udid, result.output)
      }
      return {
        ...result,
        installed: true,
        ...(options.waitForDebugger ? { waitingForDebugger: true } : {}),
      }
    }
    if (!options.bundleID) {
      throw new Error("launch needs a bundleID or an absolute path to a built .app.")
    }
    const output = await this.launch(
      options.bundleID,
      options.terminate ?? options.waitForDebugger === true,
      options.waitForDebugger === true,
    )
    return {
      bundleID: options.bundleID,
      output,
      installed: false,
      ...(options.waitForDebugger ? { waitingForDebugger: true } : {}),
    }
  }

  private buildOptions(options: {
    projectPath?: string
    workspacePath?: string
    scheme: string
    configuration?: string
    device?: string
  }): {
    projectPath?: string
    workspacePath?: string
    scheme: string
    configuration?: string
    udid?: string
    device?: string
    derivedDataPath: string
  } {
    const container = options.projectPath ?? options.workspacePath
    if (!container) {
      throw new Error("build needs exactly one of projectPath or workspacePath.")
    }
    const deviceIsUDID =
      options.device !== undefined &&
      /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(options.device)
    const udid = deviceIsUDID
      ? options.device
      : options.device
        ? undefined
        : this.attached?.device.udid
    const device =
      options.device && !deviceIsUDID ? options.device : undefined
    const key = `${basename(container).replace(/\.(xcodeproj|xcworkspace)$/i, "")}-${options.scheme}`
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .slice(0, 120)
    const derivedDataPath = join(this.directory, "build", key)
    return {
      ...(options.projectPath ? { projectPath: options.projectPath } : {}),
      ...(options.workspacePath ? { workspacePath: options.workspacePath } : {}),
      scheme: options.scheme,
      ...(options.configuration ? { configuration: options.configuration } : {}),
      ...(udid ? { udid } : {}),
      ...(device ? { device } : {}),
      derivedDataPath,
    }
  }

  async build(options: {
    projectPath?: string
    workspacePath?: string
    scheme: string
    configuration?: string
    device?: string
  }): Promise<{ appPath: string; bundleID?: string; output: string }> {
    const buildOptions = this.buildOptions(options)
    await mkdir(buildOptions.derivedDataPath, { recursive: true })
    const result = await buildApp(buildOptions)
    return {
      appPath: result.appPath,
      ...(result.bundleID ? { bundleID: result.bundleID } : {}),
      output: result.output,
    }
  }

  async previewsPage(options: { folder?: string; first?: string } = {}): Promise<{
    path?: string
    folder: string
    count: number
  }> {
    return writePreviewsPage({
      folder: options.folder ?? join(this.directory, "previews"),
      ...(options.first ? { first: options.first } : {}),
    })
  }

  async startBuild(options: {
    projectPath?: string
    workspacePath?: string
    scheme: string
    configuration?: string
    device?: string
  }): Promise<string> {
    if (!this.builds) {
      this.builds = new BuildManager({
        directory: join(this.directory, "builds"),
      })
    }
    return this.builds.start(this.buildOptions(options))
  }

  async buildStatus(id: string, waitMs = 20_000) {
    if (!this.builds) {
      this.builds = new BuildManager({
        directory: join(this.directory, "builds"),
      })
    }
    return this.builds.status(id, waitMs)
  }

  async logs(options: {
    bundleID?: string
    tail?: number
    since?: string
    level?: "debug" | "info" | "default" | "error" | "fault"
    filter?: string
  } = {}): Promise<string> {
    if (this.androidAttached) {
      const result = await this.android!.logs({
        ...(options.tail === undefined ? {} : { tail: options.tail }),
        ...(options.since === undefined ? {} : { since: options.since }),
        ...(options.level === undefined ? {} : { level: options.level }),
        ...(options.filter === undefined ? {} : { filter: options.filter }),
        ...(options.bundleID || this.androidLaunchedPackage
          ? { bundleID: options.bundleID ?? this.androidLaunchedPackage }
          : {}),
      })
      return result.text
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const bundleID = options.bundleID ?? this.launched?.bundleID
    if (!bundleID) {
      throw new Error("logs needs a bundleID or an app launched by this session.")
    }
    const launched =
      this.launched?.bundleID === bundleID ? this.launched : undefined
    const since =
      options.since ??
      (launched
        ? new Date(launched.startedAt - 1000).toISOString()
        : undefined)
    return readAppLogs({
      udid: this.attached.device.udid,
      bundleID,
      ...(launched?.pid !== undefined ? { pid: launched.pid } : {}),
      ...(options.tail === undefined ? {} : { tail: options.tail }),
      ...(since === undefined ? {} : { since }),
      ...(options.level === undefined ? {} : { level: options.level }),
      ...(options.filter === undefined ? {} : { filter: options.filter }),
    })
  }

  async install(path: string): Promise<string> {
    if (this.androidAttached) {
      await this.android!.install(path)
      return ""
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    return installApp(this.attached.device.udid, path)
  }

  private async resolveSaveDirectory(): Promise<string> {
    if (this.options.saveDirectory) return this.options.saveDirectory()
    const desktop = join(homedir(), "Desktop")
    try {
      await access(desktop)
      return desktop
    } catch {
      return this.directory
    }
  }

  private openInPreview(path: string): void {
    const child = spawn("open", ["-a", "Preview", path], {
      stdio: "ignore",
      detached: true,
    })
    child.on("error", () => undefined)
    child.unref()
  }

  private async saveScreenshotPng(
    png: string,
    open: boolean,
  ): Promise<{ path: string }> {
    const buffer = Buffer.from(png, "base64")
    if (
      buffer.length < 8 ||
      buffer.readUInt32BE(0) !== 0x89504e47 ||
      buffer.readUInt32BE(4) !== 0x0d0a1a0a
    ) {
      throw new Error("The edited screenshot is not a PNG.")
    }
    const android = this.androidAttached
    const name = android
      ? this.android?.state().attached?.name ?? "emulator"
      : this.attached?.device.name
    if (!android && !this.attached) throw new Error("Attach a simulator first.")
    const directory = await this.resolveSaveDirectory()
    const path = join(
      directory,
      `${android ? "android-emulator" : "ios-simulator"}-${safeName(name ?? "simulator")}-${fileStamp()}.png`,
    )
    await writeFile(path, buffer)
    if (open) this.openInPreview(path)
    return { path }
  }

  async saveScreenshot(open: boolean, png?: string): Promise<{ path: string }> {
    if (png) return this.saveScreenshotPng(png, open)
    if (this.androidAttached) {
      const shot = await this.androidFrame()
      const directory = await this.resolveSaveDirectory()
      const name = this.android?.state().attached?.name ?? "emulator"
      const path = join(
        directory,
        `android-emulator-${safeName(name)}-${fileStamp()}.png`,
      )
      await writeFile(path, Buffer.from(shot.png, "base64"))
      if (open) this.openInPreview(path)
      return { path }
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    const shot = await this.capture()
    const directory = await this.resolveSaveDirectory()
    const path = join(
      directory,
      `ios-simulator-${safeName(this.attached.device.name)}-${fileStamp()}.png`,
    )
    await copyFile(shot.path, path)

    if (open) this.openInPreview(path)

    return { path }
  }

  async startRecording(): Promise<SimulatorState> {
    if (this.androidAttached) {
      throw new Error("Recording isn't supported on Android emulators.")
    }
    if (!this.attached) throw new Error("Attach a simulator first.")
    if (this.recorder) return this.state()
    if (!this.axe.installed) {
      throw new Error(this.axe.error ?? "AXe isn't installed. Run: brew install cameroncooke/axe/axe")
    }

    const directory = await this.resolveSaveDirectory()
    const path = join(
      directory,
      `ios-simulator-${safeName(this.attached.device.name)}-${fileStamp()}.mp4`,
    )
    const child = spawn("axe", recordVideoArgs(this.attached.device.udid, path), {
      stdio: ["ignore", "ignore", "pipe"],
    })
    const recorder = { child, path, stopping: false }
    let stderr = ""
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000)
    })
    child.on("error", (error) => {
      if (this.recorder !== recorder) return
      this.recorder = undefined
      this.error = message(error)
      this.notify()
    })
    child.on("close", (code) => {
      if (this.recorder !== recorder) return
      this.recorder = undefined
      if (!recorder.stopping && code !== 0) {
        this.error = stderr.trim() || `Recording exited with ${code ?? "no code"}.`
      }
      this.notify()
    })

    this.recorder = recorder
    this.notify()
    return this.state()
  }

  async stopRecording(): Promise<{ path: string }> {
    if (this.androidAttached) {
      throw new Error("Recording isn't supported on Android emulators.")
    }
    const recorder = this.recorder
    if (!recorder) throw new Error("No recording is running.")
    recorder.stopping = true
    this.recorder = undefined

    await new Promise<void>((resolve) => {
      let finished = false
      const finish = () => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(() => {
        recorder.child.kill("SIGKILL")
        finish()
      }, 5000)
      recorder.child.once("close", finish)
      recorder.child.kill("SIGINT")
    })

    this.notify()
    return { path: recorder.path }
  }

  async addSimulator(): Promise<SimulatorState> {
    const child = spawn("open", ["-a", "Simulator"], {
      stdio: "ignore",
      detached: true,
    })
    child.on("error", () => undefined)
    child.unref()
    return this.state()
  }

  async refreshAxe(): Promise<SimulatorAxe> {
    this.axe = await axeStatus()
    this.notify()
    return this.axeState()
  }
}
