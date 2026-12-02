import { chmod, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  findDiscovery,
  parseDiscovery,
  parseWmDensity,
  parseWmSize,
} from "./discovery"

describe("discovery parsing", () => {
  it("reads a valid running emulator file", () => {
    expect(
      parseDiscovery(
        "port.serial=5554\navd.name=planner_phone\ngrpc.port=8556\ngrpc.token=secret\n",
      ),
    ).toEqual({
      serial: "emulator-5554",
      avd: "planner_phone",
      grpcPort: 8556,
      token: "secret",
    })
  })

  it("keeps an emulator-prefixed serial", () => {
    expect(
      parseDiscovery(
        "port.serial=emulator-5556\navd.name=test\ngrpc.port=8557\ngrpc.token=t\n",
      )?.serial,
    ).toBe("emulator-5556")
  })

  it("fails closed without a token or a valid port", () => {
    expect(
      parseDiscovery("port.serial=5554\navd.name=x\ngrpc.port=8556\n"),
    ).toBeUndefined()
    expect(
      parseDiscovery("port.serial=5554\navd.name=x\ngrpc.port=0\ngrpc.token=t\n"),
    ).toBeUndefined()
    expect(
      parseDiscovery("port.serial=5554\navd.name=x\ngrpc.port=70000\ngrpc.token=t\n"),
    ).toBeUndefined()
  })

  it("reads the active display size and density", () => {
    expect(
      parseWmSize("Physical size: 1080x2400\nOverride size: 720x1600\n"),
    ).toEqual({ width: 720, height: 1600 })
    expect(parseWmSize("Physical size: 1080x2400\n")).toEqual({
      width: 1080,
      height: 2400,
    })
    expect(
      parseWmDensity("Physical density: 420\nOverride density: 320\n"),
    ).toBe(320)
    expect(parseWmDensity("Physical density: 420\n")).toBe(420)
  })
})

describe("findDiscovery", () => {
  it("matches the serial and AVD in a private file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "android-discovery-"))
    const file = join(dir, "pid_1.ini")
    await writeFile(
      file,
      "port.serial=5554\navd.name=planner_phone\ngrpc.port=8556\ngrpc.token=secret\n",
      { mode: 0o600 },
    )
    expect(
      await findDiscovery([dir], {
        serial: "emulator-5554",
        avd: "planner_phone",
      }),
    ).toEqual({
      serial: "emulator-5554",
      avd: "planner_phone",
      grpcPort: 8556,
      token: "secret",
    })
  })

  it("rejects a group-readable file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "android-discovery-"))
    const file = join(dir, "pid_1.ini")
    await writeFile(
      file,
      "port.serial=5554\navd.name=x\ngrpc.port=8556\ngrpc.token=secret\n",
      { mode: 0o600 },
    )
    await chmod(file, 0o644)
    expect(
      await findDiscovery([dir], { serial: "emulator-5554" }),
    ).toBeUndefined()
  })

  it("returns nothing when the directory is absent", async () => {
    expect(
      await findDiscovery([join(tmpdir(), "does-not-exist-android")], {
        serial: "emulator-5554",
      }),
    ).toBeUndefined()
  })

  it("skips a discovery file whose emulator pid is dead", async () => {
    const dir = await mkdtemp(join(tmpdir(), "android-discovery-"))
    const file = join(dir, "pid_99999999.ini")
    await writeFile(
      file,
      "port.serial=5554\navd.name=x\ngrpc.port=8556\ngrpc.token=secret\n",
      { mode: 0o600 },
    )
    expect(
      await findDiscovery([dir], { serial: "emulator-5554" }),
    ).toBeUndefined()
  })
})
