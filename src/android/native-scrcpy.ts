import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import type { ScrcpyOptions } from "./scrcpy"
import type { AndroidVideoSource } from "./types"

const MAX_FRAME_BYTES = 32 * 1024 * 1024
const DEFAULT_READY_TIMEOUT_MS = 60_000
const DEFAULT_KILL_TIMEOUT_MS = 5_000
const PROTOCOL_VERSION = 1

export type NativeScrcpySpawn = (
  command: string,
  args: string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => ChildProcessWithoutNullStreams

export function nativeScrcpyBinary(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.IOS_SIM_SCRCPY_BIN?.trim() || undefined
}

/** Extra argv for a multi-call binary, e.g. `android scrcpy`. */
export function nativeScrcpyArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const value = env.IOS_SIM_SCRCPY_ARGS?.trim()
  return value ? value.split(/\s+/).filter(Boolean) : []
}

type NativeEvent = {
  event?: string
  protocol?: number
  features?: unknown
  code?: string
  message?: string
  reason?: string
}

export type NativeScrcpyDeps = {
  binary?: string
  args?: string[]
  spawn?: NativeScrcpySpawn
  readyTimeoutMs?: number
  killTimeoutMs?: number
}

/**
 * Starts the Rust scrcpy sidecar. Stdout is `u32be length + H.264 access
 * unit`; stderr is NDJSON events. Keep stdin open: closing it stops the
 * sidecar and lets it clean up the forward and remote server jar.
 */
export async function startNativeScrcpy(
  options: ScrcpyOptions,
  deps: NativeScrcpyDeps = {},
): Promise<AndroidVideoSource> {
  if (options.signal?.aborted) throw new Error("scrcpy is stopped.")
  const binary = deps.binary ?? nativeScrcpyBinary()
  if (!binary) throw new Error("IOS_SIM_SCRCPY_BIN isn't set.")
  const spawnChild = deps.spawn ?? spawn
  const prefix = deps.args ?? nativeScrcpyArgs()
  const width = Math.max(1, Math.round(options.width))
  const height = Math.max(
    1,
    Math.round((width * options.display.height) / Math.max(1, options.display.width)),
  )
  const child = spawnChild(
    binary,
    [
      ...prefix,
      "--adb",
      options.adbPath,
      "--serial",
      options.serial,
      "--server",
      options.serverPath,
      "--width",
      String(width),
      "--height",
      String(height),
      "--bitrate",
      String(options.bitrate),
      "--max-fps",
      "60",
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  )

  let stopped = false
  let failed = false
  let started = false
  let firstFrame = false
  let stdoutBuffer: Buffer = Buffer.alloc(0)
  let stderrBuffer = ""
  let stderrTail = ""
  let killed = false
  let resolveStart!: () => void
  let rejectStart!: (error: Error) => void
  let readyTimer: NodeJS.Timeout | undefined
  let killTimer: NodeJS.Timeout | undefined

  const clearReadyTimer = () => {
    if (readyTimer) clearTimeout(readyTimer)
    readyTimer = undefined
  }
  const clearKillTimer = () => {
    if (killTimer) clearTimeout(killTimer)
    killTimer = undefined
  }

  const stop = () => {
    if (stopped) return
    stopped = true
    clearReadyTimer()
    options.signal?.removeEventListener("abort", onAbort)
    try {
      child.stdin.end()
    } catch {
      // Already closed.
    }
    try {
      child.kill("SIGTERM")
    } catch {
      // Already gone.
    }
    killTimer = setTimeout(() => {
      try {
        child.kill("SIGKILL")
      } catch {
        // Already gone.
      }
    }, deps.killTimeoutMs ?? DEFAULT_KILL_TIMEOUT_MS)
    killTimer.unref?.()
  }

  const fail = (error: Error) => {
    if (failed || stopped) return
    failed = true
    clearReadyTimer()
    if (started) {
      try {
        options.onError(error)
      } catch {
        // The consumer owns its error handling.
      }
    } else {
      rejectStart(error)
    }
    stop()
  }

  const onAbort = () => {
    if (!started && !failed) {
      failed = true
      clearReadyTimer()
      rejectStart(new Error("scrcpy is stopped."))
    }
    stop()
  }

  const onStdout = (chunk: Buffer) => {
    if (failed || stopped || killed) return
    stdoutBuffer = stdoutBuffer.length ? Buffer.concat([stdoutBuffer, chunk]) : chunk
    while (stdoutBuffer.length >= 4) {
      const length = stdoutBuffer.readUInt32BE(0)
      if (length === 0 || length > MAX_FRAME_BYTES) {
        fail(new Error(`The scrcpy sidecar sent an invalid frame length: ${length}.`))
        return
      }
      if (stdoutBuffer.length < 4 + length) break
      const frame = Buffer.from(stdoutBuffer.subarray(4, 4 + length))
      stdoutBuffer = stdoutBuffer.subarray(4 + length)
      if (!firstFrame) {
        firstFrame = true
        options.onFirstFrame?.()
      }
      options.onFrame(frame)
    }
  }

  const onEvent = (event: NativeEvent) => {
    switch (event.event) {
      case "hello":
        if (event.protocol !== PROTOCOL_VERSION) {
          fail(
            new Error(
              `The scrcpy sidecar speaks protocol ${String(event.protocol)}, expected ${PROTOCOL_VERSION}.`,
            ),
          )
          return
        }
        if (
          !Array.isArray(event.features) ||
          !event.features.includes("android.scrcpy")
        ) {
          fail(new Error("The scrcpy sidecar does not advertise android.scrcpy."))
        }
        return
      case "ready":
        if (!started && !failed && !stopped) {
          started = true
          clearReadyTimer()
          resolveStart()
        }
        return
      case "error":
        fail(
          new Error(
            event.message
              ? `${event.code ?? "scrcpy"}: ${event.message}`
              : "The scrcpy sidecar failed.",
          ),
        )
        return
      case "stopped":
        if (!started && !failed && !stopped) {
          fail(
            new Error(
              `The scrcpy sidecar stopped before it was ready (${event.reason ?? "unknown"}).`,
            ),
          )
        }
        return
      default:
        return
    }
  }

  const onStderr = (chunk: Buffer) => {
    const text = chunk.toString()
    stderrTail = (stderrTail + text).slice(-4000)
    stderrBuffer += text
    let index = stderrBuffer.indexOf("\n")
    while (index >= 0) {
      const line = stderrBuffer.slice(0, index).trim()
      stderrBuffer = stderrBuffer.slice(index + 1)
      if (line) {
        try {
          onEvent(JSON.parse(line) as NativeEvent)
        } catch {
          // Non-JSON output is kept only for the exit error.
        }
      }
      if (failed || stopped) return
      index = stderrBuffer.indexOf("\n")
    }
  }

  child.stdout.on("data", onStdout)
  child.stderr.on("data", onStderr)
  child.on("error", (error) => {
    fail(error instanceof Error ? error : new Error(String(error)))
  })
  child.on("exit", (code) => {
    killed = true
    clearKillTimer()
    if (failed || stopped) return
    const detail = stderrTail.trim()
    fail(
      new Error(
        `The scrcpy sidecar exited with ${code ?? "no code"}${detail ? `: ${detail}` : ""}`,
      ),
    )
  })
  options.signal?.addEventListener("abort", onAbort, { once: true })

  await new Promise<void>((resolve, reject) => {
    resolveStart = resolve
    rejectStart = reject
    readyTimer = setTimeout(() => {
      fail(new Error("The scrcpy sidecar didn't become ready."))
    }, deps.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS)
    readyTimer.unref?.()
  })

  return { kind: "scrcpy", stop }
}
