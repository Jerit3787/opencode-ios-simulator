import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const {
  extractRpcOutput,
  makeRpc,
  rpcErrorMessage,
  sessionRpc,
  unwrapRpc,
} = requireGui("../gui/rpc.js") as any

describe("gui/rpc response handling", () => {
  it("unwraps { output } and { data: { output } }", () => {
    expect(extractRpcOutput({ output: { busy: false } })).toEqual({
      found: true,
      value: { busy: false },
    })
    expect(extractRpcOutput({ data: { output: [1, 2] } })).toEqual({
      found: true,
      value: [1, 2],
    })
    expect(extractRpcOutput({ nope: true }).found).toBe(false)
  })

  it("returns the output on success and falls back to text", () => {
    expect(unwrapRpc({ ok: true, json: { output: { path: "/tmp/a.png" } } })).toEqual({
      path: "/tmp/a.png",
    })
    expect(unwrapRpc({ ok: true, text: "plain" })).toBe("plain")
  })

  it("throws readable error messages in priority order", () => {
    expect(
      rpcErrorMessage({
        ok: false,
        json: { message: "attach failed", error: { message: "nested" } },
        text: "raw",
        error: "transport",
      }),
    ).toBe("attach failed")
    expect(
      rpcErrorMessage({
        ok: false,
        json: { error: { message: "nested" } },
        text: "raw",
      }),
    ).toBe("nested")
    expect(
      rpcErrorMessage({
        ok: false,
        json: { data: { error: { message: "Simulator is not booted." } } },
        text: "",
      }),
    ).toBe("Simulator is not booted.")
    expect(
      rpcErrorMessage({ ok: false, text: "raw body", error: "transport" }),
    ).toBe("raw body")
    expect(rpcErrorMessage({ ok: false, text: "", error: "transport" })).toBe(
      "transport",
    )
    expect(rpcErrorMessage({ ok: false, text: "" })).toBe("RPC failed")
    expect(() =>
      unwrapRpc({ ok: false, json: { message: "no device" }, text: "" }),
    ).toThrow("no device")
  })

  it("makeRpc calls Server.RpcAsync with the rpc id and unwraps", async () => {
    const calls: any[] = []
    const rpc = makeRpc({
      RpcAsync: async (...args: any[]) => {
        calls.push(args)
        return { ok: true, json: { output: { ok: true } } }
      },
    })
    await expect(rpc("devices", { sessionID: "s1" })).resolves.toEqual({ ok: true })
    expect(calls).toEqual([["ios-simulator", "devices", { sessionID: "s1" }, undefined]])
  })

  it("sessionRpc binds the session id and merges options", async () => {
    const seen: any[] = []
    const call = sessionRpc(
      async (method: string, input: any, options: any) => {
        seen.push([method, input, options])
        return { ok: true }
      },
      "session-1",
      { directory: "/work" },
    )
    await call("tap", { x: 0.5, y: 0.25 }, { timeout: 10 })
    expect(seen).toEqual([
      ["tap", { sessionID: "session-1", x: 0.5, y: 0.25 }, { directory: "/work", timeout: 10 }],
    ])
  })
})
