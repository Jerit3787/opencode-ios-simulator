import { describe, expect, it } from "vitest"
import { SimulatorManager } from "./manager"
import type {
  AndroidBackend,
  AndroidInput,
  AndroidSession,
} from "./android/types"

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

function fakeAndroid() {
  const calls = {
    detached: 0,
    shutdowns: 0,
    touches: [] as Array<{ x: number; y: number }>,
    buttons: [] as string[],
    keys: [] as number[],
    rotations: [] as string[],
    widths: [] as number[],
    videos: [] as Array<{ kind: string; width: number; bitrate: number }>,
    keyboards: [] as boolean[],
    clipboard: "",
  }
  const input: AndroidInput = {
    closed: false,
    send: (touches) => {
      for (const touch of touches) calls.touches.push({ x: touch.x, y: touch.y })
    },
    close: () => undefined,
  }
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
      calls.videos.push({
        kind,
        width: options.width,
        bitrate: options.bitrate,
      })
      return { kind, stop: () => undefined }
    },
    getClipboard: async () => calls.clipboard,
    setClipboard: async (_session, text) => {
      calls.clipboard = text
    },
    setSoftwareKeyboard: async (_session, visible) => {
      calls.keyboards.push(visible)
    },
    attach: async () => session,
    detach: async () => {
      calls.detached += 1
    },
    shutdown: async () => {
      calls.shutdowns += 1
    },
    frames: () => () => undefined,
    screenshot: async () => ({
      png: Buffer.from("png"),
      width: 1080,
      height: 2400,
      pixelWidth: 540,
      pixelHeight: 1200,
      scale: 2.625,
    }),
    input: () => input,
    typeText: async () => undefined,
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
    openUrl: async () => undefined,
    launch: async () => undefined,
    install: async () => undefined,
  }
  return { backend, calls, input }
}

describe("SimulatorManager Android facade", () => {
  it("maps an attached Android AVD into the shared device shape", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      const state = manager.state()
      expect(state.kind).toBe("android")
      expect(state.attached).toEqual({
        id: "planner_phone",
        kind: "android",
        serial: "emulator-5554",
        name: "planner_phone",
        runtime: "API 36",
        state: "Running",
        booted: true,
      })
      expect(state.display).toEqual({
        width: 1080,
        height: 2400,
        scale: 2.625,
        orientation: "portrait",
      })
      expect(state.axe).toBeUndefined()
      expect(state.liveTouch).toBe(true)
      expect(state.recording).toBe(false)
      expect(state.settings.androidWidth).toBe(540)
    } finally {
      manager.dispose()
    }
  })

  it("hides the on-screen keyboard after attaching", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      expect(fake.calls.keyboards).toEqual([false])
    } finally {
      manager.dispose()
    }
  })

  it("delegates Android buttons, touches, screenshots, and width changes", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.button("back")
      await manager.touchDown(0.5, 0.5, "percent")
      await manager.touchUp(0.5, 0.5, "percent")
      const frame = await manager.captureFrame()
      expect(frame.png).toBe(Buffer.from("png").toString("base64"))
      await manager.setSettings(undefined, undefined, 720)
      expect(manager.state().settings.androidWidth).toBe(720)
      expect(fake.calls.buttons).toEqual(["back"])
      expect(fake.calls.touches).toEqual([
        { x: 540, y: 1200 },
        { x: 540, y: 1200 },
      ])
    } finally {
      manager.dispose()
    }
  })

  it("previews frames with a reusable token and data URL", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      const first = await manager.captureFramePreview()
      expect(first.unchanged).toBeUndefined()
      expect(first.token).toBeTruthy()
      expect(first.png).toBe(
        `data:image/png;base64,${Buffer.from("png").toString("base64")}`,
      )
      const second = await manager.captureFramePreview(first.token)
      expect(second.unchanged).toBe(true)
      expect(second.png).toBe("")
      expect(second.token).toBe(first.token)
      const reopened = await manager.captureFramePreview()
      expect(reopened.unchanged).toBeUndefined()
      expect(reopened.png).toBe(first.png)
    } finally {
      manager.dispose()
    }
  })

  it("detaches Android without calling an iOS shutdown", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.detach()
      expect(manager.state().attached).toBeUndefined()
      expect(fake.calls.detached).toBe(1)
      expect(fake.calls.shutdowns).toBe(0)
    } finally {
      manager.dispose()
    }
  })

  it("shuts down an attached Android emulator", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.shutdown()
      expect(fake.calls.shutdowns).toBe(1)
      expect(manager.state().attached).toBeUndefined()
    } finally {
      manager.dispose()
    }
  })

  it("cancels an Android boot without going through the action queue", async () => {
    const fake = fakeAndroid()
    let started: () => void = () => undefined
    const waiting = new Promise<void>((resolve) => {
      started = resolve
    })
    fake.backend.attach = ({ signal }) => {
      started()
      return new Promise<AndroidSession>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("Boot cancelled")))
      })
    }
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      const attaching = manager.human("attach", () =>
        manager.attach({ kind: "android", id: "planner_phone" }),
      )
      await waiting
      manager.cancelBoot()
      await expect(attaching).rejects.toThrow("Boot cancelled")
    } finally {
      manager.dispose()
    }
  })

  it("maps Android AVDs to the shared device shape", async () => {
    const { toAndroidDevice } = await import("./manager")
    expect(
      toAndroidDevice({
        name: "planner_phone",
        runtime: "API 36",
        serial: "emulator-5554",
        state: "Running",
        booted: true,
      }),
    ).toEqual({
      id: "planner_phone",
      kind: "android",
      serial: "emulator-5554",
      name: "planner_phone",
      runtime: "API 36",
      state: "Running",
      booted: true,
    })
  })

  it("routes key events to the Android backend", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.key(66)
      expect(fake.calls.keys).toEqual([66])
    } finally {
      manager.dispose()
    }
  })

  it("routes rotation to the Android backend", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.rotate("left")
      expect(fake.calls.rotations).toEqual(["left"])
      expect(manager.state().display?.width).toBe(2400)
      expect(manager.state().display?.orientation).toBe("landscape")
    } finally {
      manager.dispose()
    }
  })

  it("reads and writes the Android clipboard", async () => {
    const { backend, calls } = fakeAndroid()
    const manager = new SimulatorManager({ android: backend })
    await manager.init()
    await manager.attach({ kind: "android", id: "planner_phone" })
    await manager.setDeviceClipboard("hello clipboard")
    expect(calls.clipboard).toBe("hello clipboard")
    expect(await manager.deviceClipboard()).toBe("hello clipboard")
  })

  it("routes accessibility describe and ref taps to Android", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      const described = JSON.parse(await manager.describe(true)) as {
        rows: Array<{ ref: string }>
      }
      expect(described.rows[0].ref).toBe("e1")
      await manager.tapTarget({ ref: "e1" })
      expect(fake.calls.touches.at(-1)).toMatchObject({ x: 407, y: 806 })
    } finally {
      manager.dispose()
    }
  })

  it("restarts Android video on a bitrate change", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      await manager.setSettings(undefined, 8_000_000)
      expect(fake.calls.videos.at(-1)).toMatchObject({
        kind: "scrcpy",
        width: 540,
        bitrate: 8_000_000,
      })
    } finally {
      manager.dispose()
    }
  })

  it("switches Android video to PNG through the facade", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      await manager.attach({ kind: "android", id: "planner_phone" })
      const state = await manager.setVideo("png")
      expect(state.android?.video).toBe("png")
    } finally {
      manager.dispose()
    }
  })

  it("lists Android devices without asking for iOS devices", async () => {
    const fake = fakeAndroid()
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      const devices = await manager.list("android")
      expect(devices).toHaveLength(1)
      expect(devices[0].kind).toBe("android")
    } finally {
      manager.dispose()
    }
  })

  it("detaches an in-flight Android boot through the Android branch", async () => {
    const fake = fakeAndroid()
    let started: () => void = () => undefined
    const waiting = new Promise<void>((resolve) => {
      started = resolve
    })
    fake.backend.attach = ({ signal }) => {
      started()
      return new Promise<AndroidSession>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("Boot cancelled")))
      })
    }
    const manager = new SimulatorManager({ android: fake.backend })
    await manager.init()
    try {
      const attaching = manager.attach({ kind: "android", id: "planner_phone" })
      await waiting
      await manager.detach()
      await expect(attaching).rejects.toThrow("Boot cancelled")
      expect(manager.state().attached).toBeUndefined()
    } finally {
      manager.dispose()
    }
  })
})
