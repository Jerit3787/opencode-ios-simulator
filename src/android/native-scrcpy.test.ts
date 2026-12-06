import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { describe, expect, it, vi } from "vitest"
import {
  nativeScrcpyArgs,
  nativeScrcpyBinary,
  startNativeScrcpy,
  type NativeScrcpySpawn,
} from "./native-scrcpy"
import type { ScrcpyOptions } from "./scrcpy"

const hello = `${JSON.stringify({
  event: "hello",
  protocol: 1,
  features: ["android.scrcpy"],
})}\n`
const ready = `${JSON.stringify({
  event: "ready",
  codec: "h264",
  width: 540,
  height: 1200,
  raw: false,
})}\n`

function fakeChild() {
  const child = new EventEmitter() as unknown as EventEmitter & {
    stdout: PassThrough
    stderr: PassThrough
    stdin: PassThrough
    kill: ReturnType<typeof vi.fn>
  }
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.stdin = new PassThrough()
  child.kill = vi.fn(() => true)
  return child
}

function fakeSpawn(
  child: ReturnType<typeof fakeChild>,
  calls: Array<{ command: string; args: string[] }> = [],
): NativeScrcpySpawn {
  return ((command: string, args: string[]) => {
    calls.push({ command, args })
    return child
  }) as unknown as NativeScrcpySpawn
}

function options(overrides: Partial<ScrcpyOptions> = {}): ScrcpyOptions {
  return {
    width: 540,
    bitrate: 4_000_000,
    display: { width: 1080, height: 2400, density: 420 },
    adbPath: "adb",
    serial: "emulator-5554",
    serverPath: "/tmp/scrcpy.jar",
    run: async () => ({ code: 0, stdout: "", stderr: "" }),
    onFrame: vi.fn(),
    onFirstFrame: vi.fn(),
    onError: vi.fn(),
    ...overrides,
  } as ScrcpyOptions
}

describe("Rust scrcpy sidecar adapter", () => {
  it("selects the binary and argv from the environment", () => {
    expect(nativeScrcpyBinary({ IOS_SIM_SCRCPY_BIN: " /tmp/sidecar " })).toBe("/tmp/sidecar")
    expect(nativeScrcpyBinary({ IOS_SIM_SCRCPY_BIN: "  " })).toBeUndefined()
    expect(nativeScrcpyBinary({})).toBeUndefined()
    expect(nativeScrcpyArgs({ IOS_SIM_SCRCPY_ARGS: " android  scrcpy " })).toEqual([
      "android",
      "scrcpy",
    ])
    expect(nativeScrcpyArgs({})).toEqual([])
  })

  it("passes the scaled size and starts after ready", async () => {
    const child = fakeChild()
    const calls: Array<{ command: string; args: string[] }> = []
    const start = startNativeScrcpy(options({ width: 360 }), {
      binary: "/bin/sidecar",
      args: ["android", "scrcpy"],
      spawn: fakeSpawn(child, calls),
    })
    child.stderr.write(hello)
    child.stderr.write(ready)
    const source = await start

    expect(calls[0]?.command).toBe("/bin/sidecar")
    expect(calls[0]?.args).toEqual([
      "android",
      "scrcpy",
      "--adb",
      "adb",
      "--serial",
      "emulator-5554",
      "--server",
      "/tmp/scrcpy.jar",
      "--width",
      "360",
      "--height",
      "800",
      "--bitrate",
      "4000000",
      "--max-fps",
      "60",
    ])
    source.stop()
  })

  it("parses split length-prefixed access units", async () => {
    const child = fakeChild()
    const onFrame = vi.fn()
    const onFirstFrame = vi.fn()
    const start = startNativeScrcpy(options({ onFrame, onFirstFrame }), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.stderr.write(hello + ready)
    const source = await start

    const frame = Buffer.from([0, 0, 0, 3, 0x65, 0x01, 0x02])
    child.stdout.write(frame.subarray(0, 2))
    child.stdout.write(frame.subarray(2))
    await new Promise((resolve) => setImmediate(resolve))

    expect(onFirstFrame).toHaveBeenCalledTimes(1)
    expect(onFrame).toHaveBeenCalledTimes(1)
    expect(onFrame.mock.calls[0]?.[0]).toEqual(Buffer.from([0x65, 0x01, 0x02]))
    source.stop()
    expect(child.stdin.writableEnded).toBe(true)
    expect(child.kill).toHaveBeenCalledWith("SIGTERM")
  })

  it("rejects a protocol mismatch before ready", async () => {
    const child = fakeChild()
    const start = startNativeScrcpy(options(), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.stderr.write(
      `${JSON.stringify({ event: "hello", protocol: 2, features: ["android.scrcpy"] })}\n`,
    )
    await expect(start).rejects.toThrow("protocol 2")
    expect(child.kill).toHaveBeenCalledWith("SIGTERM")
  })

  it("rejects an error event before ready", async () => {
    const child = fakeChild()
    const start = startNativeScrcpy(options(), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.stderr.write(hello)
    child.stderr.write(
      `${JSON.stringify({ event: "error", code: "socket_closed", message: "gone" })}\n`,
    )
    await expect(start).rejects.toThrow("socket_closed: gone")
  })

  it("rejects when the child exits before ready", async () => {
    const child = fakeChild()
    const start = startNativeScrcpy(options(), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.emit("exit", 1)
    await expect(start).rejects.toThrow("exited with 1")
  })

  it("does not report an error for a requested stop", async () => {
    const child = fakeChild()
    const onError = vi.fn()
    const start = startNativeScrcpy(options({ onError }), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.stderr.write(hello + ready)
    const source = await start
    source.stop()
    child.emit("exit", 0)
    expect(onError).not.toHaveBeenCalled()
  })

  it("reports an invalid frame length", async () => {
    const child = fakeChild()
    const onError = vi.fn()
    const start = startNativeScrcpy(options({ onError }), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    child.stderr.write(hello + ready)
    const source = await start
    child.stdout.write(Buffer.from([0x02, 0, 0, 1]))
    await new Promise((resolve) => setImmediate(resolve))
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("invalid frame length") }),
    )
    source.stop()
  })

  it("rejects when aborted before ready", async () => {
    const child = fakeChild()
    const controller = new AbortController()
    const start = startNativeScrcpy(options({ signal: controller.signal }), {
      binary: "/bin/sidecar",
      spawn: fakeSpawn(child),
    })
    controller.abort()
    await expect(start).rejects.toThrow("stopped")
    expect(child.kill).toHaveBeenCalledWith("SIGTERM")
  })
})
