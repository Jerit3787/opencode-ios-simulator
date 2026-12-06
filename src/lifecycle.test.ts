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

function attachedManager(): SimulatorManager {
  const manager = new SimulatorManager()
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
