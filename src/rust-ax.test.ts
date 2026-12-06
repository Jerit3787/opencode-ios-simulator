import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { describe, expect, it, vi } from "vitest"
import {
  RustAx,
  RustAxError,
  rustAxArgs,
  rustAxBinary,
  rustAxFallbackEligible,
  type RustAxSpawn,
} from "./rust-ax"

const hello = {
  id: 1,
  ok: true,
  protocol: 1,
  type: "hello",
  minProtocol: 1,
  features: ["accessibility.ax", "accessibility.ref"],
}

function fakeChild() {
  const child = new EventEmitter() as unknown as EventEmitter & {
    stdout: PassThrough
    stderr: PassThrough
    stdin: PassThrough
    kill: ReturnType<typeof vi.fn>
  }
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.stdin = new PassThrough()
  child.kill = vi.fn(() => true)
  return child
}

function tick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

async function started(args: string[] = []) {
  const child = fakeChild()
  const calls: Array<{ command: string; args: string[] }> = []
  let input = ""
  child.stdin.on("data", (chunk: Buffer) => {
    input += chunk.toString()
  })
  const spawn = ((command: string, args: string[]) => {
    calls.push({ command, args })
    return child
  }) as unknown as RustAxSpawn
  const client = new RustAx("UDID", "/bin/ios-sim-ax", spawn, args)
  child.stdout.write(`${JSON.stringify(hello)}\n`)
  await client.ready()
  const request = async (): Promise<Record<string, unknown>> => {
    const lines = input.trim().split("\n")
    return JSON.parse(lines.at(-1) ?? "{}") as Record<string, unknown>
  }
  return { child, client, calls, request }
}

describe("Rust accessibility client", () => {
  it("selects the helper and argv from the environment", () => {
    expect(rustAxBinary({ IOS_SIM_AX_BIN: " /tmp/ios-sim-ax " })).toBe("/tmp/ios-sim-ax")
    expect(rustAxBinary({})).toBeUndefined()
    expect(rustAxBinary({ IOS_SIM_AX_BIN: "  " })).toBeUndefined()
    expect(rustAxArgs({ IOS_SIM_AX_ARGS: " accessibility " })).toEqual(["accessibility"])
    expect(rustAxArgs({})).toEqual([])
  })

  it("starts the long-lived serve process and completes the handshake", async () => {
    const { calls, client } = await started(["accessibility"])
    expect(calls[0]?.command).toBe("/bin/ios-sim-ax")
    expect(calls[0]?.args).toEqual([
      "accessibility",
      "--udid",
      "UDID",
      "serve",
      "--stdio",
    ])
    client.dispose()
  })

  it("unwraps an agent capture and uses the request envelope", async () => {
    const { child, client, request } = await started()
    const pending = client.describe(true)
    await tick()
    expect(await request()).toMatchObject({
      id: 2,
      op: "accessibility.describe",
      mode: "agent",
      rowLimit: 64,
      protocol: 1,
    })
    child.stdout.write(
      `${JSON.stringify({
        id: 2,
        ok: true,
        protocol: 1,
        result: { capture: { snapshotID: "S1", rows: ["e1|tap|button|Settings|"] } },
      })}\n`,
    )
    await expect(pending).resolves.toEqual({
      snapshotID: "S1",
      rows: ["e1|tap|button|Settings|"],
    })
    client.dispose()
  })

  it("returns a tree for tree mode", async () => {
    const { child, client } = await started()
    const pending = client.describe(false)
    await tick()
    child.stdout.write(
      `${JSON.stringify({
        id: 2,
        ok: true,
        protocol: 1,
        result: { tree: [{ role: "AXApplication" }] },
      })}\n`,
    )
    await expect(pending).resolves.toEqual([{ role: "AXApplication" }])
    client.dispose()
  })

  it("sends ref and selector taps as accessibility.tap", async () => {
    const { child, client, request } = await started()
    const refTap = client.tapRef("S1", "e1", 0.5)
    await tick()
    expect(await request()).toMatchObject({
      id: 2,
      op: "accessibility.tap",
      snapshotID: "S1",
      ref: "e1",
      hold: 0.5,
    })
    child.stdout.write(
      `${JSON.stringify({ id: 2, ok: true, protocol: 1, result: { sentInput: true } })}\n`,
    )
    await expect(refTap).resolves.toMatchObject({ sentInput: true })

    const labelTap = client.tapSelector({ label: "Settings", elementType: "button" })
    await tick()
    expect(await request()).toMatchObject({
      id: 3,
      op: "accessibility.tap",
      label: "Settings",
      elementType: "button",
    })
    child.stdout.write(
      `${JSON.stringify({ id: 3, ok: true, protocol: 1, result: { sentInput: true } })}\n`,
    )
    await labelTap
    client.dispose()
  })

  it("maps structured errors and keeps sentInput and the fresh capture", async () => {
    const { child, client } = await started()
    const pending = client.tapRef("S1", "e1")
    await tick()
    child.stdout.write(
      `${JSON.stringify({
        id: 2,
        ok: false,
        protocol: 1,
        error: {
          code: "screenChanged",
          message: "changed",
          retryable: true,
          sentInput: false,
          capture: { snapshotID: "S2" },
          recovery: "actFromCapture",
        },
      })}\n`,
    )
    const error = await pending.catch((value: unknown) => value)
    expect(error).toBeInstanceOf(RustAxError)
    expect(error).toMatchObject({
      code: "screenChanged",
      sentInput: false,
      retryable: true,
      recovery: "actFromCapture",
      capture: { snapshotID: "S2" },
    })
    expect(rustAxFallbackEligible(error)).toBe(true)
    client.dispose()
  })

  it("does not fall back after input was sent", () => {
    expect(
      rustAxFallbackEligible(new RustAxError("incomplete", "inputIncomplete", true)),
    ).toBe(false)
    expect(rustAxFallbackEligible(new Error("nope"))).toBe(false)
  })

  it("rejects a protocol mismatch", async () => {
    const child = fakeChild()
    const spawn = (() => child) as unknown as RustAxSpawn
    const client = new RustAx("UDID", "/bin/ios-sim-ax", spawn)
    child.stdout.write(`${JSON.stringify({ ...hello, protocol: 2 })}\n`)
    await expect(client.ready()).rejects.toThrow("protocol 2")
    client.dispose()
  })

  it("stops the process and rejects pending requests on dispose", async () => {
    const { child, client } = await started()
    const pending = client.describe(true)
    await tick()
    client.dispose()
    await expect(pending).rejects.toThrow("detached")
    expect(child.stdin.writableEnded).toBe(true)
    expect(child.kill).toHaveBeenCalledWith("SIGTERM")
  })
})
