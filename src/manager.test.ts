import { describe, expect, it, vi } from "vitest"
import { DEFAULT_STREAM_SETTINGS, type StreamSettings } from "./settings"
import { SimulatorManager } from "./manager"
import { SimulatorStream } from "./stream"

describe("SimulatorManager settings", () => {
  it("starts with defaults", () => {
    const manager = new SimulatorManager()
    expect(manager.state().settings).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("normalizes, applies, and persists", async () => {
    const saved: StreamSettings[] = []
    const manager = new SimulatorManager({
      saveSettings: async (value) => {
        saved.push(value)
      },
    })
    const state = await manager.setSettings(0.75, 6_000_000)
    expect(state.settings).toEqual({ scale: 0.75, bitrate: 6_000_000, androidWidth: 540, macClipboard: true })
    expect(saved).toEqual([{ scale: 0.75, bitrate: 6_000_000, androidWidth: 540, macClipboard: true }])
  })

  it("clamps incoming values", async () => {
    const manager = new SimulatorManager()
    const state = await manager.setSettings(99, 1)
    expect(state.settings).toEqual({ scale: 1, bitrate: 2_000_000, androidWidth: 540, macClipboard: true })
  })

  it("updates only provided fields", async () => {
    const manager = new SimulatorManager()
    await manager.setSettings(0.75, 6_000_000)
    const state = await manager.setSettings(undefined, 8_000_000)
    expect(state.settings).toEqual({ scale: 0.75, bitrate: 8_000_000, androidWidth: 540, macClipboard: true })
  })

  it("persists and applies the Android width", async () => {
    const saved: StreamSettings[] = []
    const manager = new SimulatorManager({
      saveSettings: async (value) => {
        saved.push(value)
      },
    })
    const state = await manager.setSettings(undefined, undefined, 720)
    expect(state.settings.androidWidth).toBe(720)
    expect(saved[0]).toEqual({ scale: 0.5, bitrate: 4_000_000, androidWidth: 720, macClipboard: true })
  })

  it("applies the setting when persistence fails", async () => {
    const manager = new SimulatorManager({
      saveSettings: async () => {
        throw new Error("disk full")
      },
    })
    const state = await manager.setSettings(0.25, 2_000_000)
    expect(state.settings).toEqual({ scale: 0.25, bitrate: 2_000_000, androidWidth: 540, macClipboard: true })
    expect(state.error).toContain("disk full")
  })

  it("loads stored settings during init", async () => {
    const manager = new SimulatorManager({
      loadSettings: async () => ({ scale: 0.35, bitrate: 8_000_000 }),
    })
    await manager.init()
    try {
      expect(manager.state().settings).toEqual({ scale: 0.35, bitrate: 8_000_000, androidWidth: 540, macClipboard: true })
    } finally {
      manager.dispose()
    }
  })

  it("normalizes corrupt stored settings during init", async () => {
    const manager = new SimulatorManager({
      loadSettings: async () => ({ scale: "nope", bitrate: 99_000_000 }),
    })
    await manager.init()
    try {
      expect(manager.state().settings).toEqual({ scale: 0.5, bitrate: 12_000_000, androidWidth: 540, macClipboard: true })
    } finally {
      manager.dispose()
    }
  })

  it("toggles the software keyboard through the native helper", async () => {
    const manager = new SimulatorManager()
    const calls: boolean[] = []
    const internals = manager as unknown as {
      attached: {
        device: {
          udid: string
          name: string
          runtime: string
          state: string
          booted: boolean
        }
        display: {
          width: number
          height: number
          scale: number
          orientation: string
        }
      }
      hid: {
        closed: boolean
        udid: string
        keyboard: (enabled: boolean) => Promise<void>
        dispose: () => void
      }
    }
    internals.attached = {
      device: {
        udid: "UDID",
        name: "iPhone 17",
        runtime: "iOS 27.2",
        state: "Booted",
        booted: true,
      },
      display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
    }
    internals.hid = {
      closed: false,
      udid: "UDID",
      keyboard: async (enabled) => {
        calls.push(enabled)
      },
      dispose: () => {},
    }
    try {
      await manager.setSoftwareKeyboard(false)
      expect(calls).toEqual([true])
      await manager.setSoftwareKeyboard(false)
      expect(calls).toEqual([true])
      await manager.setSoftwareKeyboard(true)
      expect(calls).toEqual([true, false])
    } finally {
      manager.dispose()
    }
  })

  it("applies the hidden keyboard default and ignores helper failures", async () => {
    const manager = new SimulatorManager()
    const calls: boolean[] = []
    const internals = manager as unknown as {
      attached: {
        device: {
          udid: string
          name: string
          runtime: string
          state: string
          booted: boolean
        }
        display: {
          width: number
          height: number
          scale: number
          orientation: string
        }
      }
      applyDefaultKeyboard: (helper: {
        keyboard: (enabled: boolean) => Promise<void>
      }) => Promise<void>
    }
    internals.attached = {
      device: {
        udid: "UDID",
        name: "iPhone 17",
        runtime: "iOS 27.2",
        state: "Booted",
        booted: true,
      },
      display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
    }
    await internals.applyDefaultKeyboard({
      keyboard: async (enabled) => {
        calls.push(enabled)
      },
    })
    expect(calls).toEqual([true])
    await expect(
      internals.applyDefaultKeyboard({
        keyboard: async () => {
          throw new Error("helper unavailable")
        },
      }),
    ).resolves.toBeUndefined()
    manager.dispose()
  })

  it("syncs the Mac clipboard before pasting", async () => {
    const manager = new SimulatorManager()
    const clipboard = vi.spyOn(manager, "clipboard").mockResolvedValue("text")
    const combo = vi.spyOn(manager, "keyCombo").mockResolvedValue()
    await manager.paste(true)
    expect(clipboard).toHaveBeenCalledWith("send")
    expect(combo).toHaveBeenCalledWith([227], 25)
    expect(clipboard.mock.invocationCallOrder[0]).toBeLessThan(
      combo.mock.invocationCallOrder[0]!,
    )
    clipboard.mockClear()
    combo.mockClear()
    await manager.paste(false)
    expect(clipboard).not.toHaveBeenCalled()
    expect(combo).toHaveBeenCalledWith([227], 25)
    manager.dispose()
  })

  it("uses defaults when loading stored settings fails", async () => {
    const manager = new SimulatorManager({
      loadSettings: async () => {
        throw new Error("storage offline")
      },
    })
    await manager.init()
    try {
      expect(manager.state().settings).toEqual(DEFAULT_STREAM_SETTINGS)
    } finally {
      manager.dispose()
    }
  })

  it("changes the stream URL when settings change", async () => {
    const manager = new SimulatorManager()
    const internals = manager as unknown as {
      stream: SimulatorStream
      attached: {
        device: {
          udid: string
          name: string
          runtime: string
          state: string
          booted: boolean
        }
        display: {
          width: number
          height: number
          scale: number
          orientation: string
        }
      }
    }
    internals.stream = new SimulatorStream()
    internals.attached = {
      device: {
        udid: "UDID",
        name: "iPhone 17",
        runtime: "iOS 27.0",
        state: "Booted",
        booted: true,
      },
      display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
    }

    const before = manager.state().streamUrl
    const beforeHls = manager.state().streamHlsUrl
    const beforeSurface = manager.state().streamSurfaceUrl
    const unchanged = await manager.setSettings(0.5, 4_000_000)
    expect(unchanged.streamUrl).toBe(before)
    expect(unchanged.streamHlsUrl).toBe(beforeHls)
    expect(unchanged.streamSurfaceUrl).toBe(beforeSurface)
    expect(beforeHls).toContain("/stream.m3u8")
    expect(beforeSurface).toContain("/stream-ws")
    expect(beforeSurface).toContain("dw=402")
    expect(beforeSurface).toContain("dh=874")
    expect(beforeSurface).toContain("ds=3")

    const next = await manager.setSettings(0.75, 6_000_000)
    expect(before).toContain("scale=0.5")
    expect(before).toContain("bitrate=4000000")
    expect(next.streamUrl).toContain("scale=0.75")
    expect(next.streamUrl).toContain("bitrate=6000000")
    expect(next.streamUrl).not.toBe(before)
    expect(next.streamHlsUrl).toContain("scale=0.75")
    expect(next.streamHlsUrl).toContain("bitrate=6000000")
    expect(next.streamHlsUrl).not.toBe(beforeHls)
    expect(next.streamSurfaceUrl).toContain("scale=0.75")
    expect(next.streamSurfaceUrl).toContain("bitrate=6000000")
    expect(next.streamSurfaceUrl).not.toBe(beforeSurface)
  })
})

describe("SimulatorManager posture", () => {
  type FakeHid = {
    closed: boolean
    udid: string
    posture: () => Promise<{ degrees: number }>
    setPosture: (degrees: number) => Promise<{ degrees: number }>
    dispose: () => void
  }

  function postureManager(degrees = 90) {
    const manager = new SimulatorManager()
    const internals = manager as unknown as {
      attached?: {
        device: {
          udid: string
          name: string
          runtime: string
          state: string
          booted: boolean
        }
        display: {
          width: number
          height: number
          scale: number
          orientation: string
        }
      }
      androidAttached?: boolean
      hid?: FakeHid
    }
    internals.attached = {
      device: {
        udid: "UDID",
        name: "iPhone Duo",
        runtime: "iOS 27.2",
        state: "Booted",
        booted: true,
      },
      display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
    }
    const calls: number[] = []
    internals.hid = {
      closed: false,
      udid: "UDID",
      posture: async () => ({ degrees }),
      setPosture: async (value) => {
        calls.push(value)
        return { degrees: value }
      },
      dispose: () => {},
    }
    return { manager, internals, calls }
  }

  it("reports closed, half-open, and open states with the lit screen", async () => {
    for (const [degrees, state, litScreen] of [
      [0, "closed", "outer"],
      [90, "half_open", "inner"],
      [180, "open", "inner"],
    ] as const) {
      const { manager } = postureManager(degrees)
      await expect(manager.posture()).resolves.toEqual({
        degrees,
        state,
        litScreen,
      })
      manager.dispose()
    }
  })

  it("maps named states to angles and passes half-open angles through", async () => {
    const { manager, calls } = postureManager()
    await manager.setPosture("closed")
    await manager.setPosture("open")
    await manager.setPosture("half_open")
    await manager.setPosture("half_open", 120)
    expect(calls).toEqual([0, 180, 90, 120])
    manager.dispose()
  })

  it("rejects angles outside 0..180 before calling the helper", async () => {
    const { manager, calls } = postureManager()
    await expect(manager.setPosture("half_open", 181)).rejects.toThrow(
      "between 0 and 180",
    )
    await expect(manager.setPosture("half_open", Number.NaN)).rejects.toThrow(
      "between 0 and 180",
    )
    expect(calls).toEqual([])
    manager.dispose()
  })

  it("translates a missing-hinge failure", async () => {
    const { manager, internals } = postureManager()
    internals.hid!.posture = async () => {
      throw new Error("unsupported device: no hinge")
    }
    await expect(manager.posture()).rejects.toThrow(
      "Posture works on iPhone Duo simulators.",
    )
    manager.dispose()
  })

  it("refuses posture without an iOS simulator", async () => {
    const manager = new SimulatorManager()
    await expect(manager.posture()).rejects.toThrow("Attach a simulator first")
    const internals = manager as unknown as {
      android?: {
        state: () => { attached?: unknown }
        dispose: () => void
      }
    }
    internals.android = {
      state: () => ({ attached: { id: "planner_phone_17" } }),
      dispose: () => {},
    }
    await expect(manager.setPosture("open")).rejects.toThrow(
      "only available on iPhone Duo simulators",
    )
    manager.dispose()
  })
})
