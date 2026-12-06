import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"

export type AxeDisplay = {
  width: number
  height: number
  scale: number
  orientation: string
}

export type AxeStatus = {
  installed: boolean
  version?: string
  error?: string
}

type AxeEnvelope = {
  command?: string
  data?: {
    result?: unknown
    capture?: {
      snapshotID?: string
      rows?: unknown[]
      screen?: number[]
    }
  }
  didError?: boolean
  error?: {
    code?: string
    message?: string
  }
}

type Pending = {
  label: string
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

function errorMessage(envelope: AxeEnvelope, fallback: string): string {
  if (envelope.error?.message) {
    return envelope.error.code ? `${envelope.error.message} (${envelope.error.code})` : envelope.error.message
  }
  return fallback
}

export async function axeStatus(): Promise<AxeStatus> {
  return new Promise((resolve) => {
    const child = spawn("axe", ["--version"], { stdio: ["ignore", "pipe", "pipe"] })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on("error", (error: NodeJS.ErrnoException) => {
      resolve({
        installed: false,
        error:
          error.code === "ENOENT"
            ? "AXe isn't installed. Run: brew install cameroncooke/axe/axe"
            : error.message,
      })
    })
    child.on("close", (code) => {
      const version = stdout.trim().split("\n").pop()?.trim()
      if (code === 0 && version) resolve({ installed: true, version })
      else resolve({ installed: false, error: stderr.trim() || "AXe isn't available." })
    })
  })
}

async function axeData(
  args: string[],
  input?: string,
  timeoutMs = 30_000,
): Promise<AxeEnvelope["data"]> {
  const result = await runAxe(["--output", "json", ...args], input, timeoutMs)
  const lines = result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  const line = lines[lines.length - 1]
  if (!line) throw new Error(`AXe returned no output. ${result.stderr.trim()}`)

  let envelope: AxeEnvelope
  try {
    envelope = JSON.parse(line) as AxeEnvelope
  } catch {
    throw new Error(line)
  }

  if (envelope.didError) throw new Error(errorMessage(envelope, "AXe command failed."))
  return envelope.data
}

async function axeJson(args: string[], input?: string, timeoutMs = 30_000): Promise<unknown> {
  const data = await axeData(args, input, timeoutMs)
  return data?.result ?? data?.capture ?? data
}

export type AxeCapture = {
  snapshotID?: string
  expiresInSeconds?: number
  rows?: unknown[]
  screen?: number[]
}

/**
 * AXe versions disagree about where an agent capture lives: one returns
 * `{capture}`, another returns the capture itself, and action results nest it
 * under `data.capture` or `data.result.capture`. Normalize all three.
 */
export function axeCapture(value: unknown): AxeCapture | undefined {
  if (!value || typeof value !== "object") return undefined
  const record = value as Record<string, unknown>
  const direct = record.capture
  if (direct && typeof direct === "object") return direct as AxeCapture
  if (typeof record.snapshotID === "string") return record as AxeCapture
  const result = record.result
  if (result && typeof result === "object") return axeCapture(result)
  return undefined
}

export function axeSnapshotID(value: unknown): string | undefined {
  const capture = axeCapture(value)
  return typeof capture?.snapshotID === "string" ? capture.snapshotID : undefined
}

function runAxe(
  args: string[],
  input?: string,
  timeoutMs = 30_000,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("axe", args, { stdio: ["pipe", "pipe", "pipe"] })
    let stdout = ""
    let stderr = ""
    let settled = false
    let timer: NodeJS.Timeout | undefined

    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (error) reject(error)
      else resolve({ stdout, stderr })
    }

    timer = setTimeout(() => {
      child.kill("SIGKILL")
      finish(new Error(`AXe timed out after ${Math.round(timeoutMs / 1000)}s.`))
    }, timeoutMs)

    child.on("error", (error: NodeJS.ErrnoException) => {
      finish(
        new Error(
          error.code === "ENOENT"
            ? "AXe isn't installed. Run: brew install cameroncooke/axe/axe"
            : error.message,
        ),
      )
    })
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on("close", (code) => {
      if (settled) return
      if (code === 0) finish()
      else finish(new Error(stderr.trim() || stdout.trim() || `AXe exited with ${code}`))
    })

    child.stdin.end(input ?? "")
  })
}

export async function axeDisplays(udid: string): Promise<AxeDisplay> {
  const result = (await axeJson(["displays", "--udid", udid], undefined, 15_000)) as {
    activeScreen?: {
      width?: number
      height?: number
      scale?: number
      orientation?: string
    }
  }
  const screen = result.activeScreen
  if (!screen?.width || !screen.height || !screen.scale) {
    throw new Error("AXe didn't report the active display.")
  }
  return {
    width: screen.width,
    height: screen.height,
    scale: screen.scale,
    orientation: screen.orientation ?? "portrait",
  }
}

export async function axeType(udid: string, text: string): Promise<void> {
  await axeJson(["type", "--stdin", "--udid", udid], text, 60_000)
}

export async function axeTapLabel(
  udid: string,
  target: { label?: string; id?: string; elementType?: string },
): Promise<AxeCapture | undefined> {
  const args = ["tap", "--udid", udid, "--wait-timeout", "2"]
  if (target.label) args.push("--label", target.label)
  else if (target.id) args.push("--id", target.id)
  else throw new Error("A label or id is required.")
  if (target.elementType) args.push("--element-type", target.elementType)
  return axeCapture(await axeData(args))
}

export async function axeTapRef(
  udid: string,
  snapshotID: string,
  ref: string,
): Promise<AxeCapture | undefined> {
  return axeCapture(
    await axeData(["tap", "--agent", "--udid", udid, "--snapshot-id", snapshotID, "--ref", ref]),
  )
}

export type AxeServeReply = {
  capture?: {
    snapshotID?: string
    rows?: unknown[]
    screen?: number[]
  }
}

export class AxeServe {
  private child: ChildProcessWithoutNullStreams
  private pending: Pending[] = []
  private buffer = ""
  private stderr = ""
  private disposed = false
  private readyResolve!: () => void
  private readyReject!: (error: Error) => void
  private ready: Promise<void>

  constructor(readonly udid: string) {
    this.ready = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })
    void this.ready.catch(() => undefined)

    this.child = spawn("axe", ["serve", "--udid", udid], { stdio: ["pipe", "pipe", "pipe"] })
    this.child.stdout.on("data", (chunk: Buffer) => this.onData(chunk))
    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-4000)
    })
    this.child.on("error", (error: NodeJS.ErrnoException) => {
      const detail =
        error.code === "ENOENT"
          ? "AXe isn't installed. Run: brew install cameroncooke/axe/axe"
          : error.message
      this.failAll(new Error(detail))
    })
    this.child.on("close", (code) => {
      if (this.disposed) return
      this.failAll(
        new Error(
          `AXe serve exited with ${code ?? "no code"}${this.stderr.trim() ? `: ${this.stderr.trim()}` : ""}`,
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
    let envelope: AxeEnvelope
    try {
      envelope = JSON.parse(line) as AxeEnvelope
    } catch {
      return
    }

    if (envelope.command === "serve" && envelope.didError !== true) {
      this.readyResolve()
      return
    }

    const pending = this.pending.shift()
    if (!pending) return
    clearTimeout(pending.timer)
    if (envelope.didError) {
      pending.reject(new Error(errorMessage(envelope, `AXe ${pending.label} failed.`)))
      return
    }
    pending.resolve(envelope.data?.result ?? envelope.data?.capture ?? envelope.data)
  }

  private failAll(error: Error): void {
    this.disposed = true
    this.readyReject(error)
    for (const pending of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending = []
  }

  private async send<T>(label: string, command: string, timeoutMs = 30_000): Promise<T> {
    if (this.disposed) throw new Error(`AXe serve for ${this.udid} is closed.`)
    await Promise.race([
      this.ready,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AXe serve didn't become ready.")), 15_000),
      ),
    ])

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.pending.findIndex((entry) => entry.timer === timer)
        if (index >= 0) this.pending.splice(index, 1)
        reject(new Error(`AXe ${label} timed out.`))
      }, timeoutMs)

      this.pending.push({
        label,
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      })

      this.child.stdin.write(`${command}\n`, (error) => {
        if (!error) return
        const index = this.pending.findIndex((entry) => entry.timer === timer)
        if (index >= 0) this.pending.splice(index, 1)
        clearTimeout(timer)
        reject(error)
      })
    })
  }

  ping(): Promise<unknown> {
    return this.send("ping", "ping", 10_000)
  }

  displays(): Promise<{
    activeScreen?: { width: number; height: number; scale: number; orientation: string }
  }> {
    return this.send("displays", "displays", 15_000)
  }

  screenshot(path: string): Promise<{ path: string; pixelWidth: number; pixelHeight: number }> {
    return this.send("screenshot", `screenshot --output ${path}`, 30_000)
  }

  tap(x: number, y: number, hold?: number): Promise<unknown> {
    const holdArg = hold && hold > 0 ? ` --hold ${round(hold)}` : ""
    return this.send("tap", `tap -x ${round(x)} -y ${round(y)}${holdArg}`, 30_000)
  }

  swipe(startX: number, startY: number, endX: number, endY: number, duration?: number): Promise<unknown> {
    const durationArg = duration && duration > 0 ? ` --duration ${round(duration)}` : ""
    return this.send(
      "swipe",
      `swipe --start-x ${round(startX)} --start-y ${round(startY)} --end-x ${round(endX)} --end-y ${round(endY)}${durationArg}`,
      30_000,
    )
  }

  button(button: string): Promise<unknown> {
    return this.send("button", `button ${button}`, 30_000)
  }

  key(keycode: number): Promise<unknown> {
    return this.send("key", `key ${Math.round(keycode)}`, 30_000)
  }

  keyCombo(modifiers: number[], keycode: number): Promise<unknown> {
    return this.send(
      "key-combo",
      `key-combo --modifiers ${modifiers.join(",")} --key ${Math.round(keycode)}`,
      30_000,
    )
  }

  rotate(direction: "left" | "right"): Promise<unknown> {
    return this.send("rotate", `rotate ${direction}`, 30_000)
  }

  describe(agent: boolean): Promise<AxeServeReply> {
    return this.send(
      "describe",
      agent ? "describe-ui --agent --view reading" : "describe-ui --minimal-keys",
      30_000,
    )
  }

  tapRef(snapshotID: string, ref: string): Promise<unknown> {
    return this.send(
      "tap ref",
      `tap --agent --snapshot-id ${snapshotID} --ref ${ref}`,
      30_000,
    )
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try {
      this.child.stdin.end()
      this.child.kill("SIGTERM")
    } catch {
      // The process is already gone.
    }
    this.failAll(new Error("AXe serve detached."))
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
