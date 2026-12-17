import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const privateFrameworks = "/Library/Developer/PrivateFrameworks"

/**
 * The Rust helper is a drop-in replacement for the Swift binary during the
 * migration. Keep the bundled helper as the default until the Rust path passes
 * its live gate; developers and canaries can point at it explicitly.
 */
export function hidHelperPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.IOS_SIM_HID_BIN?.trim() || join(root, "bin", "ios-sim-hid")
}

/** Extra argv before `--udid`, for a multi-call binary such as `hid`. */
export function hidHelperArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const value = env.IOS_SIM_HID_ARGS?.trim()
  return value ? value.split(/\s+/).filter(Boolean) : []
}

export const streamHelperPath = join(root, "bin", "ios-sim-stream")

/** Annex-B can use the Rust stream; fMP4 remains on the Swift helper. */
export function streamBinaryPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.IOS_SIM_STREAM_BIN?.trim() || streamHelperPath
}

/** Extra argv for a multi-call binary, e.g. `stream`. */
export function streamBinaryArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const value = env.IOS_SIM_STREAM_ARGS?.trim()
  return value ? value.split(/\s+/).filter(Boolean) : []
}
export const duoTouchHelperPath = join(root, "bin", "duo-touch-helper")
export const duoScreenHelperPath = join(root, "bin", "duo-screen-helper")
const buildScript = join(root, "scripts", "build-hid.mjs")

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

function frameworksDirectory(): string | undefined {
  const axe = process.env.AXE_BIN || "/opt/homebrew/bin/axe"
  if (!existsSync(axe)) return undefined
  const resolved = realpathSync(axe)
  const candidates = [
    join(dirname(resolved), "Frameworks"),
    join(dirname(dirname(resolved)), "libexec", "Frameworks"),
    join(dirname(dirname(resolved)), "Frameworks"),
  ]
  return candidates.find((candidate) => existsSync(candidate))
}

export function nativeEnvironment(): NodeJS.ProcessEnv {
  const frameworks = frameworksDirectory()
  return {
    ...process.env,
    ...(frameworks ? { DYLD_FRAMEWORK_PATH: `${frameworks}:${privateFrameworks}` } : {}),
  }
}

export async function ensureHidBinary(): Promise<boolean> {
  const binary = hidHelperPath()
  const stream = streamBinaryPath()
  if (
    existsSync(binary) &&
    existsSync(stream) &&
    existsSync(streamHelperPath) &&
    existsSync(duoTouchHelperPath) &&
    existsSync(duoScreenHelperPath)
  ) {
    return true
  }
  try {
    execFileSync(process.execPath, [buildScript], {
      stdio: "pipe",
      timeout: 180_000,
    })
    return (
      existsSync(binary) &&
      existsSync(stream) &&
      existsSync(streamHelperPath) &&
      existsSync(duoTouchHelperPath) &&
      existsSync(duoScreenHelperPath)
    )
  } catch {
    return false
  }
}

export function hidConnectionLost(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error)
  return /connectionClosed|connection reset by peer|connection invalidated|The HID helper (?:exited|is closed|detached)/i.test(
    text,
  )
}

export class HidHelper {
  private child: ChildProcessWithoutNullStreams
  private pending = new Map<number, Pending>()
  private buffer = ""
  private nextID = 1
  private stderr = ""
  private disposed = false
  liveTouch = false
  private readyResolve!: () => void
  private readyReject!: (error: Error) => void
  private readyPromise: Promise<void>

  constructor(
    readonly udid: string,
    private readonly onClosed?: (error: Error) => void,
  ) {
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })
    void this.readyPromise.catch(() => undefined)

    this.child = spawn(hidHelperPath(), [...hidHelperArgs(), "--udid", udid], {
      stdio: ["pipe", "pipe", "pipe"],
      env: nativeEnvironment(),
    })
    this.child.stdout.on("data", (chunk: Buffer) => this.onData(chunk))
    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-4000)
    })
    this.child.on("error", (error) => {
      this.failAll(new Error(`The HID helper couldn't start: ${error.message}`))
    })
    this.child.on("close", (code) => {
      if (this.disposed) return
      this.failAll(
        new Error(
          `The HID helper exited with ${code ?? "no code"}${this.stderr.trim() ? `: ${this.stderr.trim()}` : ""}`,
        ),
      )
    })
  }

  get closed(): boolean {
    return this.disposed
  }

  private onData(chunk: Buffer): void {
    this.buffer += chunk.toString()
    let index = this.buffer.indexOf("\n")
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this.onLine(line)
      index = this.buffer.indexOf("\n")
    }
  }

  private onLine(line: string): void {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }

    if (message.ready === true) {
      this.liveTouch = message.liveTouch === true
      this.readyResolve()
      return
    }
    if (message.ready === false) {
      this.readyReject(new Error(String(message.error ?? "The HID helper failed to start.")))
      return
    }

    const id = typeof message.id === "number" ? message.id : undefined
    if (id === undefined) return
    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)
    clearTimeout(pending.timer)
    if (typeof message.error === "string") pending.reject(new Error(message.error))
    else pending.resolve(message)
  }

  private failAll(error: Error): void {
    const unexpected = !this.disposed
    this.disposed = true
    this.readyReject(error)
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
    if (unexpected) this.onClosed?.(error)
  }

  async ready(): Promise<void> {
    await Promise.race([
      this.readyPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("The HID helper didn't become ready.")), 15_000),
      ),
    ])
  }

  private request(op: string, fields: Record<string, unknown>, timeoutMs = 8_000): Promise<void> {
    return this.requestValue(op, fields, timeoutMs).then(() => undefined)
  }

  private requestValue<T>(
    op: string,
    fields: Record<string, unknown>,
    timeoutMs = 8_000,
  ): Promise<T> {
    if (this.disposed) return Promise.reject(new Error("The HID helper is closed."))
    const id = this.nextID++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`The HID helper timed out on ${op}.`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      })
      this.child.stdin.write(`${JSON.stringify({ id, op, ...fields })}\n`, (error) => {
        if (!error) return
        this.pending.delete(id)
        clearTimeout(timer)
        reject(error)
      })
    })
  }

  ping(): Promise<void> {
    return this.request("ping", {}, 5_000)
  }

  async screenshotJpeg(): Promise<string> {
    const value = await this.requestValue<{ image?: unknown }>(
      "screenshot",
      { format: "jpeg" },
      5_000,
    )
    if (!value || typeof value.image !== "string" || value.image.length === 0) {
      throw new Error("The HID helper returned no screenshot.")
    }
    return value.image
  }

  tap(x: number, y: number, hold?: number): Promise<void> {
    return this.request("tap", {
      x,
      y,
      ...(hold && hold > 0 ? { duration: hold } : {}),
    })
  }

  swipe(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    duration?: number,
  ): Promise<void> {
    return this.request("swipe", {
      x1,
      y1,
      x2,
      y2,
      ...(duration && duration > 0 ? { duration } : {}),
    })
  }

  button(name: string): Promise<void> {
    return this.request("button", { button: name })
  }

  volume(direction: "up" | "down"): Promise<void> {
    return this.request("volume", { direction }, 10_000)
  }

  orientation(
    name: "portrait" | "portraitUpsideDown" | "landscapeLeft" | "landscapeRight",
  ): Promise<void> {
    return this.request("orientation", { orientation: name })
  }

  key(keycode: number): Promise<void> {
    return this.request("key", { keycode })
  }

  keyCombo(modifiers: number[], keycode: number): Promise<void> {
    return this.request(
      "keyCombo",
      { modifiers, keycode },
      12_000,
    )
  }

  touchPath(
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void> {
    const total = points.reduce((sum, point) => sum + (point.dtMs ?? 0), 0)
    return this.request(
      "touchPath",
      {
        points: points.map((point) => ({
          x: point.x,
          y: point.y,
          ...(point.dtMs === undefined ? {} : { dt_ms: point.dtMs }),
        })),
      },
      Math.max(15_000, total + 10_000),
    )
  }

  async posture(): Promise<{
    degrees: number
    mechanical?: number
    minimum?: number
    maximum?: number
    capability?: string
  }> {
    return this.requestValue("posture", {}, 12_000)
  }

  async setPosture(degrees: number): Promise<{
    degrees: number
    mechanical?: number
    minimum?: number
    maximum?: number
    already?: boolean
  }> {
    return this.requestValue("setPosture", { degrees }, 20_000)
  }

  touch2Path(
    points: Array<{
      x1: number
      y1: number
      x2: number
      y2: number
      dtMs?: number
    }>,
  ): Promise<void> {
    const total = points.reduce((sum, point) => sum + (point.dtMs ?? 0), 0)
    return this.request(
      "touch2Path",
      {
        points: points.map((point) => ({
          x1: point.x1,
          y1: point.y1,
          x2: point.x2,
          y2: point.y2,
          ...(point.dtMs === undefined ? {} : { dt_ms: point.dtMs }),
        })),
      },
      Math.max(15_000, total + 10_000),
    )
  }

  keyboard(enabled: boolean): Promise<void> {
    return this.request("keyboard", { enabled })
  }

  slowAnimations(enabled: boolean): Promise<void> {
    return this.request("slowAnimations", { enabled })
  }

  touchDown(x: number, y: number): Promise<void> {
    return this.request("touchDown", { x, y })
  }

  touchMove(x: number, y: number): Promise<void> {
    return this.request("touchMove", { x, y })
  }

  touchUp(x: number, y: number): Promise<void> {
    return this.request("touchUp", { x, y })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try {
      this.child.stdin.end()
      this.child.kill("SIGTERM")
    } catch {
      // Already gone.
    }
    this.failAll(new Error("The HID helper detached."))
  }
}
