import { randomInt } from "node:crypto"
import { createServer, connect as netConnect } from "node:net"
import type { Duplex } from "node:stream"
import type { CommandResult, CommandRunner } from "./adb"
import { parseScrcpyCodec, ScrcpyPacketReader } from "./scrcpy-protocol"
import type {
  AndroidDisplay,
  AndroidVideoOptions,
  AndroidVideoSource,
} from "./types"
import { SCRCPY_VERSION } from "./video-assets"
import { spawnVideo, type VideoChild, type VideoSpawn } from "./video-child"

const REMOTE_SERVER = "/data/local/tmp/scrcpy-server.jar"
const CONNECT_TIMEOUT_MS = 8000
const CODEC_TIMEOUT_MS = 5000
const DEFAULT_WATCHDOG_MS = 0

type Launch = {
  port: number
  forwarded: boolean
  child?: VideoChild
  socket?: Duplex
  live: boolean
  failure?: Error
}

export type ScrcpyOptions = AndroidVideoOptions & {
  adbPath: string
  serial: string
  display: AndroidDisplay
  serverPath: string
  run: CommandRunner
  spawn?: VideoSpawn
  connect?: (port: number) => Promise<Duplex>
  findPort?: () => Promise<number>
  sleep?: (ms: number) => Promise<void>
  watchdogMs?: number
}

export function scrcpyServerArgs(input: {
  scid: string
  maxSize: number
  bitrate: number
}): string[] {
  return [
    `scid=${input.scid}`,
    "log_level=error",
    "audio=false",
    "control=false",
    "cleanup=true",
    "tunnel_forward=true",
    "send_device_meta=false",
    "send_dummy_byte=false",
    `max_size=${input.maxSize}`,
    `video_bit_rate=${input.bitrate}`,
    "max_fps=60",
  ]
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        server.close()
        reject(new Error("Couldn't get a free scrcpy port."))
        return
      }
      const port = address.port
      server.close(() => resolve(port))
    })
  })
}

function connectPort(port: number): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host: "127.0.0.1", port })
    const fail = (error: Error) => {
      socket.destroy()
      reject(error)
    }
    socket.once("error", fail)
    socket.once("connect", () => {
      socket.off("error", fail)
      resolve(socket)
    })
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function requireRun(
  promise: Promise<CommandResult>,
  action: string,
): Promise<void> {
  const result = await promise
  if (result.code !== 0) {
    throw new Error(
      result.stderr.trim() || `${action} failed with exit ${result.code}.`,
    )
  }
}

export async function startScrcpy(
  options: ScrcpyOptions,
): Promise<AndroidVideoSource> {
  const spawn = options.spawn ?? spawnVideo
  const connect = options.connect ?? connectPort
  const findPort = options.findPort ?? freePort
  const wait = options.sleep ?? sleep
  const watchdogMs = options.watchdogMs ?? DEFAULT_WATCHDOG_MS
  const height = Math.max(
    1,
    Math.round((options.width * options.display.height) / options.display.width),
  )
  const maxSize = Math.max(options.width, height)
  let stopped = options.signal?.aborted ?? false
  let restarts = 0
  let current: Launch | undefined
  let watchdog: ReturnType<typeof setTimeout> | undefined

  const removeForward = (state: { port: number; forwarded: boolean }): void => {
    if (!state.forwarded) return
    state.forwarded = false
    void options
      .run(options.adbPath, [
        "-s",
        options.serial,
        "forward",
        "--remove",
        `tcp:${state.port}`,
      ])
      .catch(() => undefined)
  }

  const cleanupState = (state: Launch): void => {
    try {
      state.socket?.destroy()
    } catch {
      // Already closed.
    }
    try {
      state.child?.kill("SIGKILL")
    } catch {
      // Already gone.
    }
    removeForward(state)
  }

  const teardown = (): void => {
    if (watchdog) clearTimeout(watchdog)
    watchdog = undefined
    const state = current
    current = undefined
    if (state) cleanupState(state)
  }

  const removeServer = (): void => {
    void options
      .run(options.adbPath, [
        "-s",
        options.serial,
        "shell",
        "rm",
        "-f",
        REMOTE_SERVER,
      ])
      .catch(() => undefined)
  }

  const stop = (): void => {
    if (stopped) return
    stopped = true
    options.signal?.removeEventListener("abort", stop)
    teardown()
    removeServer()
  }
  options.signal?.addEventListener("abort", stop, { once: true })

  const lose = (error: Error, state: Launch): void => {
    if (stopped) return
    if (current !== state) return
    state.failure = error
    const wasLive = state.live
    teardown()
    if (!wasLive) return
    if (restarts >= 1) {
      options.onError(error)
      return
    }
    restarts += 1
    void launchOnce().catch((next) => {
      if (!stopped) {
        options.onError(next instanceof Error ? next : new Error(String(next)))
      }
    })
  }

  const attach = (socket: Duplex, state: Launch): Promise<void> => {
    return new Promise((resolve, reject) => {
      let settled = false
      let codecRead = false
      let firstFrame = false
      let buffered = Buffer.alloc(0)
      const reader = new ScrcpyPacketReader()
      const timer = setTimeout(() => {
        fail(new Error("scrcpy sent no video codec."))
      }, CODEC_TIMEOUT_MS)

      const cleanup = () => {
        clearTimeout(timer)
        socket.off("data", onData)
        socket.off("error", onError)
        socket.off("close", onClose)
      }
      const fail = (error: Error): void => {
        cleanup()
        if (!settled) {
          settled = true
          reject(error)
          return
        }
        lose(error, state)
      }
      const arm = (): void => {
        if (watchdogMs <= 0) return
        if (watchdog) clearTimeout(watchdog)
        watchdog = setTimeout(() => {
          lose(new Error("scrcpy stopped sending frames."), state)
        }, watchdogMs)
      }
      const onData = (chunk: Buffer): void => {
        try {
          if (!codecRead) {
            buffered = Buffer.concat([buffered, chunk])
            if (buffered.length < 4) return
            if (parseScrcpyCodec(buffered.subarray(0, 4)) !== "h264") {
              throw new Error("scrcpy did not start an H.264 stream.")
            }
            codecRead = true
            chunk = buffered.subarray(4)
            buffered = Buffer.alloc(0)
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve()
            }
          }
          for (const packet of reader.push(chunk)) {
            if (packet.kind !== "media") continue
            if (!packet.config && !firstFrame) {
              firstFrame = true
              state.live = true
              options.onFirstFrame?.()
            }
            if (!packet.config) arm()
            options.onFrame(packet.payload)
          }
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)))
        }
      }
      const onError = (error: Error): void => {
        fail(error)
      }
      const onClose = (): void => {
        fail(new Error("scrcpy video socket closed."))
      }

      socket.on("data", onData)
      socket.on("error", onError)
      socket.on("close", onClose)
    })
  }

  const launchOnce = async (): Promise<void> => {
    if (stopped) throw new Error("scrcpy is stopped.")
    const scid = randomInt(1, 0x7fffffff).toString(16).padStart(8, "0")
    const port = await findPort()
    if (stopped) throw new Error("scrcpy is stopped.")
    const state: Launch = { port, forwarded: false, live: false }
    current = state

    await requireRun(
      options.run(
        options.adbPath,
        [
          "-s",
          options.serial,
          "push",
          options.serverPath,
          REMOTE_SERVER,
        ],
        { signal: options.signal },
      ),
      "scrcpy push",
    )
    if (stopped) {
      cleanupState(state)
      throw new Error("scrcpy is stopped.")
    }
    state.forwarded = true
    await requireRun(
      options.run(
        options.adbPath,
        [
          "-s",
          options.serial,
          "forward",
          `tcp:${port}`,
          `localabstract:scrcpy_${scid}`,
        ],
        { signal: options.signal },
      ),
      "scrcpy forward",
    )
    if (stopped) {
      cleanupState(state)
      throw new Error("scrcpy is stopped.")
    }

    const child = spawn(
      options.adbPath,
      [
        "-s",
        options.serial,
        "shell",
        `CLASSPATH=${REMOTE_SERVER}`,
        "app_process",
        "/",
        "com.genymobile.scrcpy.Server",
        SCRCPY_VERSION,
        ...scrcpyServerArgs({
          scid,
          maxSize,
          bitrate: options.bitrate,
        }),
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    )
    state.child = child
    child.stdout?.resume()
    child.stderr?.resume()
    child.on("error", (error) => {
      lose(error instanceof Error ? error : new Error(String(error)), state)
    })
    child.on("exit", () => {
      lose(new Error("scrcpy server exited."), state)
    })

    const deadline = Date.now() + CONNECT_TIMEOUT_MS
    let last: unknown
    while (!stopped && current === state) {
      let socket: Duplex
      try {
        socket = await connect(port)
      } catch (error) {
        last = error
        if (Date.now() >= deadline) {
          throw new Error(
            `Could not connect to scrcpy${
              last instanceof Error ? `: ${last.message}` : "."
            }`,
          )
        }
        await wait(200)
        continue
      }
      state.socket = socket
      try {
        await attach(socket, state)
        if (stopped) throw new Error("scrcpy is stopped.")
        return
      } catch (error) {
        socket.destroy()
        state.socket = undefined
        last = error
        if (Date.now() >= deadline) throw error
        await wait(100)
      }
    }
    if (stopped) throw new Error("scrcpy is stopped.")
    throw state.failure ?? new Error("scrcpy server exited.")
  }

  try {
    await launchOnce()
  } catch (error) {
    teardown()
    throw error
  }

  return {
    kind: "scrcpy",
    stop,
  }
}
