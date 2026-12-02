import { describe, expect, it, vi } from "vitest"
import type { AndroidBackend } from "./android/types"
import { SimulatorManager } from "./manager"
import type { SimulatorState } from "./rpc"

const mocks = vi.hoisted(() => ({
  listIosRuntimes: vi.fn(async () => [
    {
      id: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      name: "iOS 27.2",
      version: "27.2",
      build: "24B8117",
      deviceTypes: [
        {
          id: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
          name: "iPhone 18 Pro",
        },
      ],
    },
  ]),
  createSimctlDevice: vi.fn(
    async () => "11111111-2222-3333-4444-555555555555",
  ),
}))

vi.mock("./simctl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./simctl")>()),
  listIosRuntimes: mocks.listIosRuntimes,
  createSimctlDevice: mocks.createSimctlDevice,
}))

const IMAGE = "system-images;android-37.0;google_apis_playstore;arm64-v8a"

function fakeAndroid(
  overrides: Partial<AndroidBackend> = {},
): AndroidBackend {
  return {
    status: async () => ({ adb: true, emulator: true }),
    list: async () => [
      {
        name: "Pixel_9",
        runtime: "API 37",
        serial: "emulator-5554",
        state: "Running",
        booted: true,
      },
    ],
    attach: async () => {
      throw new Error("attach should be mocked")
    },
    detach: async () => undefined,
    shutdown: async () => undefined,
    systemImages: async () => [IMAGE],
    deviceProfiles: async () => [{ id: "pixel_9", name: "Pixel 9" }],
    createAvd: async () => undefined,
    ...overrides,
  } as unknown as AndroidBackend
}

describe("SimulatorManager device creation", () => {
  it("maps iOS runtimes and Android choices", async () => {
    const manager = new SimulatorManager({
      android: fakeAndroid(),
    })
    await manager.init()
    try {
      const options = await manager.deviceCreationOptions()
      expect(options.ios).toHaveLength(1)
      expect(options.ios[0]?.id).toBe(
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      )
      expect(options.android.images).toEqual([IMAGE])
      expect(options.android.devices).toEqual([{ id: "pixel_9", name: "Pixel 9" }])
      expect(options.android.error).toBeUndefined()
    } finally {
      manager.dispose()
    }
  })

  it("loads only the requested platform's options", async () => {
    const systemImages = vi.fn(async () => [IMAGE])
    const manager = new SimulatorManager({
      android: fakeAndroid({ systemImages }),
    })
    await manager.init()
    try {
      mocks.listIosRuntimes.mockClear()
      const ios = await manager.deviceCreationOptions("ios")
      expect(ios.ios).toHaveLength(1)
      expect(ios.android.images).toEqual([])
      expect(systemImages).not.toHaveBeenCalled()

      mocks.listIosRuntimes.mockClear()
      const android = await manager.deviceCreationOptions("android")
      expect(android.ios).toEqual([])
      expect(android.android.images).toEqual([IMAGE])
      expect(mocks.listIosRuntimes).not.toHaveBeenCalled()
    } finally {
      manager.dispose()
    }
  })

  it("reloads Android options for each dialog open", async () => {
    const systemImages = vi.fn(async () => [IMAGE])
    const manager = new SimulatorManager({
      android: fakeAndroid({ systemImages }),
    })
    await manager.init()
    try {
      await manager.deviceCreationOptions("android")
      await manager.deviceCreationOptions("android")
      expect(systemImages).toHaveBeenCalledTimes(2)
    } finally {
      manager.dispose()
    }
  })

  it("reports an Android SDK error without failing the options call", async () => {
    const manager = new SimulatorManager({
      android: fakeAndroid({
        systemImages: async () => {
          throw new Error("SDK missing")
        },
      }),
    })
    await manager.init()
    try {
      const options = await manager.deviceCreationOptions()
      expect(options.android.images).toEqual([])
      expect(options.android.devices).toEqual([])
      expect(options.android.error).toContain("SDK missing")
    } finally {
      manager.dispose()
    }
  })

  it("keeps Android available when iOS runtime listing fails", async () => {
    mocks.listIosRuntimes.mockRejectedValueOnce(new Error("simctl missing"))
    const createAvd = vi.fn(async () => undefined)
    const manager = new SimulatorManager({
      android: fakeAndroid({ createAvd }),
    })
    await manager.init()
    try {
      const options = await manager.deviceCreationOptions()
      expect(options.ios).toEqual([])
      expect(options.iosError).toContain("simctl missing")
      expect(options.android.images).toEqual([IMAGE])

      const attach = vi.spyOn(manager, "attach").mockResolvedValue(manager.state())
      await manager.createDevice({
        platform: "android",
        name: "Pixel_9",
        image: IMAGE,
        deviceId: "pixel_9",
      })
      expect(createAvd).toHaveBeenCalled()
      await vi.waitFor(() => expect(attach).toHaveBeenCalled())
    } finally {
      manager.dispose()
    }
  })

  it("returns before the background boot finishes", async () => {
    const manager = new SimulatorManager()
    await manager.init()
    try {
      let finish!: (state: SimulatorState) => void
      const booting = new Promise<SimulatorState>((resolve) => {
        finish = resolve
      })
      const attach = vi.spyOn(manager, "attach").mockReturnValue(booting)
      const state = await manager.createDevice({
        platform: "ios",
        name: "Probe",
        runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      })
      expect(state.attached).toBeUndefined()
      await vi.waitFor(() => expect(attach).toHaveBeenCalled())
      expect(manager.state().busy).toBe(true)
      finish(manager.state())
      await vi.waitFor(() => expect(manager.state().busy).toBe(false))
    } finally {
      manager.dispose()
    }
  })

  it("records a boot failure after creating the device", async () => {
    const manager = new SimulatorManager()
    await manager.init()
    try {
      vi.spyOn(manager, "attach").mockRejectedValue(new Error("boot failed"))
      await manager.createDevice({
        platform: "ios",
        name: "Probe",
        runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      })
      await vi.waitFor(() =>
        expect(manager.state().error).toContain(
          "Created Probe, but it could not boot: boot failed",
        ),
      )
    } finally {
      manager.dispose()
    }
  })

  it("surfaces the iOS listing error when creation cannot validate", async () => {
    mocks.listIosRuntimes.mockRejectedValueOnce(new Error("simctl missing"))
    const manager = new SimulatorManager()
    await manager.init()
    try {
      await expect(
        manager.createDevice({
          platform: "ios",
          name: "Probe",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        }),
      ).rejects.toThrow("simctl missing")
    } finally {
      manager.dispose()
    }
  })

  it("creates and attaches an iOS device", async () => {
    const manager = new SimulatorManager()
    await manager.init()
    try {
      const attach = vi.spyOn(manager, "attach").mockResolvedValue(manager.state())
      const state = await manager.createDevice({
        platform: "ios",
        name: "Probe",
        runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      })
      expect(state.attached).toBeUndefined()
      expect(mocks.createSimctlDevice).toHaveBeenCalledWith(
        "Probe",
        "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      )
      await vi.waitFor(() =>
        expect(attach).toHaveBeenCalledWith({
          kind: "ios",
          id: "11111111-2222-3333-4444-555555555555",
          boot: true,
        }),
      )
    } finally {
      manager.dispose()
    }
  })

  it("creates and attaches an Android device", async () => {
    const createAvd = vi.fn(async () => undefined)
    const manager = new SimulatorManager({
      android: fakeAndroid({ createAvd }),
    })
    await manager.init()
    try {
      const attach = vi.spyOn(manager, "attach").mockResolvedValue(manager.state())
      const state = await manager.createDevice({
        platform: "android",
        name: "Pixel_9",
        image: IMAGE,
        deviceId: "pixel_9",
      })
      expect(state.attached).toBeUndefined()
      expect(createAvd).toHaveBeenCalledWith({
        name: "Pixel_9",
        image: IMAGE,
        device: "pixel_9",
      })
      await vi.waitFor(() =>
        expect(attach).toHaveBeenCalledWith({
          kind: "android",
          id: "Pixel_9",
          boot: true,
        }),
      )
    } finally {
      manager.dispose()
    }
  })
})
