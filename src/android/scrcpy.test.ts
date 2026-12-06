import { EventEmitter } from "node:events"
import { PassThrough, type Duplex } from "node:stream"
import { describe, expect, it } from "vitest"
import type { CommandResult } from "./adb"
import { SCRCPY_H264_CODEC_ID } from "./scrcpy-protocol"
import { scrcpyServerArgs, startScrcpy } from "./scrcpy"
import type { VideoChild } from "./video-child"

function codec(): Buffer {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(SCRCPY_H264_CODEC_ID)
  return bytes
}

function media(config: boolean, key: boolean, pts: bigint, payload: Buffer) {
  const header = Buffer.alloc(12)
  let flags = pts
  if (config) flags |= 1n << 62n
  if (key) flags |= 1n << 61n
  header.writeBigUInt64BE(flags, 0)
  header.writeUInt32BE(payload.length, 8)
  return Buffer.concat([header, payload])
}

function waitFor(condition: () => boolean, timeoutMs = 1500): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (condition()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer)
        reject(new Error("Timed out waiting for the scrcpy fake."))
      }
    }, 5)
  })
}

class FakeChild extends EventEmitter implements VideoChild {
  stdout = new PassThrough()
  stderr = new PassThrough()
  exitCode: number | null = null
  killed = 0

  kill(): boolean {
    this.killed += 1
    this.exitCode = 0
    return true
  }
}

function harness(options: {
  watchdogMs?: number
  signal?: AbortSignal
  connect?: () => Promise<Duplex>
  run?: (
    command: string,
    args: string[],
    runOptions?: { timeoutMs?: number; signal?: AbortSignal },
  ) => Promise<CommandResult>
} = {}) {
  const calls: string[][] = []
  const frames: Buffer[] = []
  const firstFrames: number[] = []
  const errors: Error[] = []
  const sockets: PassThrough[] = []
  const children: FakeChild[] = []
  const spawnCalls: string[][] = []
  let spawns = 0
  const run = async (
    command: string,
    args: string[],
    runOptions?: { timeoutMs?: number; signal?: AbortSignal },
  ): Promise<CommandResult> => {
    calls.push(args)
    if (options.run) return options.run(command, args, runOptions)
    return { code: 0, stdout: "", stderr: "" }
  }
  const start = () =>
    startScrcpy({
      adbPath: "adb",
      serial: "emulator-5554",
      display: { width: 1080, height: 2400, density: 420 },
      width: 540,
      bitrate: 4_000_000,
      serverPath: "/server",
      run,
      findPort: async () => 12345,
      spawn: (_command, args) => {
        spawns += 1
        spawnCalls.push(args)
        const child = new FakeChild()
        children.push(child)
        return child
      },
      connect:
        options.connect ??
        (async (): Promise<Duplex> => {
          const socket = new PassThrough()
          sockets.push(socket)
          return socket
        }),
      watchdogMs: options.watchdogMs,
      ...(options.signal ? { signal: options.signal } : {}),
      onFrame: (data) => frames.push(data),
      onFirstFrame: () => firstFrames.push(1),
      onError: (error) => errors.push(error),
    })
  return {
    calls,
    frames,
    firstFrames,
    errors,
    sockets,
    children,
    spawnCalls,
    start,
    spawns: () => spawns,
  }
}

describe("scrcpyServerArgs", () => {
  it("builds the 5.0.1 video-only arguments", () => {
    expect(
      scrcpyServerArgs({
        scid: "1a2b",
        maxSize: 1200,
        bitrate: 4_000_000,
      }),
    ).toEqual([
      "scid=1a2b",
      "log_level=error",
      "audio=false",
      "control=false",
      "cleanup=true",
      "tunnel_forward=true",
      "send_device_meta=false",
      "send_dummy_byte=false",
      "max_size=1200",
      "video_bit_rate=4000000",
      "max_fps=60",
    ])
  })
})

describe("startScrcpy", () => {
  it("pushes, forwards, reads frames, and stops cleanly", async () => {
    const fake = harness()
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.sockets[0].write(codec())
    const source = await starting
    expect(source.kind).toBe("scrcpy")

    fake.sockets[0].write(media(true, false, 0n, Buffer.from("sps")))
    fake.sockets[0].write(media(false, true, 1n, Buffer.from("frame")))
    await waitFor(() => fake.frames.length === 2)
    expect(fake.frames).toEqual([Buffer.from("sps"), Buffer.from("frame")])
    expect(fake.firstFrames).toHaveLength(1)

    expect(fake.calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "push",
      "/server",
      "/data/local/tmp/scrcpy-server.jar",
    ])
    expect(fake.calls[1]?.slice(0, 4)).toEqual([
      "-s",
      "emulator-5554",
      "forward",
      "tcp:12345",
    ])
    expect(fake.calls[1]?.[4]).toMatch(/^localabstract:scrcpy_[0-9a-f]{8}$/)
    expect(fake.spawnCalls[0]?.slice(0, 8)).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "CLASSPATH=/data/local/tmp/scrcpy-server.jar",
      "app_process",
      "/",
      "com.genymobile.scrcpy.Server",
      "5.0.1",
    ])

    source.stop()
    await waitFor(() => fake.children[0].killed === 1)
    await waitFor(() =>
      fake.calls.some(
        (call) => call.includes("forward") && call.includes("--remove"),
      ),
    )
    await waitFor(() =>
      fake.calls.some(
        (call) =>
          call.includes("shell") &&
          call.includes("rm") &&
          call.includes("/data/local/tmp/scrcpy-server.jar"),
      ),
    )
  })

  it("does not emit a truncated media packet early", async () => {
    const fake = harness()
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.sockets[0].write(codec())
    await starting

    const packet = media(false, true, 1n, Buffer.from("frame"))
    fake.sockets[0].write(packet.subarray(0, 13))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(fake.frames).toHaveLength(0)
    fake.sockets[0].write(packet.subarray(13))
    await waitFor(() => fake.frames.length === 1)
  })

  it("removes the forward when aborted during the forward command", async () => {
    const controller = new AbortController()
    let forwardStarted = false
    const fake = harness({
      signal: controller.signal,
      run: async (_command, args, runOptions) => {
        if (args.includes("forward") && !args.includes("--remove")) {
          forwardStarted = true
          await new Promise<void>((_resolve, reject) => {
            runOptions?.signal?.addEventListener(
              "abort",
              () => reject(new Error("adb forward aborted")),
              { once: true },
            )
          })
        }
        return { code: 0, stdout: "", stderr: "" }
      },
    })
    const starting = fake.start()
    await waitFor(() => forwardStarted)
    controller.abort()
    await expect(starting).rejects.toThrow()
    await waitFor(() =>
      fake.calls.some(
        (call) => call.includes("forward") && call.includes("--remove"),
      ),
    )
    await waitFor(() =>
      fake.calls.some(
        (call) =>
          call.includes("shell") &&
          call.includes("rm") &&
          call.includes("/data/local/tmp/scrcpy-server.jar"),
      ),
    )
  })

  it("does not relaunch when the server exits before a frame", async () => {
    const fake = harness()
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.children[0].emit("exit")
    await expect(starting).rejects.toThrow()
    expect(fake.spawns()).toBe(1)
  })

  it("ignores a stale child after a relaunch", async () => {
    const fake = harness()
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.sockets[0].write(codec())
    const source = await starting
    fake.sockets[0].write(media(false, true, 1n, Buffer.from("frame")))
    await waitFor(() => fake.frames.length === 1)

    fake.sockets[0].end()
    await waitFor(() => fake.sockets.length === 2)
    fake.children[0].emit("exit")
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(fake.errors).toHaveLength(0)
    expect(fake.children[1].killed).toBe(0)

    fake.sockets[1].write(codec())
    source.stop()
  })

  it("relaunches once after the video socket closes", async () => {
    const fake = harness()
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.sockets[0].write(codec())
    const source = await starting
    fake.sockets[0].write(media(false, true, 1n, Buffer.from("frame")))
    await waitFor(() => fake.frames.length === 1)

    fake.sockets[0].end()
    await waitFor(() => fake.sockets.length === 2)
    fake.sockets[1].write(codec())
    await waitFor(() => fake.spawns() === 2)
    source.stop()
  })

  it("retries a forward socket that closes before the codec", async () => {
    const sockets: PassThrough[] = []
    const fake = harness({
      connect: async (): Promise<Duplex> => {
        const socket = new PassThrough()
        sockets.push(socket)
        if (sockets.length === 1) setTimeout(() => socket.destroy(), 0)
        return socket
      },
    })
    const starting = fake.start()
    await waitFor(() => sockets.length >= 2)
    sockets[1].write(codec())
    const source = await starting
    expect(source.kind).toBe("scrcpy")
    source.stop()
  })

  it("relaunches once after the watchdog expires", async () => {
    const fake = harness({ watchdogMs: 20 })
    const starting = fake.start()
    await waitFor(() => fake.sockets.length === 1)
    fake.sockets[0].write(codec())
    const source = await starting
    fake.sockets[0].write(media(false, true, 1n, Buffer.from("frame")))
    await waitFor(() => fake.frames.length === 1)

    await waitFor(() => fake.sockets.length === 2, 500)
    fake.sockets[1].write(codec())
    source.stop()
  })
})
