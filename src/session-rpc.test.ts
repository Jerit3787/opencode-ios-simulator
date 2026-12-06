import { describe, expect, it } from "vitest"
import { sessionRpc } from "./session-rpc"

describe("sessionRpc", () => {
  it("adds the session to every call input and preserves events", async () => {
    const calls: unknown[] = []
    const events = { on: () => () => {} }
    const rpc = {
      state: async (input: Record<string, unknown>) => {
        calls.push(input)
        return { ok: true }
      },
      tap: async (input: Record<string, unknown>) => {
        calls.push(input)
        return { ok: true }
      },
      events,
    }
    const client = sessionRpc(rpc, "session-a")
    await client.state({})
    await client.tap({ x: 10, y: 20 })
    expect(calls).toEqual([
      { sessionID: "session-a" },
      { x: 10, y: 20, sessionID: "session-a" },
    ])
    expect(client.events).toBe(events)
  })
})
