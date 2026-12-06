import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getDevice: vi.fn(),
  renameSimctlDevice: vi.fn(),
  eraseSimctlDevice: vi.fn(),
  deleteSimctlDevice: vi.fn(),
  shutdownDevice: vi.fn(),
}))

vi.mock("./simctl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./simctl")>()
  return {
    ...actual,
    getDevice: mocks.getDevice,
    renameSimctlDevice: mocks.renameSimctlDevice,
    eraseSimctlDevice: mocks.eraseSimctlDevice,
    deleteSimctlDevice: mocks.deleteSimctlDevice,
    shutdownDevice: mocks.shutdownDevice,
  }
})

import { SimulatorManager } from "./manager"

const device = {
  udid: "UDID",
  name: "iPhone 17",
  runtime: "iOS 27.2",
  state: "Booted",
  booted: true,
}

function attachedManager(
  saveDirectory?: () => Promise<string>,
): SimulatorManager {
  const manager = new SimulatorManager(saveDirectory ? { saveDirectory } : {})
  const internals = manager as unknown as {
    attached: {
      device: typeof device
      display: {
        width: number
        height: number
        scale: number
        orientation: string
      }
    }
  }
  internals.attached = {
    device: { ...device },
    display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
  }
  return manager
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getDevice.mockResolvedValue({ ...device })
  mocks.renameSimctlDevice.mockResolvedValue(undefined)
  mocks.eraseSimctlDevice.mockResolvedValue(undefined)
  mocks.deleteSimctlDevice.mockResolvedValue(undefined)
  mocks.shutdownDevice.mockResolvedValue(undefined)
})

describe("SimulatorManager device lifecycle", () => {
  it("renames the attached device and updates state", async () => {
    const manager = attachedManager()
    await manager.renameDevice({ name: "Docs iPhone" })
    expect(mocks.renameSimctlDevice).toHaveBeenCalledWith("UDID", "Docs iPhone")
    expect(manager.state().attached?.name).toBe("Docs iPhone")
  })

  it("shuts down and detaches before erasing", async () => {
    const manager = attachedManager()
    await manager.eraseDevice()
    expect(mocks.shutdownDevice).toHaveBeenCalledWith("UDID")
    expect(mocks.eraseSimctlDevice).toHaveBeenCalledWith("UDID")
    expect(manager.state().attached).toBeUndefined()
  })

  it("shuts down and detaches before deleting", async () => {
    const manager = attachedManager()
    await manager.deleteDevice()
    expect(mocks.shutdownDevice).toHaveBeenCalledWith("UDID")
    expect(mocks.deleteSimctlDevice).toHaveBeenCalledWith("UDID")
    expect(manager.state().attached).toBeUndefined()
  })

  it("restarts by shutting down and booting the same target", async () => {
    const manager = attachedManager()
    const shutdown = vi.spyOn(manager, "shutdown").mockResolvedValue(manager.state())
    const boot = vi.spyOn(manager, "boot").mockResolvedValue(manager.state())
    await manager.restart({ kind: "ios", udid: "UDID" })
    expect(shutdown).toHaveBeenCalledWith({ kind: "ios", udid: "UDID" })
    expect(boot).toHaveBeenCalledWith({ kind: "ios", udid: "UDID" })
  })
})

describe("SimulatorManager edited screenshots", () => {
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII="

  it("writes an edited PNG without recapturing the device", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-shot-"))
    try {
      const manager = attachedManager(async () => directory)
      const result = await manager.saveScreenshot(false, png)
      expect(result.path.startsWith(directory)).toBe(true)
      expect(await readFile(result.path)).toEqual(Buffer.from(png, "base64"))
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it("rejects a payload that is not a PNG", async () => {
    const manager = attachedManager(async () => tmpdir())
    await expect(
      manager.saveScreenshot(false, Buffer.from("not a png").toString("base64")),
    ).rejects.toThrow("not a PNG")
  })

  it("uses the attached AVD name for Android edited screenshots", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-shot-"))
    try {
      const manager = new SimulatorManager({ saveDirectory: async () => directory })
      ;(manager as unknown as {
        android: { state: () => { attached: { name: string } } }
      }).android = { state: () => ({ attached: { name: "planner_phone" } }) }
      const result = await manager.saveScreenshot(false, png)
      expect(result.path).toContain("android-emulator-planner-phone-")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
