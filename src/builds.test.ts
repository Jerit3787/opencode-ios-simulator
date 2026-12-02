import { EventEmitter } from "node:events"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { describe, expect, it } from "vitest"
import { BuildManager, parseBuildErrors, type BuildChild } from "./builds"

class FakeChild extends EventEmitter implements BuildChild {
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false

  kill(): boolean {
    this.killed = true
    return true
  }
}

function options(derivedDataPath: string) {
  return {
    projectPath: "/tmp/App/App.xcodeproj",
    scheme: "App",
    configuration: "Debug",
    derivedDataPath,
  }
}

describe("parseBuildErrors", () => {
  it("extracts unique compiler errors", () => {
    const text = [
      "CompileSwift normal arm64",
      "Views.swift:12:3: error: cannot find 'missing' in scope",
      "error: cannot find 'missing' in scope",
      "error: another failure",
      "func error, completion: completion)",
    ].join("\n")
    expect(parseBuildErrors(text)).toEqual([
      "cannot find 'missing' in scope",
      "another failure",
    ])
  })
})

describe("BuildManager", () => {
  it("reports running, then succeeds with the app path", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-build-"))
    const child = new FakeChild()
    const manager = new BuildManager({
      directory,
      spawn: () => child,
      resolveApp: async () => ({
        appPath: "/tmp/App.app",
        bundleID: "com.example.App",
      }),
    })
    const id = await manager.start(options(join(directory, "derived")))
    expect(await manager.status(id)).toMatchObject({ status: "running" })

    child.stderr.write("error: first failure\n")
    child.stdout.write("CompileSwift\n")
    child.emit("close", 0)
    const done = await manager.status(id, 2_000)
    expect(done).toMatchObject({
      status: "succeeded",
      appPath: "/tmp/App.app",
      bundleID: "com.example.App",
      errors: ["first failure"],
    })
    expect(done?.output).toContain("CompileSwift")
  })

  it("fails with errors and the exit code", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-build-"))
    const child = new FakeChild()
    const manager = new BuildManager({
      directory,
      spawn: () => child,
      resolveApp: async () => undefined,
    })
    const id = await manager.start(options(join(directory, "derived")))
    child.stderr.write("error: bad thing\n")
    child.emit("close", 1)
    const done = await manager.status(id, 2_000)
    expect(done).toMatchObject({
      status: "failed",
      exitCode: 1,
      errors: ["bad thing"],
    })
  })

  it("times out a short status wait without finishing the build", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-build-"))
    const child = new FakeChild()
    const manager = new BuildManager({
      directory,
      spawn: () => child,
      resolveApp: async () => undefined,
    })
    const id = await manager.start(options(join(directory, "derived")))
    const started = Date.now()
    const running = await manager.status(id, 100)
    expect(Date.now() - started).toBeGreaterThanOrEqual(50)
    expect(running?.status).toBe("running")
    child.emit("close", 0)
    await manager.status(id, 2_000)
  })

  it("kills active builds on dispose", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-build-"))
    const child = new FakeChild()
    const manager = new BuildManager({
      directory,
      spawn: () => child,
      resolveApp: async () => undefined,
    })
    await manager.start(options(join(directory, "derived")))
    manager.dispose()
    expect(child.killed).toBe(true)
  })
})
