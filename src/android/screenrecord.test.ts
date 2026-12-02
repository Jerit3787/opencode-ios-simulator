import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  screenrecordArgs,
  startScreenrecord,
} from "./screenrecord"
import type { VideoChild } from "./video-child"

const start = Buffer.from([0, 0, 0, 1])
const nal = (header: number, payload: number[]) =>
  Buffer.concat([start, Buffer.from([header, ...payload])])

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

function harness(input: { now?: () => number; signal?: AbortSignal } = {}) {
  const children: FakeChild[] = []
  const frames: Buffer[] = []
  const errors: Error[] = []
  let firstFrames = 0
  const spawn = () => {
    const child = new FakeChild()
    children.push(child)
    return child
  }
  const source = startScreenrecord({
    adbPath: "adb",
    serial: "emulator-5554",
    display: { width: 1080, height: 2400, density: 420 },
    width: 540,
    bitrate: 4_000_000,
    spawn,
    now: input.now,
    ...(input.signal ? { signal: input.signal } : {}),
    restartDelayMs: 100,
    onFrame: (data) => frames.push(data),
    onFirstFrame: () => {
      firstFrames += 1
    },
    onError: (error) => errors.push(error),
  })
  return { source, children, frames, errors, firstFrames: () => firstFrames }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("screenrecordArgs", () => {
  it("builds the h264 stdout command", () => {
    expect(
      screenrecordArgs({
        serial: "emulator-5554",
        width: 540,
        height: 1200,
        bitrate: 4_000_000,
        timeLimit: 170,
      }),
    ).toEqual([
      "-s",
      "emulator-5554",
      "exec-out",
      "screenrecord",
      "--output-format=h264",
      "--size",
      "540x1200",
      "--bit-rate",
      "4000000",
      "--time-limit",
      "170",
      "-",
    ])
  })
})

describe("startScreenrecord", () => {
  it("emits an access unit after the flush timer", () => {
    vi.useFakeTimers()
    const fake = harness()
    fake.children[0].stdout.write(
      Buffer.concat([nal(0x67, [1]), nal(0x68, [1]), nal(0x65, [1])]),
    )
    expect(fake.frames).toEqual([])
    vi.advanceTimersByTime(110)
    expect(fake.frames).toHaveLength(1)
    expect(fake.frames[0].subarray(0, 4)).toEqual(start)
    expect(fake.firstFrames()).toBe(1)
    fake.source.stop()
  })

  it("joins multi-slice frames", () => {
    vi.useFakeTimers()
    const fake = harness()
    fake.children[0].stdout.write(
      Buffer.concat([nal(0x41, [0x80]), nal(0x41, [0x40])]),
    )
    vi.advanceTimersByTime(110)
    expect(fake.frames).toHaveLength(1)
    expect(fake.frames[0]).toContainEqual(0x41)
    fake.source.stop()
  })

  it("waits for a delayed second slice", () => {
    vi.useFakeTimers()
    const fake = harness()
    fake.children[0].stdout.write(nal(0x41, [0x80]))
    vi.advanceTimersByTime(20)
    fake.children[0].stdout.write(nal(0x41, [0x40]))
    vi.advanceTimersByTime(110)
    expect(fake.frames).toHaveLength(1)
    expect(fake.frames[0]).toContainEqual(0x41)
    fake.source.stop()
  })

  it("restarts after exit and stops cleanly", () => {
    vi.useFakeTimers()
    const fake = harness()
    fake.children[0].emit("exit")
    vi.advanceTimersByTime(100)
    expect(fake.children).toHaveLength(2)
    fake.source.stop()
    expect(fake.children[1].killed).toBe(1)
    fake.children[1].emit("exit")
    vi.advanceTimersByTime(100)
    expect(fake.children).toHaveLength(2)
  })

  it("kills the child and stops restarting when aborted", () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fake = harness({ signal: controller.signal })
    expect(fake.children).toHaveLength(1)
    controller.abort()
    expect(fake.children[0].killed).toBe(1)
    fake.children[0].emit("exit")
    vi.advanceTimersByTime(100)
    expect(fake.children).toHaveLength(1)
  })

  it("reports three consecutive failures", () => {
    vi.useFakeTimers()
    const fake = harness()
    fake.children[0].emit("exit")
    vi.advanceTimersByTime(100)
    fake.children[1].emit("exit")
    vi.advanceTimersByTime(100)
    fake.children[2].emit("exit")
    vi.advanceTimersByTime(100)
    expect(fake.errors).toHaveLength(1)
    expect(fake.children).toHaveLength(3)
  })

  it("resets the failure count after ten live seconds", () => {
    vi.useFakeTimers()
    let now = 0
    const fake = harness({ now: () => now })
    fake.children[0].stdout.write(nal(0x65, [1]))
    vi.advanceTimersByTime(110)
    now = 10_000
    fake.children[0].emit("exit")
    vi.advanceTimersByTime(100)
    expect(fake.children).toHaveLength(2)
    expect(fake.errors).toHaveLength(0)
    fake.source.stop()
  })

  it("does not count three healthy 170-second sessions as failures", () => {
    vi.useFakeTimers()
    let now = 0
    const fake = harness({ now: () => now })
    for (let index = 0; index < 3; index += 1) {
      fake.children[index].stdout.write(nal(0x65, [1]))
      vi.advanceTimersByTime(110)
      now += 169_000
      fake.children[index].stdout.write(nal(0x41, [0x80]))
      vi.advanceTimersByTime(110)
      now += 1_000
      fake.children[index].emit("exit")
      vi.advanceTimersByTime(100)
    }
    expect(fake.errors).toHaveLength(0)
    expect(fake.children).toHaveLength(4)
    fake.source.stop()
  })
})
