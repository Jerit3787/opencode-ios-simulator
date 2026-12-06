import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"

export const RUST_AX_PROTOCOL = 1
const DEFAULT_TIMEOUT_MS = 30_000
const DESCRIBE_TIMEOUT_MS = 90_000
const TAP_TIMEOUT_MS = 90_000
const TYPE_TIMEOUT_MS = 60_000

export type RustAxCapture = {
  snapshotID?: string
  rows?: string[]
  screen?: number[]
  pid?: number
  screenHash?: string
  snapshotStatus?: string
  [key: string]: unknown
}

export type RustAxTapResult = {
  action?: string
  ref?: string
  point?: { x: number; y: number }
  sentInput?: boolean
  snapshotStatus?: string
  capture?: RustAxCapture
  [key: string]: unknown
}

export type RustAxTypeResult = {
  action?: string
  sentInput?: boolean
  snapshotStatus?: string
  capture?: RustAxCapture
  [key: string]: unknown
}

export type RustAxScreenshot = {
  path: string
  pixelWidth: number
  pixelHeight: number
  sha256?: string
}

export class RustAxError extends Error {
  constructor(
    message: string,
    readonly code = "internal",
    readonly sentInput = false,
    readonly capture?: RustAxCapture,
    readonly retryable = false,
    readonly recovery?: string,
  ) {
    super(message)
    this.name = "RustAxError"
  }
}

export function rustAxBinary(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.IOS_SIM_AX_BIN?.trim() || undefined
}

/** Extra argv for a multi-call binary, e.g. `accessibility`. */
export function rustAxArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const value = env.IOS_SIM_AX_ARGS?.trim()
  return value ? value.split(/\s+/).filter(Boolean) : []
}

/** Only fall back to AXe when the Rust helper did not already send input. */
export function rustAxFallbackEligible(error: unknown): boolean {
  if (!(error instanceof RustAxError) || error.sentInput) return false
  return [
    "unsupportedText",
    "unsupported_op",
    "screenChanged",
    "snapshotMissing",
    "snapshotExpired",
    "observationFailed",
    "frameworkUnavailable",
    "timeout",
    "helperClosed",
    "internal",
  ].includes(error.code)
}

export type RustAxSpawn = (
  command: string,
  args: string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => ChildProcessWithoutNullStreams

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

type WireError = {
  code?: string
  message?: string
  retryable?: boolean
  sentInput?: boolean
  capture?: RustAxCapture
  recovery?: string
}

type WireMessage = {
  id?: number
  ok?: boolean
  protocol?: number
  result?: unknown
  error?: WireError
  features?: unknown
  [key: string]: unknown
}

/**
 * A long-lived `ios-sim-ax serve --stdio` client. The helper keeps the
 * AX bootstrap and snapshot table warm; one process serves one booted
 * simulator for the life of the attached manager.
 */
export class RustAx {
  readonly udid: string
  private child: ChildProcessWithoutNullStreams
  private pending = new Map<number, Pending>()
  private buffer = ""
  private stderr = ""
  private stderrLine = ""
  private nextID = 1
  private disposed = false
  private readyPromise: Promise<void>
  private readyResolve!: () => void
  private readyReject!: (error: Error) => void
  private readySettled = false

  constructor(
    udid: string,
    binary: string,
    spawnChild: RustAxSpawn = spawn,
    args: string[] = rustAxArgs(),
  ) {
    this.udid = udid
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })
    void this.readyPromise.catch(() => undefined)

    this.child = spawnChild(binary, [...args, "--udid", udid, "serve", "--stdio"], {
      stdio: ["pipe", "pipe", "pipe"],
    })
    this.child.stdout.on("data", (chunk: Buffer) => this.onData(chunk))
    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-4000)
    })
    this.child.on("error", (error) => {
      this.failAll(
        new RustAxError(
          `The accessibility helper couldn't start: ${error instanceof Error ? error.message : String(error)}`,
          "helperClosed",
        ),
      )
    })
    this.child.on("close", (code) => {
      if (this.disposed) return
      this.failAll(
        new RustAxError(
          `The accessibility helper exited with ${code ?? "no code"}${this.stderr.trim() ? `: ${this.stderr.trim()}` : ""}`,
          "helperClosed",
        ),
      )
    })

    void this.handshake()
  }

  get closed(): boolean {
    return this.disposed
  }

  get lastStderr(): string {
    return (this.stderr + this.stderrLine).trim()
  }

  async ready(): Promise<void> {
    await this.readyPromise
  }

  async describe(agent: boolean): Promise<RustAxCapture | unknown[]> {
    const result = (await this.request(
      "accessibility.describe",
      { mode: agent ? "agent" : "tree", rowOffset: 0, rowLimit: 64 },
      DESCRIBE_TIMEOUT_MS,
    )) as {
      capture?: RustAxCapture
      tree?: unknown[]
    }
    if (agent) {
      if (!result?.capture || typeof result.capture !== "object") {
        throw new RustAxError("The accessibility helper returned no capture.", "internal")
      }
      return result.capture
    }
    if (!Array.isArray(result?.tree)) {
      throw new RustAxError("The accessibility helper returned no tree.", "internal")
    }
    return result.tree
  }

  async tapRef(snapshotID: string, ref: string, hold?: number): Promise<RustAxTapResult> {
    return (await this.request(
      "accessibility.tap",
      { snapshotID, ref, ...(hold && hold > 0 ? { hold } : {}) },
      TAP_TIMEOUT_MS,
    )) as RustAxTapResult
  }

  async tapSelector(
    target: { label?: string; id?: string; elementType?: string },
    hold?: number,
  ): Promise<RustAxTapResult> {
    return (await this.request(
      "accessibility.tap",
      {
        ...(target.label ? { label: target.label } : {}),
        ...(target.id ? { targetID: target.id } : {}),
        ...(target.elementType ? { elementType: target.elementType } : {}),
        ...(hold && hold > 0 ? { hold } : {}),
      },
      TAP_TIMEOUT_MS,
    )) as RustAxTapResult
  }

  async type(text: string, snapshotID?: string): Promise<RustAxTypeResult> {
    return (await this.request(
      "accessibility.type",
      { text, ...(snapshotID ? { snapshotID } : {}) },
      TYPE_TIMEOUT_MS,
    )) as RustAxTypeResult
  }

  async screenshot(path: string): Promise<RustAxScreenshot> {
    return (await this.request(
      "accessibility.screenshot",
      { path },
      DEFAULT_TIMEOUT_MS,
    )) as RustAxScreenshot
  }

  async doctor(): Promise<Record<string, unknown>> {
    return (await this.request("doctor", {}, DEFAULT_TIMEOUT_MS)) as Record<string, unknown>
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.failAll(new RustAxError("The accessibility helper detached.", "helperClosed"))
    try {
      this.child.stdin.write(
        `${JSON.stringify({ id: this.nextID++, op: "accessibility.shutdown", protocol: RUST_AX_PROTOCOL })}\n`,
      )
      this.child.stdin.end()
    } catch {
      // Already closed.
    }
    try {
      this.child.kill("SIGTERM")
    } catch {
      // Already gone.
    }
  }

  private async handshake(): Promise<void> {
    try {
      const hello = (await this.request(
        "hello",
        { client: "opencode-ios-simulator/0.1.0" },
        60_000,
      )) as WireMessage
      if (hello.protocol !== RUST_AX_PROTOCOL) {
        throw new RustAxError(
          `The accessibility helper speaks protocol ${String(hello.protocol)}, expected ${RUST_AX_PROTOCOL}.`,
          "protocolError",
        )
      }
      if (!Array.isArray(hello.features) || !hello.features.includes("accessibility.ax")) {
        throw new RustAxError(
          "The accessibility helper does not advertise accessibility.ax.",
          "frameworkUnavailable",
        )
      }
      this.settleReady()
    } catch (error) {
      const failure =
        error instanceof Error ? error : new RustAxError(String(error), "helperClosed")
      this.failAll(failure)
    }
  }

  private request(
    op: string,
    fields: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown> {
    if (this.disposed) {
      return Promise.reject(new RustAxError("The accessibility helper is closed.", "helperClosed"))
    }
    const id = this.nextID++
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        const detail = this.lastStderr
        reject(
          new RustAxError(
            `The accessibility helper timed out on ${op}.${detail ? ` ${detail}` : ""}`,
            "timeout",
          ),
        )
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(
        `${JSON.stringify({ id, op, protocol: RUST_AX_PROTOCOL, ...fields })}\n`,
        (error) => {
          if (!error) return
          const pending = this.pending.get(id)
          if (!pending) return
          this.pending.delete(id)
          clearTimeout(pending.timer)
          pending.reject(new RustAxError(error.message, "helperClosed"))
        },
      )
    })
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
    let message: WireMessage
    try {
      message = JSON.parse(line) as WireMessage
    } catch {
      this.stderrLine = `${this.stderrLine}\n${line}`.slice(-4000)
      return
    }
    if (typeof message.id !== "number") return
    const pending = this.pending.get(message.id)
    if (!pending) return
    this.pending.delete(message.id)
    clearTimeout(pending.timer)
    if (message.ok === true) {
      // `hello` is returned at the top level; everything else uses `result`.
      pending.resolve(message.result === undefined ? message : message.result)
      return
    }
    const error = message.error ?? {}
    pending.reject(
      new RustAxError(
        error.message ?? `The accessibility helper rejected ${String(message.id)}.`,
        error.code ?? "internal",
        error.sentInput === true,
        error.capture,
        error.retryable === true,
        error.recovery,
      ),
    )
  }

  private settleReady(): void {
    if (this.readySettled) return
    this.readySettled = true
    this.readyResolve()
  }

  private settleReadyError(error: Error): void {
    if (this.readySettled) return
    this.readySettled = true
    this.readyReject(error)
  }

  private failAll(error: Error): void {
    this.disposed = true
    this.settleReadyError(error)
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
  }
}
