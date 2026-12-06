import { afterEach, describe, expect, it, vi } from "vitest"
import { AndroidManager } from "./manager"
import type { FrameSource } from "./stream"
import type {
  AndroidBackend,
  AndroidSession,
  AndroidTouch,
} from "./types"

const session: AndroidSession = {
  avd: "planner_phone",
  serial: "emulator-5554",
  display: { width: 1080, height: 2400, density: 420 },
  discovery: {
    serial: "emulator-5554",
    avd: "planner_phone",
    grpcPort: 8556,
    token: "secret",
  },
}

const UI_XML = `<hierarchy rotation="0"><node index="0" text="" resource-id="" class="android.widget.FrameLayout" clickable="false" enabled="true" focused="false" bounds="[0,0][1080,2400]"><node index="0" text="Network &amp; internet" resource-id="android:id/title" class="android.widget.TextView" clickable="false" enabled="true" focused="false" bounds="[189,770][625,841]" /><node index="1" text="" resource-id="com.android.settings:id/account_avatar" class="android.widget.ImageView" content-desc="Profile picture, double tap to open Google Account" clickable="true" enabled="true" focused="false" bounds="[900,100][1000,200]" /></node></hierarchy>`

type FakeInput = {
  sent: AndroidTouch[]
  closed: boolean
  send(touches: AndroidTouch[]): void
  close(): void
}

function fakeBackend() {
  const touches: AndroidTouch[] = []
  const inputs: FakeInput[] = []
  const calls = {
    attaches: 0,
    detached: 0,
    shutdowns: 0,
    deletes: [] as string[],
    renames: [] as Array<{ name: string; newName: string }>,
    wipes: [] as string[],
    types: [] as string[],
    buttons: [] as string[],
    keys: [] as number[],
    rotations: [] as string[],
    urls: [] as string[],
    launches: [] as string[],
    installs: [] as string[],
    frameStarts: 0,
  }
  const videos: Array<{
    kind: "scrcpy" | "screenrecord"
    options: import("./types").AndroidVideoOptions
    stopped: number
  }> = []
  let failNext = false
  let png:
    | {
        width: number
        onFrame: (data: Buffer) => void
        onError: (error: Error) => void
      }
    | undefined
  let pngStopped = 0
  const backend: AndroidBackend = {
    status: async () => ({ adb: true, emulator: true }),
    list: async () => [
      {
        name: "planner_phone",
        runtime: "API 36",
        serial: "emulator-5554",
        state: "Running",
        booted: true,
      },
    ],
    startVideo: async (_session, kind, options) => {
      const video = { kind, options, stopped: 0 }
      videos.push(video)
      return {
        kind,
        stop: () => {
          video.stopped += 1
        },
      }
    },
    getClipboard: async () => "clipboard text",
    setClipboard: async () => undefined,
    attach: async () => {
      calls.attaches += 1
      return session
    },
    detach: async () => {
      calls.detached += 1
    },
    shutdown: async () => {
      calls.shutdowns += 1
    },
    deleteAvd: async (name) => {
      calls.deletes.push(name)
    },
    renameAvd: async (name, newName) => {
      calls.renames.push({ name, newName })
    },
    wipeAvd: async (name) => {
      calls.wipes.push(name)
    },
    frames: (_session, options) => {
      calls.frameStarts += 1
      png = options
      return () => {
        pngStopped += 1
      }
    },
    screenshot: async () => ({
      png: Buffer.from("png"),
      width: 1080,
      height: 2400,
      pixelWidth: 540,
      pixelHeight: 1200,
      scale: 2.625,
    }),
    input: () => {
      const input: FakeInput = {
        closed: false,
        sent: [],
        send: (values) => {
          if (failNext) {
            failNext = false
            input.closed = true
            throw new Error("input died")
          }
          input.sent.push(...values)
          touches.push(...values)
        },
        close: () => {
          input.closed = true
        },
      }
      inputs.push(input)
      return input
    },
    typeText: async (_session, text) => {
      calls.types.push(text)
    },
    button: async (_session, name) => {
      calls.buttons.push(name)
    },
    key: async (_session, code) => {
      calls.keys.push(code)
    },
    rotate: async (_session, direction) => {
      calls.rotations.push(direction)
      return { width: 2400, height: 1080, density: 420 }
    },
    dumpUi: async () => UI_XML,
    openUrl: async (_session, url) => {
      calls.urls.push(url)
    },
    launch: async (_session, packageName) => {
      calls.launches.push(packageName)
    },
    install: async (_session, path) => {
      calls.installs.push(path)
    },
  }
  return {
    backend,
    touches,
    inputs,
    calls,
    videos,
    png: () => png,
    pngStopped: () => pngStopped,
    failNextInput: () => {
      failNext = true
    },
  }
}

function streams(input: { failRestart?: boolean } = {}) {
  const created: Array<{
    source: FrameSource
    disposed: number
    listen: number
    stop?: () => void
    restarts: number
    reconnect?: () => void
  }> = []
  const createStream = (
    source: FrameSource,
    options?: { onClientReconnect?: () => void },
  ) => {
    const entry: (typeof created)[number] = {
      source,
      disposed: 0,
      listen: 0,
      restarts: 0,
      reconnect: options?.onClientReconnect,
    }
    created.push(entry)
    return {
      listen: async () => {
        entry.listen += 1
        entry.stop = await source.start(
          () => undefined,
          () => undefined,
        )
      },
      url: (epoch: number) => `http://stream/${created.length}?e=${epoch}`,
      dispose: () => {
        entry.disposed += 1
        entry.stop?.()
      },
      restartSource: () => {
        entry.restarts += 1
        return input.failRestart
          ? Promise.reject(new Error("source restart failed"))
          : Promise.resolve()
      },
    }
  }
  return { created, createStream }
}

describe("AndroidManager", () => {
  it("attaches, exposes the frame URL, and detaches without killing the emulator", async () => {
    const fake = fakeBackend()
    const output = streams()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: output.createStream,
    })
    await manager.init()
    const state = await manager.attach({ id: "planner_phone" })
    expect(state.attached).toMatchObject({
      name: "planner_phone",
      serial: "emulator-5554",
      booted: true,
    })
    expect(state.display).toEqual({ width: 1080, height: 2400, density: 420 })
    expect(state.streamUrl).toContain("http://stream/1")
    expect(output.created[0].listen).toBe(1)
    await manager.detach()
    expect(manager.state().attached).toBeUndefined()
    expect(fake.calls.detached).toBe(1)
    expect(fake.calls.shutdowns).toBe(0)
    expect(output.created[0].disposed).toBe(1)
  })

  it("cancels a boot by aborting and rejecting with Boot cancelled", async () => {
    const fake = fakeBackend()
    let aborted = false
    let started: () => void = () => undefined
    const attachingStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    fake.backend.attach = ({ signal }) => {
      started()
      return new Promise<AndroidSession>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          aborted = true
          reject(new Error("Boot cancelled"))
        })
      })
    }
    const manager = new AndroidManager({ backend: fake.backend, width: 540 })
    await manager.init()
    const attaching = manager.attach({ id: "planner_phone" })
    await attachingStarted
    manager.cancelBoot()
    await expect(attaching).rejects.toThrow("Boot cancelled")
    expect(aborted).toBe(true)
    expect(manager.state().attached).toBeUndefined()
  })

  it("maps percent touches to display pixels and lifts on release", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.touchDown(0.5, 0.25, "percent")
    await manager.touchMove(0.75, 0.5, "percent")
    await manager.touchUp(0.75, 0.5, "percent")
    await manager.drainTouch()
    expect(fake.touches).toEqual([
      { x: 540, y: 600, id: 0, pressure: 1 },
      { x: 810, y: 1200, id: 0, pressure: 1 },
      { x: 810, y: 1200, id: 0, pressure: 0 },
    ])
  })

  it("sends two-finger paths with separate pointer ids and lifts both", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.touch2Path(
      [
        { x1: 0.5, y1: 0.25, x2: 0.75, y2: 0.5 },
        { x1: 0.6, y1: 0.3, x2: 0.8, y2: 0.6, dtMs: 1 },
      ],
      "percent",
    )
    expect(fake.touches).toEqual([
      { x: 540, y: 600, id: 0, pressure: 1 },
      { x: 810, y: 1200, id: 1, pressure: 1 },
      { x: 648, y: 720, id: 0, pressure: 0 },
      { x: 864, y: 1440, id: 1, pressure: 0 },
    ])
  })

  it("reopens a dead input and sends a lift at the last point", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.touchDown(0.5, 0.5, "percent")
    fake.failNextInput()
    await manager.touchMove(0.6, 0.6, "percent")
    await manager.drainTouch()
    expect(fake.inputs).toHaveLength(2)
    expect(fake.inputs[1].sent).toEqual([
      { x: 648, y: 1440, id: 0, pressure: 0 },
    ])
    expect(fake.touches.at(-1)).toEqual({ x: 648, y: 1440, id: 0, pressure: 0 })
  })

  it("restarts the frame stream and changes the URL when the width changes", async () => {
    const fake = fakeBackend()
    const output = streams()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: output.createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    const before = manager.state().streamUrl
    await manager.setWidth(720)
    const after = manager.state().streamUrl
    expect(after).not.toBe(before)
    expect(output.created).toHaveLength(2)
    expect(output.created[0].disposed).toBe(1)
  })

  it("delegates key events", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.key(66)
    expect(fake.calls.keys).toEqual([66])
  })

  it("rotates and restarts the video source", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    const state = await manager.rotate("left")
    expect(fake.calls.rotations).toEqual(["left"])
    expect(state.display).toEqual({ width: 2400, height: 1080, density: 420 })
    expect(fake.videos).toHaveLength(2)
  })

  it("describes the UI and taps a ref at its center", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    const described = JSON.parse(await manager.describe(true)) as {
      rows: Array<{ ref: string; text: string }>
    }
    expect(described.rows.map((row) => row.ref)).toEqual(["e1", "e2"])
    expect(described.rows[0].text).toBe("Network & internet")

    await manager.tapTarget("e1")
    expect(fake.touches.at(-1)).toMatchObject({ x: 407, y: 806 })
  })

  it("includes containers in tree mode and rejects stale refs", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    const tree = JSON.parse(await manager.describe(false)) as {
      rows: Array<{ ref: string }>
    }
    expect(tree.rows).toHaveLength(3)
    await expect(manager.tapTarget("e99")).rejects.toThrow("describe")
  })

  it("delegates screenshots and app actions", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    expect((await manager.screenshot()).png).toEqual(Buffer.from("png"))
    await manager.type("hello")
    await manager.button("back")
    await manager.openUrl("https://example.com")
    await manager.launch("com.android.settings")
    await manager.install("/tmp/app.apk")
    expect(fake.calls.types).toEqual(["hello"])
    expect(fake.calls.buttons).toEqual(["back"])
    expect(fake.calls.urls).toEqual(["https://example.com"])
    expect(fake.calls.launches).toEqual(["com.android.settings"])
    expect(fake.calls.installs).toEqual(["/tmp/app.apk"])
  })

  it("shuts down the attached emulator and clears state", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.shutdown()
    expect(fake.calls.shutdowns).toBe(1)
    expect(manager.state().attached).toBeUndefined()
  })

  it("restarts by shutting down and reattaching the same AVD", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.restart()
    expect(fake.calls.shutdowns).toBe(1)
    expect(fake.calls.attaches).toBe(2)
    expect(manager.state().attached?.name).toBe("planner_phone")
  })

  it("shuts down and deletes an AVD", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.deleteAvd("planner_phone")
    expect(fake.calls.shutdowns).toBe(1)
    expect(fake.calls.deletes).toEqual(["planner_phone"])
    expect(manager.state().attached).toBeUndefined()
  })

  it("shuts down and renames an AVD", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.renameAvd("planner_phone", "planner_phone_2")
    expect(fake.calls.shutdowns).toBe(1)
    expect(fake.calls.renames).toEqual([
      { name: "planner_phone", newName: "planner_phone_2" },
    ])
    expect(manager.state().attached).toBeUndefined()
  })

  it("shuts down and wipes an AVD", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.wipeAvd("planner_phone")
    expect(fake.calls.shutdowns).toBe(1)
    expect(fake.calls.wipes).toEqual(["planner_phone"])
    expect(manager.state().attached).toBeUndefined()
  })

  it("treats cancelBoot before attach as a no-op", async () => {
    const manager = new AndroidManager({ backend: fakeBackend().backend, width: 540 })
    await manager.init()
    expect(() => manager.cancelBoot()).not.toThrow()
  })

  it("clears the session when the frame server cannot start", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: () => ({
        listen: async () => {
          throw new Error("listen failed")
        },
        url: () => "",
        dispose: () => undefined,
      }),
    })
    await manager.init()
    await expect(manager.attach({ id: "planner_phone" })).rejects.toThrow(
      "listen failed",
    )
    expect(manager.state().attached).toBeUndefined()
    expect(fake.calls.detached).toBe(1)
  })

  it("detaches a session when the boot is cancelled after the backend returns", async () => {
    const fake = fakeBackend()
    let manager: AndroidManager
    fake.backend.attach = async () => {
      manager.cancelBoot()
      return session
    }
    manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await expect(manager.attach({ id: "planner_phone" })).rejects.toThrow(
      "Boot cancelled",
    )
    expect(fake.calls.detached).toBe(1)
    expect(manager.state().attached).toBeUndefined()
  })

  it("rejects an agent tap when the input stream is already closed", async () => {
    const fake = fakeBackend()
    fake.backend.input = () => ({
      closed: true,
      send: () => undefined,
      close: () => undefined,
    })
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await expect(manager.tap(0.5, 0.5, "percent")).rejects.toThrow(
      /input stream/i,
    )
  })

  it("keeps the old stream when a width restart cannot listen", async () => {
    const fake = fakeBackend()
    let created = 0
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: (source) => {
        created += 1
        if (created > 1) {
          return {
            listen: async () => {
              throw new Error("listen failed")
            },
            url: () => "http://bad",
            dispose: () => undefined,
          }
        }
        return {
          listen: async () => undefined,
          url: (epoch: number) => `http://good?e=${epoch}`,
          dispose: () => undefined,
        }
      },
    })
    await manager.init()
    const state = await manager.attach({ id: "planner_phone" })
    const before = state.streamUrl
    await expect(manager.setWidth(720)).rejects.toThrow("listen failed")
    expect(manager.state().streamUrl).toBe(before)
  })

  it("reports gRPC health from the backend", async () => {
    const fake = fakeBackend()
    let healthy = true
    fake.backend.connected = () => healthy
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    expect(manager.state().gRPC).toBe(false)
    await manager.attach({ id: "planner_phone" })
    expect(manager.state().gRPC).toBe(true)
    healthy = false
    expect(manager.state().gRPC).toBe(false)
  })

  it("surfaces a frame-source error and clears it on the next frame", async () => {
    const fake = fakeBackend()
    let fail: ((error: Error) => void) | undefined
    let emit: ((png: Buffer) => void) | undefined
    fake.backend.frames = (_session, options) => {
      fail = options.onError
      emit = options.onFrame
      return () => undefined
    }
    const manager = new AndroidManager({ backend: fake.backend, width: 540 })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.setVideo("png")
    try {
      fail!(new Error("frame stream died"))
      expect(manager.state().error).toBe("frame stream died")
      emit!(Buffer.from("png"))
      expect(manager.state().error).toBeUndefined()
    } finally {
      manager.dispose()
    }
  })

  it("starts scrcpy and exposes the video kind", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    const state = await manager.attach({ id: "planner_phone" })
    expect(state.video).toBe("scrcpy")
    expect(fake.videos[0]?.kind).toBe("scrcpy")
    expect(fake.videos[0]?.options.width).toBe(540)
  })

  it("falls back to screenrecord when scrcpy cannot start", async () => {
    const fake = fakeBackend()
    fake.backend.startVideo = async (_session, kind) => {
      if (kind === "scrcpy") throw new Error("no scrcpy")
      return { kind: "screenrecord", stop: () => undefined }
    }
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    expect((await manager.attach({ id: "planner_phone" })).video).toBe(
      "screenrecord",
    )
  })

  it("falls back to PNG when both video backends fail", async () => {
    const fake = fakeBackend()
    fake.backend.startVideo = async () => {
      throw new Error("no video")
    }
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    expect((await manager.attach({ id: "planner_phone" })).video).toBe("png")
    expect(fake.calls.frameStarts).toBe(1)
  })

  it("falls back after the first-frame timeout", async () => {
    vi.useFakeTimers()
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      firstFrameTimeoutMs: 25,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    expect(manager.state().video).toBe("scrcpy")
    await vi.advanceTimersByTimeAsync(30)
    expect(manager.state().video).toBe("screenrecord")
    vi.useRealTimers()
  })

  it("falls back when a live video source errors", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    fake.videos[0].options.onFirstFrame?.()
    fake.videos[0].options.onError(new Error("scrcpy died"))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(manager.state().video).toBe("screenrecord")
    expect(fake.videos[0].stopped).toBe(1)
  })

  it("switches to PNG on request and stops the video source", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    expect((await manager.setVideo("png")).video).toBe("png")
    expect(fake.calls.frameStarts).toBe(1)
    expect(fake.videos[0].stopped).toBe(1)
  })

  it("retries a forced PNG switch after a failed restart", async () => {
    const fake = fakeBackend()
    let starts = 0
    let failNext = true
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: (source) => ({
        listen: async () => {
          starts += 1
          if (starts === 2 && failNext) {
            failNext = false
            throw new Error("png stream failed")
          }
          await source.start(
            () => undefined,
            () => undefined,
          )
        },
        url: () => "http://stream",
        dispose: () => undefined,
      }),
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await expect(manager.setVideo("png")).rejects.toThrow("png stream failed")
    await manager.setVideo("png")
    expect(starts).toBe(3)
    expect(manager.state().video).toBe("png")
  })

  it("restarts H.264 when the bitrate changes", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    const before = manager.state().streamUrl
    await manager.setVideoSettings(540, 8_000_000)
    expect(manager.state().streamUrl).not.toBe(before)
    expect(fake.videos).toHaveLength(2)
    expect(fake.videos[1].options.bitrate).toBe(8_000_000)
  })

  it("does not restart PNG for a bitrate-only change", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await manager.setVideo("png")
    const starts = fake.calls.frameStarts
    await manager.setVideoSettings(540, 8_000_000)
    expect(fake.calls.frameStarts).toBe(starts)
  })

  it("aborts a pending video start on detach", async () => {
    const fake = fakeBackend()
    let started: () => void = () => undefined
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })
    fake.backend.startVideo = (_session, _kind, options) =>
      new Promise((_resolve, reject) => {
        started()
        options.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        )
      })
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    const attaching = manager.attach({ id: "planner_phone" })
    await startedPromise
    await manager.detach()
    await expect(attaching).rejects.toThrow("Boot cancelled")
    expect(manager.state().attached).toBeUndefined()
  })

  it("does not publish a fallback after detach during the first-frame timeout", async () => {
    vi.useFakeTimers()
    const fake = fakeBackend()
    let resolveScreenrecord:
      | ((source: { kind: "screenrecord"; stop: () => void }) => void)
      | undefined
    fake.backend.startVideo = (_session, kind, options) => {
      if (kind === "scrcpy") {
        return Promise.resolve({ kind: "scrcpy", stop: () => undefined })
      }
      return new Promise((resolve) => {
        resolveScreenrecord = resolve
        options.signal?.addEventListener("abort", () => {
          // The manager must still discard the resolved source.
        })
      })
    }
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      firstFrameTimeoutMs: 10,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    await vi.advanceTimersByTimeAsync(15)
    await manager.detach()
    resolveScreenrecord?.({ kind: "screenrecord", stop: () => undefined })
    await vi.advanceTimersByTimeAsync(0)
    expect(manager.state().attached).toBeUndefined()
    expect(manager.state().video).toBeUndefined()
    expect(manager.state().streamUrl).toBeUndefined()
    vi.useRealTimers()
  })

  it("restarts the current H.264 source when a pane client reconnects", async () => {
    const fake = fakeBackend()
    const output = streams()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: output.createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    output.created[0].reconnect?.()
    expect(output.created[0].restarts).toBe(1)
  })

  it("reattaches when a failed fallback left no stream", async () => {
    vi.useFakeTimers()
    const fake = fakeBackend()
    let hang = false
    fake.backend.startVideo = (_session, kind) => {
      if (kind === "scrcpy") {
        return Promise.resolve({ kind: "scrcpy", stop: () => undefined })
      }
      if (hang) return new Promise(() => undefined)
      return Promise.resolve({ kind: "screenrecord", stop: () => undefined })
    }
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      firstFrameTimeoutMs: 10,
      createStream: streams().createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    hang = true
    await vi.advanceTimersByTimeAsync(15)
    expect(manager.state().video).toBeUndefined()
    expect(manager.state().streamUrl).toBeUndefined()
    const state = await manager.attach({ id: "planner_phone" })
    expect(state.video).toBe("scrcpy")
    vi.useRealTimers()
  })

  it("falls back when a pane reconnect restart fails", async () => {
    const fake = fakeBackend()
    const output = streams({ failRestart: true })
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: output.createStream,
    })
    await manager.init()
    await manager.attach({ id: "planner_phone" })
    output.created[0].reconnect?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(manager.state().video).toBe("screenrecord")
    expect(output.created[0].disposed).toBe(1)
  })

  it("clears the ready phase after attach", async () => {
    const fake = fakeBackend()
    const manager = new AndroidManager({
      backend: fake.backend,
      width: 540,
      createStream: streams().createStream,
    })
    await manager.init()
    const state = await manager.attach({ id: "planner_phone" })
    expect(state.phase).toBeUndefined()
  })
})
