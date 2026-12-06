import { describe, expect, it, vi } from "vitest"
import type { SimulatorManager } from "./manager"
import { SimulatorSessionRegistry } from "./session-registry"
import type { StreamSettings } from "./settings"

type Fake = {
  manager: SimulatorManager
  state: { attached?: { name: string } }
  calls: {
    setSettings: Array<[number, number, number, boolean]>
    disposed: boolean
  }
}

function fake(): Fake {
  const state: Fake["state"] = {}
  const calls: Fake["calls"] = { setSettings: [], disposed: false }
  let emit:
    | ((name: "changed" | "activity", data: unknown) => void)
    | undefined
  const manager = {
    addEmitter: (listener: (name: "changed" | "activity", data: unknown) => void) => {
      emit = listener
      return () => {}
    },
    state: () => state,
    attach: async (input: { id?: string; udid?: string }) => {
      state.attached = { name: input.id ?? input.udid ?? "unknown" }
      return state
    },
    setSettings: async (
      scale: number,
      bitrate: number,
      androidWidth: number,
      macClipboard: boolean,
    ) => {
      calls.setSettings.push([scale, bitrate, androidWidth, macClipboard])
      emit?.("changed", { state })
      return state
    },
    dispose: () => {
      calls.disposed = true
    },
  } as unknown as SimulatorManager
  return { manager, state, calls }
}

describe("SimulatorSessionRegistry", () => {
  it("isolates attached devices between two sessions", async () => {
    const created = new Map<string, Fake>()
    const registry = new SimulatorSessionRegistry(async (sessionID) => {
      const value = fake()
      created.set(sessionID, value)
      return value.manager
    })

    const a = await registry.get("session-a")
    const b = await registry.get("session-b")
    expect(a).not.toBe(b)
    await (a as unknown as Fake["manager"]).attach({ id: "iPhone A" })
    await (b as unknown as Fake["manager"]).attach({ id: "iPhone B" })

    expect(created.get("session-a")?.state.attached?.name).toBe("iPhone A")
    expect(created.get("session-b")?.state.attached?.name).toBe("iPhone B")
    expect(created.get("session-a")?.state.attached?.name).not.toBe("iPhone B")
  })

  it("coalesces concurrent requests for one session", async () => {
    let creates = 0
    const registry = new SimulatorSessionRegistry(async () => {
      creates += 1
      await Promise.resolve()
      return fake().manager
    })
    const [a, b] = await Promise.all([
      registry.get("same"),
      registry.get("same"),
    ])
    expect(a).toBe(b)
    expect(creates).toBe(1)
  })

  it("tags events with the session and applies settings to peers", async () => {
    const first = fake()
    const second = fake()
    const registry = new SimulatorSessionRegistry(async (sessionID) =>
      sessionID === "a" ? first.manager : second.manager,
    )
    const events: string[] = []
    registry.setEventSink((sessionID, name) => events.push(`${sessionID}:${name}`))
    await registry.get("a")
    await registry.get("b")
    expect(events).toEqual([])

    const settings: StreamSettings = {
      scale: 0.75,
      bitrate: 6_000_000,
      androidWidth: 720,
      macClipboard: false,
    }
    await registry.applySettings(settings, second.manager)
    expect(first.calls.setSettings).toEqual([[0.75, 6_000_000, 720, false]])
    expect(second.calls.setSettings).toEqual([])
    expect(events).toEqual(["a:changed"])
  })

  it("disposes every session manager", async () => {
    const first = fake()
    const second = fake()
    const registry = new SimulatorSessionRegistry(async (sessionID) =>
      sessionID === "a" ? first.manager : second.manager,
    )
    await registry.get("a")
    await registry.get("b")
    registry.dispose()
    expect(first.calls.disposed).toBe(true)
    expect(second.calls.disposed).toBe(true)
  })
})
