import type { AndroidDisplay, AndroidVideoOptions, AndroidVideoSource } from "./types"
import { H264AccessUnits } from "./h264"
import { spawnVideo, type VideoChild, type VideoSpawn } from "./video-child"

const FLUSH_MS = 100
const DEFAULT_RESTART_MS = 500
const DEFAULT_TIME_LIMIT = 170
const LIVE_RESET_MS = 10_000

export type ScreenrecordOptions = AndroidVideoOptions & {
  adbPath: string
  serial: string
  display: AndroidDisplay
  spawn?: VideoSpawn
  restartDelayMs?: number
  timeLimitSeconds?: number
  now?: () => number
}

export function screenrecordArgs(input: {
  serial: string
  width: number
  height: number
  bitrate: number
  timeLimit: number
}): string[] {
  return [
    "-s",
    input.serial,
    "exec-out",
    "screenrecord",
    "--output-format=h264",
    "--size",
    `${input.width}x${input.height}`,
    "--bit-rate",
    String(input.bitrate),
    "--time-limit",
    String(input.timeLimit),
    "-",
  ]
}

export function startScreenrecord(
  options: ScreenrecordOptions,
): AndroidVideoSource {
  const spawn = options.spawn ?? spawnVideo
  const now = options.now ?? Date.now
  const height = Math.max(
    1,
    Math.round((options.width * options.display.height) / options.display.width),
  )
  const restartDelayMs = options.restartDelayMs ?? DEFAULT_RESTART_MS
  const timeLimit = options.timeLimitSeconds ?? DEFAULT_TIME_LIMIT
  let stopped = false
  let child: VideoChild | undefined
  let units = new H264AccessUnits()
  let flushTimer: ReturnType<typeof setTimeout> | undefined
  let restartTimer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let sessionStartedAt = 0
  let firstFrameAt: number | undefined
  let lastFrameAt: number | undefined

  const emit = (data: Buffer): void => {
    if (firstFrameAt === undefined) {
      firstFrameAt = now()
      options.onFirstFrame?.()
    }
    lastFrameAt = now()
    options.onFrame(data)
  }

  const clearFlush = (): void => {
    if (flushTimer) clearTimeout(flushTimer)
    flushTimer = undefined
  }

  const flush = (): void => {
    flushTimer = undefined
    for (const unit of units.flush()) emit(unit)
  }

  const scheduleFlush = (): void => {
    clearFlush()
    flushTimer = setTimeout(flush, FLUSH_MS)
  }

  const startChild = (): void => {
    if (stopped) return
    units = new H264AccessUnits()
    sessionStartedAt = now()
    firstFrameAt = undefined
    lastFrameAt = undefined
    let ended = false
    const finish = (): void => {
      if (ended) return
      ended = true
      if (stopped) return
      current = undefined
      clearFlush()
      if (
        firstFrameAt !== undefined &&
        now() - sessionStartedAt >= LIVE_RESET_MS
      ) {
        failures = 0
      } else {
        failures += 1
      }
      if (failures >= 3) {
        stopped = true
        options.onError(new Error("screenrecord failed repeatedly."))
        return
      }
      restartTimer = setTimeout(startChild, restartDelayMs)
    }
    let current: VideoChild | undefined
    try {
      current = spawn(
        options.adbPath,
        screenrecordArgs({
          serial: options.serial,
          width: options.width,
          height,
          bitrate: options.bitrate,
          timeLimit,
        }),
        { stdio: ["ignore", "pipe", "pipe"] },
      )
    } catch (error) {
      finish()
      return
    }
    child = current
    current.stderr?.resume()
    current.stdout?.on("data", (chunk: Buffer) => {
      if (stopped) return
      for (const unit of units.push(chunk)) emit(unit)
      scheduleFlush()
    })
    current.on("exit", finish)
    current.on("error", finish)
  }

  const stop = (): void => {
    if (stopped) return
    stopped = true
    options.signal?.removeEventListener("abort", stop)
    clearFlush()
    if (restartTimer) clearTimeout(restartTimer)
    restartTimer = undefined
    try {
      child?.kill("SIGKILL")
    } catch {
      // Already gone.
    }
    child = undefined
  }

  if (options.signal?.aborted) {
    stopped = true
  } else {
    options.signal?.addEventListener("abort", stop, { once: true })
    startChild()
  }

  return {
    kind: "screenrecord",
    stop,
  }
}
