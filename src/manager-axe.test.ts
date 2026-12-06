import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  axeTapRef: vi.fn(),
  axeTapLabel: vi.fn(),
  axeType: vi.fn(),
}))

vi.mock("./axe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./axe")>()
  return {
    ...actual,
    axeTapRef: mocks.axeTapRef,
    axeTapLabel: mocks.axeTapLabel,
    axeType: mocks.axeType,
  }
})

import { SimulatorManager } from "./manager"
import { RustAxError } from "./rust-ax"

beforeEach(() => {
  vi.clearAllMocks()
})

function attachedManager(): SimulatorManager {
  const manager = new SimulatorManager()
  Object.assign(manager, {
    attached: {
      device: { udid: "UDID" },
      display: { width: 402, height: 874, scale: 3, orientation: "portrait" },
    },
  })
  return manager
}

const capture = {
  snapshotID: "snapshot-1",
  expiresInSeconds: 60,
  rows: ["e1|tap|button|Settings|"],
  screen: [1, 402, 874, 0],
}

function fakeRustAx(overrides: Record<string, unknown> = {}) {
  return {
    udid: "UDID",
    closed: false,
    describe: vi.fn(),
    tapRef: vi.fn(),
    tapSelector: vi.fn(),
    type: vi.fn(),
    screenshot: vi.fn(),
    doctor: vi.fn(),
    dispose: vi.fn(),
    ...overrides,
  }
}

describe("SimulatorManager Rust accessibility", () => {
  it("stores the Rust snapshot and routes ref taps to Rust", async () => {
    const manager = attachedManager()
    const rust = fakeRustAx({
      describe: vi.fn(async () => capture),
      tapRef: vi.fn(async () => ({
        sentInput: true,
        capture: { snapshotID: "snapshot-2" },
      })),
    })
    Object.assign(manager, { rustAx: rust })

    const text = await manager.describe(true)
    expect(JSON.parse(text)).toEqual(capture)
    expect(manager).toMatchObject({
      snapshotID: "snapshot-1",
      snapshotBackend: "rust",
    })

    await manager.tapTarget({ ref: "e1", hold: 0.5 })
    expect(rust.tapRef).toHaveBeenCalledWith("snapshot-1", "e1", 0.5)
    expect(manager).toMatchObject({
      snapshotID: "snapshot-2",
      snapshotBackend: "rust",
    })
  })

  it("falls back to an AXe label tap when Rust did not send input", async () => {
    const manager = attachedManager()
    const rust = fakeRustAx({
      tapSelector: vi.fn(async () => {
        throw new RustAxError("unsupported", "unsupported_op", false)
      }),
    })
    Object.assign(manager, { rustAx: rust })
    mocks.axeTapLabel.mockResolvedValue({ snapshotID: "axe-2" })

    await manager.tapTarget({ label: "Settings" })
    expect(mocks.axeTapLabel).toHaveBeenCalledWith("UDID", {
      label: "Settings",
      id: undefined,
      elementType: undefined,
    })
    expect(manager).toMatchObject({
      snapshotID: "axe-2",
      snapshotBackend: "axe",
    })
  })

  it("types through Rust with the current snapshot", async () => {
    const manager = attachedManager()
    const rust = fakeRustAx({
      type: vi.fn(async () => ({
        sentInput: true,
        capture: { snapshotID: "snapshot-3" },
      })),
    })
    Object.assign(manager, {
      rustAx: rust,
      snapshotID: "snapshot-1",
      snapshotBackend: "rust",
    })

    await manager.type("hello")
    expect(rust.type).toHaveBeenCalledWith("hello", "snapshot-1")
    expect(manager).toMatchObject({ snapshotID: "snapshot-3" })
  })

  it("falls back to AXe type for non-ASCII text", async () => {
    const manager = attachedManager()
    const rust = fakeRustAx({
      type: vi.fn(async () => {
        throw new RustAxError("non-ASCII", "unsupportedText", false)
      }),
    })
    Object.assign(manager, { rustAx: rust })
    mocks.axeType.mockResolvedValue(undefined)

    await manager.type("café")
    expect(mocks.axeType).toHaveBeenCalledWith("UDID", "café")
  })

  it("disables Rust describe and falls back to AXe on failure", async () => {
    const manager = attachedManager()
    const rust = fakeRustAx({
      describe: vi.fn(async () => {
        throw new Error("bridge failed")
      }),
    })
    Object.assign(manager, {
      rustAx: rust,
      withServe: async (run: (serve: unknown) => Promise<unknown>) =>
        run({ describe: async () => capture }),
    })

    const text = await manager.describe(true)
    expect(JSON.parse(text)).toEqual(capture)
    expect(rust.dispose).toHaveBeenCalled()
    expect(manager).toMatchObject({
      rustAx: undefined,
      snapshotBackend: "axe",
    })
  })
})

describe("SimulatorManager AXe snapshots", () => {
  it("stores the agent snapshot from describe", async () => {
    const manager = attachedManager()
    Object.assign(manager, {
      withServe: async (run: (serve: unknown) => Promise<unknown>) =>
        run({ describe: async () => capture }),
    })

    const text = await manager.describe(true)

    expect(JSON.parse(text)).toEqual(capture)
    expect(manager).toMatchObject({ snapshotID: "snapshot-1" })
  })

  it("adopts the replacement capture from a ref tap", async () => {
    const manager = attachedManager()
    Object.assign(manager, { snapshotID: "snapshot-1" })
    mocks.axeTapRef.mockResolvedValue({ snapshotID: "snapshot-2" })

    await manager.tapTarget({ ref: "e1" })

    expect(mocks.axeTapRef).toHaveBeenCalledWith("UDID", "snapshot-1", "e1")
    expect(manager).toMatchObject({ snapshotID: "snapshot-2" })
  })

  it("adopts the replacement capture from a label tap", async () => {
    const manager = attachedManager()
    Object.assign(manager, { snapshotID: "snapshot-1" })
    mocks.axeTapLabel.mockResolvedValue({ snapshotID: "snapshot-3" })

    await manager.tapTarget({ label: "Settings" })

    expect(mocks.axeTapLabel).toHaveBeenCalledWith("UDID", {
      label: "Settings",
      id: undefined,
      elementType: undefined,
    })
    expect(manager).toMatchObject({ snapshotID: "snapshot-3" })
  })
})
