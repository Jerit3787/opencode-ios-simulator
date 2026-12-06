import { spawn as nodeSpawn } from "node:child_process"
import { createServer } from "node:net"
import { EmulatorClient } from "./grpc"
import { startNativeScrcpy, nativeScrcpyBinary } from "./native-scrcpy"
import { startScrcpy, type ScrcpyOptions } from "./scrcpy"
import { startScreenrecord, type ScreenrecordOptions } from "./screenrecord"
import {
  nextAndroidRotation,
  orientAndroidDisplay,
  type AndroidRotation,
} from "./rotation"
import { scrcpyServerPath as resolveScrcpyServerPath } from "./video-assets"
import type { AndroidLogEntry, AndroidLogFilter } from "./logs"
import { spawnVideo, type VideoSpawn } from "./video-child"
import {
  findDiscovery as findDiscoveryFile,
  runningDiscoveryDirs,
} from "./discovery"
import type {
  AndroidAvd,
  AndroidAvdCreateOptions,
  AndroidBackend,
  AndroidDeviceProfile,
  AndroidDisplay,
  AndroidDiscovery,
  AndroidImage,
  AndroidInput,
  AndroidPhase,
  AndroidRunning,
  AndroidScreenshot,
  AndroidSession,
  AndroidToolsStatus,
  AndroidVideoOptions,
  AndroidVideoSource,
} from "./types"

const GPUS = ["host", "auto", "swiftshader_indirect"] as const
const DISCOVERY_TIMEOUT_MS = 30_000
const BOOT_TIMEOUT_MS = 120_000
const LAUNCH_BUDGET_MS = 180_000
const POLL_MS = 250

export class BootCancelled extends Error {
  constructor() {
    super("Boot cancelled")
    this.name = "BootCancelled"
  }
}

export type RuntimeTools = {
  adbPath: string
  emulatorPath: string
  status(): Promise<AndroidToolsStatus>
  listAvds(): Promise<AndroidAvd[]>
  listRunning(): Promise<AndroidRunning[]>
  display(serial: string, signal?: AbortSignal): Promise<AndroidDisplay>
  bootCompleted(serial: string, signal?: AbortSignal): Promise<boolean>
  shutdown(serial: string): Promise<void>
  listSystemImages?(): Promise<string[]>
  listDeviceProfiles?(): Promise<AndroidDeviceProfile[]>
  createAvd?(options: AndroidAvdCreateOptions): Promise<void>
  deleteAvd?(name: string): Promise<void>
  renameAvd?(name: string, newName: string): Promise<void>
  wipeAvd?(name: string): Promise<void>
  install(serial: string, path: string): Promise<void>
  launch(serial: string, packageName: string): Promise<void>
  openUrl(serial: string, url: string): Promise<void>
  typeText(serial: string, text: string): Promise<void>
  button(serial: string, name: "home" | "back" | "recents"): Promise<void>
  key(serial: string, keycode: number): Promise<void>
  keyCombo?(
    serial: string,
    modifiers: number[],
    keycode: number,
  ): Promise<void>
  appearance?(serial: string): Promise<"light" | "dark" | "unknown">
  setAppearance?(serial: string, mode: "light" | "dark"): Promise<void>
  setSoftwareKeyboard?(serial: string, visible: boolean): Promise<void>
  airplaneMode?(serial: string, enabled: boolean): Promise<void>
  touchPath?(
    serial: string,
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void>
  rotation(serial: string, signal?: AbortSignal): Promise<AndroidRotation>
  setRotation(serial: string, rotation: AndroidRotation): Promise<void>
  dumpUi(serial: string): Promise<string>
  logs?(
    serial: string,
    options?: AndroidLogFilter & { bundleID?: string },
  ): Promise<{ entries: AndroidLogEntry[]; text: string; pid?: number }>
  crashReport?(
    serial: string,
    options?: { bundleID?: string },
  ): Promise<string | undefined>
  runAdb(
    args: string[],
    options?: { timeoutMs?: number },
  ): Promise<import("./adb").CommandResult>
}

export type RuntimeClient = {
  streamScreens(
    options: { width: number; height: number },
    onFrame: (image: AndroidImage) => void,
    onError: (error: Error) => void,
  ): () => void
  getScreenshot(options?: { width?: number; height?: number }): Promise<AndroidImage>
  openInput(): AndroidInput
  getClipboard(): Promise<string>
  setClipboard(text: string): Promise<void>
  connected?(): boolean
  close(): void
}

export type RuntimeProcess = {
  pid?: number
  exitCode: number | null
  failure?: Error
  once(event: "exit", listener: (code: number | null) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}

export type AndroidRuntimeOptions = {
  tools: RuntimeTools
  spawn?: (
    command: string,
    args: string[],
    options: { stdio: "ignore" },
  ) => RuntimeProcess
  client?: (discovery: AndroidDiscovery) => RuntimeClient
  discoveryDirs?: string[]
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  now?: () => number
  findDiscovery?: (
    dirs: string[],
    input: { serial: string; avd?: string },
  ) => Promise<AndroidDiscovery | undefined>
  ports?: () => Promise<{ adb: number; grpc: number }>
  scrcpy?: (options: ScrcpyOptions) => Promise<AndroidVideoSource>
  nativeScrcpy?: (options: ScrcpyOptions) => Promise<AndroidVideoSource>
  screenrecord?: (options: ScreenrecordOptions) => AndroidVideoSource
  scrcpyServerPath?: string
  spawnVideo?: VideoSpawn
}

function cancelled(): BootCancelled {
  return new BootCancelled()
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelled())
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort)
      resolve()
    }, ms)
    const abort = () => {
      clearTimeout(timer)
      reject(cancelled())
    }
    signal?.addEventListener("abort", abort, { once: true })
  })
}

export async function launchWithGpuFallback<T>(
  gpus: readonly string[],
  attempt: (gpu: string) => Promise<T>,
): Promise<T> {
  let last: unknown
  for (const gpu of gpus) {
    try {
      return await attempt(gpu)
    } catch (error) {
      if (error instanceof BootCancelled) throw error
      last = error
    }
  }
  throw last instanceof Error ? last : new Error(String(last ?? "No GPU option worked."))
}

export async function findFreePort(start: number, step: number): Promise<number> {
  const first = Math.max(1, Math.round(start))
  for (let port = first; port < first + step * 200; port += step) {
    if (port > 65_535) break
    if (await portAvailable(port)) return port
  }
  throw new Error("No free local port is available.")
}

/**
 * An emulator console port is always paired with an adb port one higher, so
 * both must be free before launching with `-port`.
 */
export async function findFreeAdbPort(
  start = 5554,
  available: (port: number) => Promise<boolean> = portAvailable,
): Promise<number> {
  const first = Math.max(1, Math.round(start))
  const even = first % 2 === 0 ? first : first + 1
  for (let port = even; port < 65_535; port += 2) {
    if ((await available(port)) && (await available(port + 1))) return port
  }
  throw new Error("No free local port is available.")
}

function portAvailable(port: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const server = createServer()
    server.unref()
    server.once("error", () => resolve(false))
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true))
    })
  })
}

type EmulatorLaunch = {
  gpu: string
  headless: boolean
  coldBoot: boolean
}

function emulatorArgs(
  avd: string,
  adbPort: number,
  grpcPort: number,
  launch: EmulatorLaunch,
): string[] {
  const args = [
    "-avd",
    avd,
    "-no-boot-anim",
    "-no-audio",
    "-gpu",
    launch.gpu,
    "-port",
    String(adbPort),
    "-grpc",
    String(grpcPort),
    "-grpc-use-token",
  ]
  if (launch.headless) args.push("-no-window")
  if (launch.coldBoot) args.push("-no-snapshot")
  return args
}

const defaultSpawn: NonNullable<AndroidRuntimeOptions["spawn"]> = (
  command,
  args,
) => {
  const child = nodeSpawn(command, args, { stdio: "ignore", detached: true })
  const process = child as unknown as RuntimeProcess
  child.on("error", (error) => {
    process.failure = error
  })
  child.unref()
  return process
}

export class AndroidRuntime implements AndroidBackend {
  private readonly tools: RuntimeTools
  private readonly spawn: NonNullable<AndroidRuntimeOptions["spawn"]>
  private readonly createClient: (discovery: AndroidDiscovery) => RuntimeClient
  private readonly discoveryDirs: string[]
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>
  private readonly now: () => number
  private readonly find: (
    dirs: string[],
    input: { serial: string; avd?: string },
  ) => Promise<AndroidDiscovery | undefined>
  private readonly choosePorts: () => Promise<{ adb: number; grpc: number }>
  private readonly createScrcpy: (options: ScrcpyOptions) => Promise<AndroidVideoSource>
  private readonly nativeScrcpy?: (options: ScrcpyOptions) => Promise<AndroidVideoSource>
  private readonly createScreenrecord: (options: ScreenrecordOptions) => AndroidVideoSource
  private readonly scrcpyPath: string
  private readonly spawnVideoProcess: VideoSpawn
  private connection?: { serial: string; client: RuntimeClient }
  private readonly sessions = new Map<string, AndroidSession>()
  private launchAbort?: { signal: AbortSignal; listener: () => void }

  constructor(options: AndroidRuntimeOptions) {
    this.tools = options.tools
    this.spawn = options.spawn ?? defaultSpawn
    this.createClient = options.client ?? ((discovery) => new EmulatorClient(discovery))
    this.discoveryDirs = options.discoveryDirs ?? runningDiscoveryDirs()
    this.sleep = options.sleep ?? sleepWithAbort
    this.now = options.now ?? Date.now
    this.find = options.findDiscovery ?? findDiscoveryFile
    this.choosePorts =
      options.ports ??
      (async () => ({
        adb: await findFreeAdbPort(5554),
        grpc: await findFreePort(8554, 1),
      }))
    this.createScrcpy = options.scrcpy ?? startScrcpy
    this.nativeScrcpy =
      options.nativeScrcpy ?? (nativeScrcpyBinary() ? startNativeScrcpy : undefined)
    this.createScreenrecord = options.screenrecord ?? startScreenrecord
    this.scrcpyPath = options.scrcpyServerPath ?? resolveScrcpyServerPath()
    this.spawnVideoProcess = options.spawnVideo ?? spawnVideo
  }

  status(): Promise<AndroidToolsStatus> {
    return this.tools.status()
  }

  systemImages(): Promise<string[]> {
    if (!this.tools.listSystemImages) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.listSystemImages()
  }

  deviceProfiles(): Promise<AndroidDeviceProfile[]> {
    if (!this.tools.listDeviceProfiles) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.listDeviceProfiles()
  }

  createAvd(options: AndroidAvdCreateOptions): Promise<void> {
    if (!this.tools.createAvd) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.createAvd(options)
  }

  deleteAvd(name: string): Promise<void> {
    if (!this.tools.deleteAvd) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.deleteAvd(name)
  }

  renameAvd(name: string, newName: string): Promise<void> {
    if (!this.tools.renameAvd) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.renameAvd(name, newName)
  }

  wipeAvd(name: string): Promise<void> {
    if (!this.tools.wipeAvd) {
      return Promise.reject(
        new Error("The Android SDK command-line tools are not available."),
      )
    }
    return this.tools.wipeAvd(name)
  }

  async list(): Promise<AndroidAvd[]> {
    const [avds, running] = await Promise.all([
      this.tools.listAvds(),
      this.tools.listRunning(),
    ])
    const merged = avds.map((avd) => {
      const match = running.find(
        (candidate) => candidate.avd === avd.name || candidate.serial === avd.name,
      )
      if (!match) return { ...avd, state: "Stopped", booted: false }
      return {
        ...avd,
        serial: match.serial,
        state: match.state === "device" ? "Running" : match.state,
        booted: match.state === "device",
      }
    })
    for (const live of running) {
      if (!live.avd) continue
      if (merged.some((avd) => avd.name === live.avd)) continue
      merged.push({
        name: live.avd,
        serial: live.serial,
        state: live.state === "device" ? "Running" : live.state,
        booted: live.state === "device",
      })
    }
    return merged
  }

  async attach(options: {
    id: string
    boot: boolean
    signal: AbortSignal
    progress?: (phase: AndroidPhase) => void
    avd?: AndroidAvd
  }): Promise<AndroidSession> {
    let avd = options.avd
    if (!avd || avd.name !== options.id) {
      avd = (await this.tools.listAvds()).find(
        (candidate) => candidate.name === options.id,
      )
    }
    if (!avd) throw new Error(`Unknown Android AVD "${options.id}".`)

    const running = await this.tools.listRunning()
    const live = running.find(
      (candidate) =>
        (candidate.avd === avd.name || candidate.serial === avd.name) &&
        candidate.state === "device",
    )
    if (live) {
      const found = await this.find(this.discoveryDirs, {
        serial: live.serial,
        avd: avd.name,
      })
      if (!found) {
        throw new Error(
          "Restart this emulator from the pane to enable mirroring.",
        )
      }
      options.progress?.("booting")
      await this.waitForBoot(live.serial, options.signal)
      if (options.signal.aborted) throw cancelled()
      options.progress?.("connecting")
      const display = await this.tools.display(live.serial, options.signal)
      return this.connect(avd, live.serial, display, found)
    }
    if (!options.boot) {
      throw new Error(`${avd.name} is not running. Attach with boot enabled to start it.`)
    }

    const startedAt = this.now()
    const budgetDeadline = startedAt + LAUNCH_BUDGET_MS
    let launched: RuntimeProcess | undefined
    let launchedAbort: (() => void) | undefined
    options.progress?.("launching")

    try {
      const attempt = async (mode: EmulatorLaunch) => {
        if (options.signal.aborted) throw cancelled()
        if (this.now() >= budgetDeadline) {
          throw new Error("Android emulator launch timed out.")
        }
        const ports = await this.choosePorts()
        const serial = `emulator-${ports.adb}`
        const grpcPort = ports.grpc === ports.adb ? ports.grpc + 1 : ports.grpc
        const process = this.spawn(
          this.tools.emulatorPath,
          emulatorArgs(avd.name, ports.adb, grpcPort, mode),
          { stdio: "ignore" },
        )
        launched = process
        try {
          const discovery = await this.waitForDiscovery(
            serial,
            avd.name,
            options.signal,
            process,
            DISCOVERY_TIMEOUT_MS,
            budgetDeadline,
          )
          return { discovery, serial }
        } catch (error) {
          try {
            process.kill("SIGKILL")
          } catch {
            // Already gone.
          }
          if (options.signal.aborted) throw cancelled()
          throw error
        }
      }

      let result: Awaited<ReturnType<typeof attempt>>
      try {
        result = await launchWithGpuFallback(GPUS, (gpu) =>
          attempt({ gpu, headless: true, coldBoot: false }),
        )
      } catch (primaryError) {
        if (options.signal.aborted || primaryError instanceof BootCancelled) {
          throw primaryError
        }
        // Some AVD/GPU combinations crash headless. A cold, windowed launch
        // with the AVD's own GPU mode matches what works when started by hand.
        result = await launchWithGpuFallback(["auto", "host"], (gpu) =>
          attempt({ gpu, headless: false, coldBoot: true }),
        )
      }
      if (options.signal.aborted) throw cancelled()

      options.progress?.("booting")
      await this.waitForBoot(
        result.serial,
        options.signal,
        launched,
        budgetDeadline,
      )
      if (options.signal.aborted) throw cancelled()

      options.progress?.("connecting")
      const display = await this.tools.display(result.serial, options.signal)
      const process = launched
      if (process) {
        launchedAbort = () => {
          try {
            process.kill("SIGKILL")
          } catch {
            // Already gone.
          }
        }
        options.signal.addEventListener("abort", launchedAbort, { once: true })
        this.clearLaunchAbort()
        this.launchAbort = { signal: options.signal, listener: launchedAbort }
      }
      return this.connect(avd, result.serial, display, result.discovery)
    } catch (error) {
      if (launchedAbort) {
        options.signal.removeEventListener("abort", launchedAbort)
        launchedAbort = undefined
      }
      if (options.signal.aborted || error instanceof BootCancelled) {
        try {
          launched?.kill("SIGKILL")
        } catch {
          // Already gone.
        }
        this.clearLaunchAbort()
        throw cancelled()
      }
      throw error
    }
  }

  async detach(session: AndroidSession): Promise<void> {
    this.sessions.delete(session.serial)
    this.clearLaunchAbort()
    this.closeClient(session.serial)
  }

  async shutdown(id?: string): Promise<void> {
    const attached = [...this.sessions.values()].find(
      (session) => !id || session.avd === id || session.serial === id,
    )
    if (attached) {
      await this.tools.shutdown(attached.serial)
      this.sessions.delete(attached.serial)
      this.clearLaunchAbort()
      this.closeClient(attached.serial)
      return
    }

    const running = await this.tools.listRunning()
    const target =
      running.find(
        (candidate) =>
          (candidate.avd === id || candidate.serial === id) &&
          candidate.state === "device",
      ) ?? (id ? undefined : running.find((candidate) => candidate.state === "device"))
    if (!target) {
      if (id) throw new Error(`No running Android emulator matches "${id}".`)
      return
    }
    await this.tools.shutdown(target.serial)
    this.closeClient(target.serial)
  }

  async startVideo(
    session: AndroidSession,
    kind: "scrcpy" | "screenrecord",
    options: AndroidVideoOptions,
  ): Promise<AndroidVideoSource> {
    const width = Math.round(options.width)
    if (kind === "scrcpy") {
      const scrcpyOptions: ScrcpyOptions = {
        ...options,
        width,
        display: session.display,
        adbPath: this.tools.adbPath,
        serial: session.serial,
        serverPath: this.scrcpyPath,
        run: (_command, args, runOptions) =>
          this.tools.runAdb(
            args,
            runOptions?.timeoutMs !== undefined
              ? { timeoutMs: runOptions.timeoutMs }
              : undefined,
          ),
        spawn: this.spawnVideoProcess,
      }
      if (this.nativeScrcpy) {
        try {
          return await this.nativeScrcpy(scrcpyOptions)
        } catch {
          // The Rust sidecar is a canary. Fall back to the Java server path
          // rather than skipping straight to screenrecord.
        }
      }
      return this.createScrcpy(scrcpyOptions)
    }
    return this.createScreenrecord({
      ...options,
      width,
      display: session.display,
      adbPath: this.tools.adbPath,
      serial: session.serial,
      spawn: this.spawnVideoProcess,
    })
  }

  frames(
    session: AndroidSession,
    options: {
      width: number
      onFrame: (png: Buffer) => void
      onError: (error: Error) => void
    },
  ): () => void {
    const client = this.clientFor(session)
    const height = Math.max(
      1,
      Math.round((options.width * session.display.height) / session.display.width),
    )
    return client.streamScreens(
      { width: options.width, height },
      (image) => options.onFrame(image.png),
      options.onError,
    )
  }

  async screenshot(
    session: AndroidSession,
    options: { width?: number } = {},
  ): Promise<AndroidScreenshot> {
    const client = this.clientFor(session)
    const width = options.width ?? session.display.width
    const height = Math.max(
      1,
      Math.round((width * session.display.height) / session.display.width),
    )
    const image = await client.getScreenshot({ width, height })
    return {
      png: image.png,
      width: session.display.width,
      height: session.display.height,
      pixelWidth: image.width,
      pixelHeight: image.height,
      scale: session.display.density / 160,
    }
  }

  input(session: AndroidSession): AndroidInput {
    return this.clientFor(session).openInput()
  }

  typeText(session: AndroidSession, text: string): Promise<void> {
    return this.tools.typeText(session.serial, text)
  }

  button(
    session: AndroidSession,
    name: "home" | "back" | "recents",
  ): Promise<void> {
    return this.tools.button(session.serial, name)
  }

  key(session: AndroidSession, keycode: number): Promise<void> {
    return this.tools.key(session.serial, keycode)
  }

  getClipboard(session: AndroidSession): Promise<string> {
    return this.clientFor(session).getClipboard()
  }

  setClipboard(session: AndroidSession, text: string): Promise<void> {
    return this.clientFor(session).setClipboard(text)
  }

  appearance(session: AndroidSession): Promise<"light" | "dark" | "unknown"> {
    if (!this.tools.appearance) return Promise.resolve("unknown")
    return this.tools.appearance(session.serial)
  }

  setAppearance(
    session: AndroidSession,
    mode: "light" | "dark",
  ): Promise<void> {
    if (!this.tools.setAppearance) {
      return Promise.reject(new Error("This Android runtime can't change appearance."))
    }
    return this.tools.setAppearance(session.serial, mode)
  }

  setSoftwareKeyboard(session: AndroidSession, visible: boolean): Promise<void> {
    if (!this.tools.setSoftwareKeyboard) {
      return Promise.reject(new Error("This Android runtime can't change the keyboard."))
    }
    return this.tools.setSoftwareKeyboard(session.serial, visible)
  }

  airplaneMode(session: AndroidSession, enabled: boolean): Promise<void> {
    if (!this.tools.airplaneMode) {
      return Promise.reject(new Error("This Android runtime can't change airplane mode."))
    }
    return this.tools.airplaneMode(session.serial, enabled)
  }

  touchPath(
    session: AndroidSession,
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void> {
    if (!this.tools.touchPath) {
      return Promise.reject(new Error("This Android runtime can't send touch paths."))
    }
    return this.tools.touchPath(session.serial, points)
  }

  keyCombo(
    session: AndroidSession,
    modifiers: number[],
    keycode: number,
  ): Promise<void> {
    if (!this.tools.keyCombo) {
      return Promise.reject(
        new Error("This Android runtime can't send key combinations."),
      )
    }
    return this.tools.keyCombo(session.serial, modifiers, keycode)
  }

  dumpUi(session: AndroidSession): Promise<string> {
    return this.tools.dumpUi(session.serial)
  }

  logs(
    session: AndroidSession,
    options: AndroidLogFilter & { bundleID?: string } = {},
  ): Promise<{ entries: AndroidLogEntry[]; text: string; pid?: number }> {
    if (!this.tools.logs) {
      return Promise.reject(new Error("Android logcat is not available."))
    }
    return this.tools.logs(session.serial, options)
  }

  crashReport(
    session: AndroidSession,
    options: { bundleID?: string } = {},
  ): Promise<string | undefined> {
    if (!this.tools.crashReport) {
      return Promise.reject(new Error("Android crash reports are not available."))
    }
    return this.tools.crashReport(session.serial, options)
  }

  async rotate(
    session: AndroidSession,
    direction: "left" | "right",
  ): Promise<AndroidDisplay> {
    const current = await this.tools.rotation(session.serial)
    const next = nextAndroidRotation(current, direction)
    await this.tools.setRotation(session.serial, next)
    await this.sleep(350)
    const display = await this.tools.display(session.serial)
    return orientAndroidDisplay(display, next)
  }

  openUrl(session: AndroidSession, url: string): Promise<void> {
    return this.tools.openUrl(session.serial, url)
  }

  launch(session: AndroidSession, packageName: string): Promise<void> {
    return this.tools.launch(session.serial, packageName)
  }

  install(session: AndroidSession, path: string): Promise<void> {
    return this.tools.install(session.serial, path)
  }

  connected(session: AndroidSession): boolean {
    if (this.connection?.serial !== session.serial) return false
    return this.connection.client.connected?.() ?? true
  }

  private connect(
    avd: AndroidAvd,
    serial: string,
    display: AndroidDisplay,
    discovery: AndroidDiscovery,
  ): AndroidSession {
    this.closeClient()
    this.sessions.clear()
    const client = this.createClient(discovery)
    this.connection = { serial, client }
    const session = { avd: avd.name, serial, display, discovery }
    this.sessions.set(serial, session)
    return session
  }

  private clientFor(session: AndroidSession): RuntimeClient {
    if (this.connection?.serial === session.serial) return this.connection.client
    this.closeClient()
    const client = this.createClient(session.discovery)
    this.connection = { serial: session.serial, client }
    return client
  }

  private closeClient(serial?: string): void {
    if (!this.connection) return
    if (serial && this.connection.serial !== serial) return
    try {
      this.connection.client.close()
    } catch {
      // Already closed.
    }
    this.connection = undefined
  }

  private clearLaunchAbort(): void {
    if (!this.launchAbort) return
    this.launchAbort.signal.removeEventListener("abort", this.launchAbort.listener)
    this.launchAbort = undefined
  }

  private async waitForDiscovery(
    serial: string,
    avd: string,
    signal: AbortSignal,
    process: RuntimeProcess,
    timeoutMs: number,
    budgetDeadline?: number,
  ): Promise<AndroidDiscovery> {
    const deadline =
      budgetDeadline === undefined
        ? this.now() + timeoutMs
        : Math.min(this.now() + timeoutMs, budgetDeadline)
    while (this.now() < deadline) {
      if (signal.aborted) throw cancelled()
      if (process.failure) throw process.failure
      if (process.exitCode !== null) {
        throw new Error("The emulator exited before gRPC was ready.")
      }
      const found = await this.find(this.discoveryDirs, { serial, avd })
      if (found) return found
      await this.sleep(POLL_MS, signal)
    }
    if (budgetDeadline !== undefined && this.now() >= budgetDeadline) {
      throw new Error("Android emulator launch timed out.")
    }
    throw new Error("Timed out waiting for the emulator's gRPC port.")
  }

  private async waitForBoot(
    serial: string,
    signal: AbortSignal,
    process?: RuntimeProcess,
    budgetDeadline?: number,
  ): Promise<void> {
    const deadline =
      budgetDeadline === undefined
        ? this.now() + BOOT_TIMEOUT_MS
        : Math.min(this.now() + BOOT_TIMEOUT_MS, budgetDeadline)
    while (this.now() < deadline) {
      if (signal.aborted) throw cancelled()
      if (process?.failure) throw process.failure
      if (process && process.exitCode !== null) {
        throw new Error("The emulator exited while booting.")
      }
      if (await this.tools.bootCompleted(serial, signal)) return
      await this.sleep(POLL_MS, signal)
    }
    if (budgetDeadline !== undefined && this.now() >= budgetDeadline) {
      throw new Error("Android emulator launch timed out.")
    }
    throw new Error("The Android emulator didn't finish booting within 120 seconds.")
  }
}
