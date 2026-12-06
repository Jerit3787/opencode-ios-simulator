import { TouchStream } from "../touch"
import {
  parseUiDump,
  refRows,
  selectUiRows,
  tapPoint,
  type AndroidUiRef,
} from "./accessibility"
import { AndroidFrameStream, type FrameSource } from "./stream"
import type {
  AndroidAttachOptions,
  AndroidAvd,
  AndroidAvdCreateOptions,
  AndroidBackend,
  AndroidDeviceProfile,
  AndroidInput,
  AndroidPhase,
  AndroidScreenshot,
  AndroidSession,
  AndroidState,
  AndroidStreamLike,
  AndroidToolsStatus,
  AndroidVideoKind,
} from "./types"

export type AndroidManagerOptions = {
  backend: AndroidBackend
  width?: number
  bitrate?: number
  firstFrameTimeoutMs?: number
  onChange?: () => void
  createStream?: (
    source: FrameSource,
    options?: { onClientReconnect?: () => void },
  ) => AndroidStreamLike
  delay?: (ms: number) => Promise<void>
}

const RETRY_DELAYS = [250, 500, 1000, 2000, 3000] as const

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export class AndroidManager {
  private readonly backend: AndroidBackend
  private readonly createStream: (
    source: FrameSource,
    options?: { onClientReconnect?: () => void },
  ) => AndroidStreamLike
  private readonly delay: (ms: number) => Promise<void>
  private readonly onChange?: () => void
  private readonly firstFrameTimeoutMs: number
  private width: number
  private bitrate: number
  private tools: AndroidToolsStatus = { adb: false, emulator: false }
  private session?: AndroidSession
  private avd?: AndroidAvd
  private phase?: AndroidPhase
  private error?: string
  private stream?: AndroidStreamLike
  private streamUrl?: string
  private streamEpoch = 0
  private video?: AndroidVideoKind
  private videoOverride?: "png"
  private readonly failed = new Set<AndroidVideoKind>()
  private accessibility?: Map<string, AndroidUiRef>
  private snapshotCounter = 0
  private firstFrameTimer?: ReturnType<typeof setTimeout>
  private controller?: AbortController
  private sessionController?: AbortController
  private streamGeneration = 0
  private input?: AndroidInput
  private touchStream?: TouchStream
  private lastPoint = { x: 0, y: 0 }
  private disposed = false

  constructor(options: AndroidManagerOptions) {
    this.backend = options.backend
    this.width = options.width ?? 540
    this.bitrate = options.bitrate ?? 4_000_000
    this.firstFrameTimeoutMs = options.firstFrameTimeoutMs ?? 8000
    this.createStream =
      options.createStream ??
      ((source, streamOptions) =>
        new AndroidFrameStream(source, {
          onError: (error) => {
            this.error = message(error)
            this.notify()
          },
          ...(streamOptions?.onClientReconnect
            ? { onClientReconnect: streamOptions.onClientReconnect }
            : {}),
        }))
    this.delay =
      options.delay ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.onChange = options.onChange
  }

  async init(): Promise<void> {
    try {
      this.tools = await this.backend.status()
    } catch (error) {
      this.tools = { adb: false, emulator: false, error: message(error) }
    }
    this.notify()
  }

  state(): AndroidState {
    const attached =
      this.avd ??
      (this.session
        ? {
            name: this.session.avd,
            serial: this.session.serial,
            state: "Running",
            booted: true,
          }
        : undefined)
    return {
      tools: { ...this.tools },
      gRPC: this.session
        ? (this.backend.connected?.(this.session) ?? true)
        : false,
      ...(attached ? { attached } : {}),
      ...(this.session ? { display: this.session.display } : {}),
      ...(this.phase ? { phase: this.phase } : {}),
      ...(this.video ? { video: this.video } : {}),
      ...(this.streamUrl ? { streamUrl: this.streamUrl } : {}),
      ...(this.error ? { error: this.error } : {}),
    }
  }

  async list(): Promise<AndroidAvd[]> {
    return this.backend.list()
  }

  async systemImages(): Promise<string[]> {
    if (!this.backend.systemImages) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    return this.backend.systemImages()
  }

  async deviceProfiles(): Promise<AndroidDeviceProfile[]> {
    if (!this.backend.deviceProfiles) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    return this.backend.deviceProfiles()
  }

  async createAvd(options: AndroidAvdCreateOptions): Promise<AndroidAvd> {
    if (!this.backend.createAvd) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    await this.backend.createAvd(options)
    const created = (await this.list()).find(
      (avd) => avd.name === options.name,
    )
    if (!created) {
      throw new Error(
        `The AVD "${options.name}" was created but is not listed by emulator -list-avds.`,
      )
    }
    this.notify()
    return created
  }

  async attach(input: { id?: string; boot?: boolean } = {}): Promise<AndroidState> {
    if (this.disposed) throw new Error("The Android manager has stopped.")
    if (
      this.session &&
      (!input.id || input.id === this.session.avd) &&
      this.stream
    ) {
      return this.state()
    }
    if (this.session) await this.detach()

    const controller = new AbortController()
    const sessionController = new AbortController()
    const forwardAbort = () => sessionController.abort()
    controller.signal.addEventListener("abort", forwardAbort, { once: true })
    this.controller = controller
    this.sessionController?.abort()
    this.sessionController = sessionController
    this.streamGeneration += 1
    this.clearFirstFrame()
    this.failed.clear()
    this.videoOverride = undefined
    this.video = undefined
    this.phase = "launching"
    this.error = undefined
    this.notify()

    try {
      const avds = await this.list()
      if (controller.signal.aborted) throw new Error("Boot cancelled")
      const id =
        input.id ??
        avds.find((avd) => avd.booted)?.name ??
        avds[0]?.name
      if (!id) {
        throw new Error(
          "No Android emulators are available. Create an AVD in Android Studio.",
        )
      }
      const avd = avds.find((candidate) => candidate.name === id)
      if (!avd) throw new Error(`Unknown Android AVD "${id}".`)

      const session = await this.backend.attach({
        id,
        boot: input.boot ?? true,
        signal: controller.signal,
        avd,
        progress: (phase) => {
          this.phase = phase
          this.notify()
        },
      })
      if (controller.signal.aborted) {
        await this.releaseSession(session)
        throw new Error("Boot cancelled")
      }
      this.session = session
      this.avd = {
        ...avd,
        serial: session.serial,
        state: "Running",
        booted: true,
      }
      this.phase = "connecting"
      this.notify()
      try {
        await this.startFrames(sessionController.signal)
      } catch (error) {
        await this.releaseSession(session)
        throw error
      }
      if (controller.signal.aborted) {
        await this.releaseSession(session)
        throw new Error("Boot cancelled")
      }
      this.phase = undefined
      this.notify()
      return this.state()
    } catch (error) {
      this.phase = undefined
      if (controller.signal.aborted) {
        if (this.session) await this.releaseSession(this.session)
        this.error = "Boot cancelled"
        this.notify()
        throw new Error("Boot cancelled")
      }
      if (this.sessionController === sessionController) {
        sessionController.abort()
        this.sessionController = undefined
      }
      this.error = message(error)
      this.notify()
      throw error
    } finally {
      controller.signal.removeEventListener("abort", forwardAbort)
      if (this.controller === controller) this.controller = undefined
    }
  }

  cancelBoot(): void {
    this.controller?.abort()
    this.notify()
  }

  async detach(): Promise<AndroidState> {
    this.accessibility = undefined
    this.controller?.abort()
    this.controller = undefined
    this.accessibility = undefined
    this.sessionController?.abort()
    this.sessionController = undefined
    this.streamGeneration += 1
    this.clearFirstFrame()
    this.failed.clear()
    this.videoOverride = undefined
    this.video = undefined
    const session = this.session
    if (session) {
      await this.releaseSession(session)
    } else {
      await this.touchStream?.close()
      this.touchStream = undefined
      this.closeInput()
      this.stream?.dispose()
      this.stream = undefined
      this.streamUrl = undefined
    }
    this.session = undefined
    this.avd = undefined
    this.phase = undefined
    this.error = undefined
    this.notify()
    return this.state()
  }

  async shutdown(id?: string): Promise<AndroidState> {
    const target = id ?? this.session?.avd
    if (!target) throw new Error("No Android emulator is attached.")
    const session = this.session
    const active = !!session && (!id || id === session.avd)
    if (active) {
      await this.touchStream?.close()
      this.touchStream = undefined
      this.closeInput()
    }
    await this.backend.shutdown(target)
    if (active) {
      this.accessibility = undefined
      this.sessionController?.abort()
      this.sessionController = undefined
      this.streamGeneration += 1
      this.clearFirstFrame()
      this.failed.clear()
      this.videoOverride = undefined
      this.video = undefined
      this.stream?.dispose()
      this.stream = undefined
      this.streamUrl = undefined
      this.session = undefined
      this.avd = undefined
      this.phase = undefined
    }
    this.error = undefined
    this.notify()
    return this.state()
  }

  async restart(id?: string): Promise<AndroidState> {
    const target = id ?? this.session?.avd ?? this.avd?.name
    if (!target) throw new Error("No Android emulator is attached.")
    const avds = await this.list()
    const row = avds.find((candidate) => candidate.name === target)
    if (!row) throw new Error(`Unknown Android AVD "${target}".`)
    if (row.booted) await this.shutdown(target)
    await this.attach({ id: target, boot: true })
    return this.state()
  }

  async deleteAvd(name: string): Promise<AndroidState> {
    if (!this.backend.deleteAvd) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    const target = name.trim()
    if (!target) throw new Error("An AVD name is required.")
    const avds = await this.list()
    const row = avds.find((candidate) => candidate.name === target)
    if (!row) throw new Error(`Unknown Android AVD "${target}".`)
    if (row.booted) await this.shutdown(target)
    await this.backend.deleteAvd(target)
    this.notify()
    return this.state()
  }

  async renameAvd(name: string, newName: string): Promise<AndroidState> {
    if (!this.backend.renameAvd) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    const target = name.trim()
    const next = newName.trim()
    if (!target) throw new Error("An AVD name is required.")
    if (!next) throw new Error("A new AVD name is required.")
    const avds = await this.list()
    const row = avds.find((candidate) => candidate.name === target)
    if (!row) throw new Error(`Unknown Android AVD "${target}".`)
    if (row.booted) await this.shutdown(target)
    await this.backend.renameAvd(target, next)
    this.notify()
    return this.state()
  }

  async wipeAvd(name: string): Promise<AndroidState> {
    if (!this.backend.wipeAvd) {
      throw new Error("The Android SDK command-line tools are not available.")
    }
    const target = name.trim()
    if (!target) throw new Error("An AVD name is required.")
    const avds = await this.list()
    const row = avds.find((candidate) => candidate.name === target)
    if (!row) throw new Error(`Unknown Android AVD "${target}".`)
    if (row.booted) await this.shutdown(target)
    await this.backend.wipeAvd(target)
    this.notify()
    return this.state()
  }

  async setVideoSettings(width: number, bitrate: number): Promise<AndroidState> {
    const nextWidth = Math.round(width)
    const nextBitrate = Math.round(bitrate)
    const widthChanged = nextWidth !== this.width
    const bitrateChanged = nextBitrate !== this.bitrate
    this.width = nextWidth
    this.bitrate = nextBitrate
    if (
      this.session &&
      (widthChanged || (bitrateChanged && this.video !== "png"))
    ) {
      await this.restartFrames()
    }
    this.notify()
    return this.state()
  }

  async setWidth(width: number): Promise<AndroidState> {
    return this.setVideoSettings(width, this.bitrate)
  }

  async setVideo(kind: "png"): Promise<AndroidState> {
    const needsRestart =
      this.videoOverride !== kind || (kind === "png" && this.video !== "png")
    if (needsRestart) {
      const previous = this.videoOverride
      this.videoOverride = kind
      this.failed.delete(kind)
      if (this.session) {
        try {
          await this.restartFrames()
        } catch (error) {
          if (this.videoOverride === kind) this.videoOverride = previous
          this.notify()
          throw error
        }
      }
    }
    this.notify()
    return this.state()
  }

  async screenshot(options: { width?: number } = {}): Promise<AndroidScreenshot> {
    if (!this.session) throw new Error("Attach an Android emulator first.")
    return this.backend.screenshot(this.session, {
      width: options.width ?? this.width,
    })
  }

  async touchDown(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    const stream = this.touchStreamFor()
    if (stream.active) await stream.liftHeld()
    await stream.enqueue("down", this.point(x, y, unit))
  }

  async touchMove(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    if (!this.touchStream?.active) return
    await this.touchStream.enqueue("move", this.point(x, y, unit))
  }

  async touchUp(
    x?: number,
    y?: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    const stream = this.touchStream
    if (!stream) return
    if (x === undefined || y === undefined) {
      await stream.liftHeld()
      return
    }
    await stream.enqueue("up", this.point(x, y, unit))
  }

  drainTouch(): Promise<void> {
    return this.touchStream?.drain() ?? Promise.resolve()
  }

  async tap(
    x: number,
    y: number,
    unit: "points" | "percent" = "points",
  ): Promise<void> {
    const stream = this.touchStreamFor()
    const point = this.point(x, y, unit)
    if (stream.active) await stream.liftHeld()
    await stream.enqueue("down", point)
    await stream.enqueue("up", point)
    await stream.drain()
    this.throwTouchError()
  }

  async swipe(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    unit: "points" | "percent" = "points",
    duration = 0.25,
  ): Promise<void> {
    const stream = this.touchStreamFor()
    const start = this.point(startX, startY, unit)
    const end = this.point(endX, endY, unit)
    if (stream.active) await stream.liftHeld()
    await stream.enqueue("down", start)
    const steps = 8
    const wait = Math.max(0, (duration * 1000) / steps)
    for (let index = 1; index <= steps; index += 1) {
      await this.delay(wait)
      await stream.enqueue("move", {
        x: start.x + ((end.x - start.x) * index) / steps,
        y: start.y + ((end.y - start.y) * index) / steps,
      })
    }
    await stream.enqueue("up", end)
    await stream.drain()
    this.throwTouchError()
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
    this.requireSession()
    if (this.touchStream?.active) await this.touchStream.liftHeld()
    let input = this.ensureInput()
    const send = (touches: import("./types").AndroidTouch[]) => {
      try {
        input.send(touches)
      } catch (error) {
        input.close()
        if (this.input === input) this.input = undefined
        input = this.ensureInput()
        try {
          input.send(touches)
        } catch {
          throw error
        }
      }
      if (input.closed) {
        if (this.input === input) this.input = undefined
        input = this.ensureInput()
        input.send(touches)
      }
    }
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index]!
      if (index > 0) {
        const wait = Math.min(Math.max(point.dtMs ?? 0, 0), 1000)
        if (wait > 0) await this.delay(wait)
      }
      const first = this.point(point.x1, point.y1, unit)
      const second = this.point(point.x2, point.y2, unit)
      const pressure = index === points.length - 1 ? 0 : 1
      send([
        {
          x: Math.round(first.x),
          y: Math.round(first.y),
          id: 0,
          pressure,
        },
        {
          x: Math.round(second.x),
          y: Math.round(second.y),
          id: 1,
          pressure,
        },
      ])
    }
  }

  async logs(
    options: import("./logs").AndroidLogFilter & { bundleID?: string } = {},
  ): Promise<{ text: string; pid?: number }> {
    const session = this.requireSession()
    if (!this.backend.logs) {
      throw new Error("Android logcat is not available.")
    }
    const result = await this.backend.logs(session, options)
    return {
      text: result.text,
      ...(result.pid === undefined ? {} : { pid: result.pid }),
    }
  }

  async crashReport(options: { bundleID?: string } = {}): Promise<string | undefined> {
    const session = this.requireSession()
    if (!this.backend.crashReport) {
      throw new Error("Android crash reports are not available.")
    }
    return this.backend.crashReport(session, options)
  }

  async type(text: string): Promise<void> {
    const session = this.requireSession()
    await this.backend.typeText(session, text)
  }

  async button(name: "home" | "back" | "recents"): Promise<void> {
    const session = this.requireSession()
    await this.backend.button(session, name)
  }

  async key(keycode: number): Promise<void> {
    const session = this.requireSession()
    await this.backend.key(session, keycode)
  }

  async deviceClipboard(): Promise<string> {
    const session = this.requireSession()
    return this.backend.getClipboard(session)
  }

  async setDeviceClipboard(text: string): Promise<void> {
    const session = this.requireSession()
    await this.backend.setClipboard(session, text)
  }

  async appearance(): Promise<"light" | "dark" | "unknown"> {
    const session = this.requireSession()
    return this.backend.appearance?.(session) ?? "unknown"
  }

  async setAppearance(mode: "light" | "dark"): Promise<void> {
    const session = this.requireSession()
    if (!this.backend.setAppearance) {
      throw new Error("This Android runtime can't change appearance.")
    }
    await this.backend.setAppearance(session, mode)
  }

  async setSoftwareKeyboard(visible: boolean): Promise<void> {
    const session = this.requireSession()
    if (!this.backend.setSoftwareKeyboard) {
      throw new Error("This Android runtime can't change the keyboard.")
    }
    await this.backend.setSoftwareKeyboard(session, visible)
  }

  async airplaneMode(enabled: boolean): Promise<void> {
    const session = this.requireSession()
    if (!this.backend.airplaneMode) {
      throw new Error("This Android runtime can't change airplane mode.")
    }
    await this.backend.airplaneMode(session, enabled)
  }

  async touchPath(
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void> {
    const session = this.requireSession()
    if (!this.backend.touchPath) {
      throw new Error("This Android runtime can't send touch paths.")
    }
    await this.backend.touchPath(session, points)
  }

  async keyCombo(modifiers: number[], keycode: number): Promise<void> {
    const session = this.requireSession()
    if (!this.backend.keyCombo) {
      throw new Error("This Android runtime can't send key combinations.")
    }
    await this.backend.keyCombo(session, modifiers, keycode)
  }

  async rotate(
    direction: "left" | "right" = "right",
  ): Promise<AndroidState> {
    const session = this.requireSession()
    const display = await this.backend.rotate(session, direction)
    session.display = display
    await this.restartFrames()
    this.notify()
    return this.state()
  }

  async describe(agent: boolean): Promise<string> {
    const session = this.requireSession()
    const xml = await this.backend.dumpUi(session)
    const rows = refRows(selectUiRows(parseUiDump(xml), agent))
    const snapshot = `snap-${++this.snapshotCounter}`
    this.accessibility = new Map(rows.map((row) => [row.ref, row]))
    const text = JSON.stringify({ snapshot, rows }, null, 2)
    return text.length > 80_000 ? `${text.slice(0, 80_000)}\n… truncated` : text
  }

  async tapTarget(ref: string): Promise<void> {
    const node = this.accessibility?.get(ref)
    if (!node) {
      throw new Error(`Unknown ref "${ref}". Run describe again.`)
    }
    const point = tapPoint(node.bounds)
    await this.tap(point.x, point.y, "points")
  }

  async openUrl(url: string): Promise<void> {
    const session = this.requireSession()
    await this.backend.openUrl(session, url)
  }

  async launch(packageName: string): Promise<void> {
    const session = this.requireSession()
    await this.backend.launch(session, packageName)
  }

  async install(path: string): Promise<void> {
    const session = this.requireSession()
    await this.backend.install(session, path)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.controller?.abort()
    this.controller = undefined
    this.accessibility = undefined
    this.sessionController?.abort()
    this.sessionController = undefined
    this.streamGeneration += 1
    this.clearFirstFrame()
    this.failed.clear()
    this.videoOverride = undefined
    this.video = undefined
    this.closeInput()
    void this.touchStream?.close()
    this.touchStream = undefined
    this.stream?.dispose()
    this.stream = undefined
    this.streamUrl = undefined
    const session = this.session
    this.session = undefined
    if (session) void this.backend.detach(session).catch(() => undefined)
  }

  private requireSession(): AndroidSession {
    if (!this.session) throw new Error("Attach an Android emulator first.")
    return this.session
  }

  private point(
    x: number,
    y: number,
    unit: "points" | "percent",
  ): { x: number; y: number } {
    const display = this.requireSession().display
    return unit === "percent"
      ? {
          x: clamp(x, 0, 1) * display.width,
          y: clamp(y, 0, 1) * display.height,
        }
      : {
          x: clamp(x, 0, display.width),
          y: clamp(y, 0, display.height),
        }
  }

  private touchStreamFor(): TouchStream {
    this.requireSession()
    if (!this.touchStream) {
      this.touchStream = new TouchStream(
        (phase, x, y) => this.sendTouch(phase, x, y),
        (error) => {
          this.error = message(error)
          this.notify()
        },
      )
    }
    return this.touchStream
  }

  private ensureInput(): AndroidInput {
    const session = this.requireSession()
    if (this.input && !this.input.closed) return this.input
    this.closeInput()
    const input = this.backend.input(session)
    if (input.closed) {
      input.close()
      throw new Error("The Android input stream is unavailable.")
    }
    this.input = input
    return input
  }

  private closeInput(): void {
    if (!this.input) return
    try {
      this.input.close()
    } catch {
      // Already closed.
    }
    this.input = undefined
  }

  private async sendTouch(
    phase: "down" | "move" | "up",
    x: number,
    y: number,
  ): Promise<void> {
    const point = { x: Math.round(x), y: Math.round(y) }
    this.lastPoint = point
    let input = this.ensureInput()
    const touch = {
      ...point,
      id: 0,
      pressure: phase === "up" ? 0 : 1,
    }
    try {
      input.send([touch])
    } catch (error) {
      input.close()
      if (this.input === input) this.input = undefined
      input = this.ensureInput()
      try {
        input.send([{ ...this.lastPoint, id: 0, pressure: 0 }])
      } catch {
        // The next touch will try again.
      }
      throw error
    }
    if (input.closed) {
      if (this.input === input) this.input = undefined
      const fresh = this.ensureInput()
      if (fresh.closed) throw new Error("The Android input stream is unavailable.")
      try {
        fresh.send([{ ...this.lastPoint, id: 0, pressure: 0 }])
      } catch {
        // The next touch will try again.
      }
    }
  }

  private throwTouchError(): void {
    const failure = this.error
    if (!failure) return
    this.error = undefined
    throw new Error(failure)
  }

  private async releaseSession(session: AndroidSession): Promise<void> {
    this.accessibility = undefined
    this.sessionController?.abort()
    this.sessionController = undefined
    this.streamGeneration += 1
    try {
      await this.touchStream?.close()
    } catch {
      // The lift is best-effort during teardown.
    }
    this.touchStream = undefined
    this.closeInput()
    this.clearFirstFrame()
    this.failed.clear()
    this.videoOverride = undefined
    this.video = undefined
    this.stream?.dispose()
    this.stream = undefined
    this.streamUrl = undefined
    if (this.session === session) this.session = undefined
    if (this.avd && this.avd.name === session.avd) this.avd = undefined
    try {
      await this.backend.detach(session)
    } catch {
      // The emulator may already be gone.
    }
  }

  private async startFrames(signal = this.sessionController?.signal): Promise<void> {
    const session = this.requireSession()
    const generation = ++this.streamGeneration
    this.clearFirstFrame()
    const kinds: AndroidVideoKind[] =
      this.videoOverride === "png"
        ? ["png"]
        : ["scrcpy", "screenrecord", "png"]
    let last: unknown

    const stale = () =>
      signal?.aborted ||
      this.disposed ||
      generation !== this.streamGeneration ||
      this.session !== session

    for (const kind of kinds) {
      if (this.failed.has(kind)) continue
      if (stale()) throw new Error("Boot cancelled")
      let stream: AndroidStreamLike | undefined
      let firstFrame = false
      try {
        stream = this.createStream(
          this.sourceFor(
            session,
            kind,
            () => {
              firstFrame = true
              this.clearFirstFrame()
            },
            signal,
          ),
          { onClientReconnect: () => this.handleReconnect(kind) },
        )
        await stream.listen()
        if (stale()) {
          stream.dispose()
          throw new Error("Boot cancelled")
        }
        const previous = this.stream
        this.stream = stream
        this.video = kind
        this.streamUrl = stream.url(++this.streamEpoch)
        previous?.dispose()
        if (kind !== "png" && !firstFrame) this.armFirstFrame(kind, stream)
        this.notify()
        return
      } catch (error) {
        stream?.dispose()
        last = error
        if (stale()) throw error
        this.failed.add(kind)
      }
    }

    this.notify()
    throw last instanceof Error
      ? last
      : new Error(String(last ?? "No Android stream backend is available."))
  }

  private sourceFor(
    session: AndroidSession,
    kind: AndroidVideoKind,
    onFirstFrame: () => void,
    signal?: AbortSignal,
  ): FrameSource {
    const frame = (onFrame: (data: Buffer) => void) => (data: Buffer) => {
      if (this.error) {
        this.error = undefined
        this.notify()
      }
      onFrame(data)
    }
    if (kind === "png") {
      return {
        start: async (onFrame, onError) =>
          this.runFrames(session, frame(onFrame), onError),
      }
    }
    return {
      start: async (onFrame, onError) => {
        const source = await this.backend.startVideo(session, kind, {
          width: this.width,
          bitrate: this.bitrate,
          signal,
          onFrame: frame(onFrame),
          onFirstFrame,
          onError: (error) => {
            onError(error)
            this.handleVideoError(kind, error)
          },
        })
        return () => source.stop()
      },
    }
  }

  private armFirstFrame(kind: AndroidVideoKind, stream: AndroidStreamLike): void {
    this.clearFirstFrame()
    this.firstFrameTimer = setTimeout(() => {
      this.firstFrameTimer = undefined
      if (this.stream !== stream || this.video !== kind) return
      this.failed.add(kind)
      this.video = undefined
      this.stream = undefined
      this.streamUrl = undefined
      stream.dispose()
      void this.startFrames().catch((error) => this.reportError(error))
    }, this.firstFrameTimeoutMs)
  }

  private clearFirstFrame(): void {
    if (this.firstFrameTimer) clearTimeout(this.firstFrameTimer)
    this.firstFrameTimer = undefined
  }

  private handleVideoError(kind: AndroidVideoKind, error: Error): void {
    if (this.video !== kind || !this.stream) return
    const stream = this.stream
    this.failed.add(kind)
    this.video = undefined
    this.stream = undefined
    this.streamUrl = undefined
    this.clearFirstFrame()
    stream.dispose()
    void this.startFrames().catch((next) => this.reportError(next, error))
  }

  private handleReconnect(kind: AndroidVideoKind): void {
    if (this.video !== kind || kind === "png") return
    const stream = this.stream
    if (!stream) return
    const restart = stream.restartSource?.()
    if (!restart) return
    void Promise.resolve(restart)
      .then(() => {
        if (this.stream === stream && this.video === kind) {
          this.armFirstFrame(kind, stream)
        }
      })
      .catch((error) => {
        if (this.stream === stream) {
          this.handleVideoError(
            kind,
            error instanceof Error ? error : new Error(String(error)),
          )
        }
      })
  }

  private reportError(error: unknown, fallback?: Error): void {
    if (this.disposed || !this.session) return
    this.error = message(error)
    if (!this.error && fallback) this.error = message(fallback)
    this.notify()
  }

  private async restartFrames(): Promise<void> {
    this.clearFirstFrame()
    if (!this.session) return
    await this.startFrames()
  }

  private runFrames(
    session: AndroidSession,
    onFrame: (png: Buffer) => void,
    onError: (error: Error) => void,
  ): () => void {
    let stopped = false
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopFrames: (() => void) | undefined

    const run = () => {
      if (stopped) return
      try {
        stopFrames = this.backend.frames(session, {
          width: this.width,
          onFrame,
          onError: (error) => {
            onError(error)
            stopFrames?.()
            stopFrames = undefined
            if (stopped) return
            const delay =
              RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)]
            attempt += 1
            timer = setTimeout(run, delay)
          },
        })
      } catch (error) {
        onError(error instanceof Error ? error : new Error(String(error)))
        const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)]
        attempt += 1
        timer = setTimeout(run, delay)
      }
    }

    run()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      timer = undefined
      stopFrames?.()
      stopFrames = undefined
    }
  }

  private notify(): void {
    this.onChange?.()
  }
}
