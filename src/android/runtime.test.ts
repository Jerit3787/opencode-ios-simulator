import { createServer } from "node:net"
import { describe, expect, it } from "vitest"
import {
  AndroidRuntime,
  findFreeAdbPort,
  findFreePort,
  launchWithGpuFallback,
  type RuntimeClient,
  type RuntimeProcess,
  type RuntimeTools,
} from "./runtime"
import type {
  AndroidDiscovery,
  AndroidImage,
  AndroidInput,
  AndroidToolsStatus,
} from "./types"

const discovery: AndroidDiscovery = {
  serial: "emulator-5554",
  avd: "planner_phone",
  grpcPort: 8556,
  token: "secret",
}

const image: AndroidImage = {
  width: 540,
  height: 1200,
  rotation: 0,
  png: Buffer.from("png"),
}

function fakeTools(overrides: Partial<RuntimeTools> = {}): RuntimeTools {
  return {
    adbPath: "adb",
    emulatorPath: "emulator",
    status: async (): Promise<AndroidToolsStatus> => ({
      adb: true,
      emulator: true,
    }),
    listAvds: async () => [
      {
        name: "planner_phone",
        runtime: "API 36",
        state: "Stopped",
        booted: false,
      },
    ],
    listRunning: async () => [],
    display: async () => ({ width: 1080, height: 2400, density: 420 }),
    bootCompleted: async () => true,
    shutdown: async () => undefined,
    install: async () => undefined,
    launch: async () => undefined,
    openUrl: async () => undefined,
    typeText: async () => undefined,
    button: async () => undefined,
    key: async () => undefined,
    rotation: async () => 0,
    setRotation: async () => undefined,
    dumpUi: async () => "<hierarchy />",
    runAdb: async () => ({ code: 0, stdout: "", stderr: "" }),
    ...overrides,
  }
}

function fakeClient(
  calls: {
    frames: Array<{ width: number; height: number }>
    screenshots: Array<{ width?: number; height?: number }>
  },
  health?: () => boolean,
): RuntimeClient {
  return {
    streamScreens: (options) => {
      calls.frames.push(options)
      return () => undefined
    },
    getScreenshot: async (options = {}) => {
      calls.screenshots.push(options)
      return image
    },
    getClipboard: async () => "clipboard text",
    setClipboard: async () => undefined,
    openInput: () =>
      ({
        closed: false,
        send: () => undefined,
        close: () => undefined,
      }) satisfies AndroidInput,
    ...(health ? { connected: health } : {}),
    close: () => undefined,
  }
}

function fakeProcess(failure?: Error): RuntimeProcess & { killed: number } {
  const process = {
    pid: 123,
    exitCode: null,
    killed: 0,
    failure,
    once: () => undefined,
    kill: () => {
      process.killed += 1
      return true
    },
  } as RuntimeProcess & { killed: number }
  return process
}

describe("launchWithGpuFallback", () => {
  it("tries each GPU in order and returns the first success", async () => {
    const attempts: string[] = []
    const result = await launchWithGpuFallback(
      ["host", "auto", "swiftshader_indirect"],
      async (gpu) => {
        attempts.push(gpu)
        if (gpu !== "swiftshader_indirect") throw new Error("gpu failed")
        return "ok"
      },
    )
    expect(result).toBe("ok")
    expect(attempts).toEqual(["host", "auto", "swiftshader_indirect"])
  })
})

describe("findFreePort", () => {
  it("skips a port that is already bound", async () => {
    const server = createServer()
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address()
    const port = typeof address === "object" && address ? address.port : 0
    try {
      const free = await findFreePort(port, 2)
      expect(free).not.toBe(port)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe("findFreeAdbPort", () => {
  it("rejects a console port whose paired adb port is taken", async () => {
    const checked: number[] = []
    const port = await findFreeAdbPort(5554, async (candidate) => {
      checked.push(candidate)
      return candidate !== 5555
    })
    expect(port).toBe(5556)
    expect(checked.slice(0, 4)).toEqual([5554, 5555, 5556, 5557])
  })
})

describe("AndroidRuntime keys", () => {
  const session = {
    avd: "planner_phone",
    serial: "emulator-5554",
    display: { width: 1080, height: 2400, density: 420 },
    discovery,
  }

  it("delegates a key event to adb", async () => {
    const seen: Array<[string, number]> = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        key: async (serial, code) => {
          seen.push([serial, code])
        },
      }),
    })
    await runtime.key(session, 66)
    expect(seen).toEqual([["emulator-5554", 66]])
  })
})

describe("AndroidRuntime rotation", () => {
  const session = {
    avd: "planner_phone",
    serial: "emulator-5554",
    display: { width: 1080, height: 2400, density: 420 },
    discovery,
  }

  it("rotates right and returns the oriented display", async () => {
    const applied: number[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        rotation: async () => 0,
        setRotation: async (_serial, rotation) => {
          applied.push(rotation)
        },
        display: async () => ({ width: 1080, height: 2400, density: 420 }),
      }),
      sleep: async () => undefined,
    })
    expect(await runtime.rotate(session, "right")).toEqual({
      width: 2400,
      height: 1080,
      density: 420,
    })
    expect(applied).toEqual([1])
  })

  it("wraps a left rotate from portrait", async () => {
    const applied: number[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        rotation: async () => 0,
        setRotation: async (_serial, rotation) => {
          applied.push(rotation)
        },
        display: async () => ({ width: 1080, height: 2400, density: 420 }),
      }),
      sleep: async () => undefined,
    })
    expect(await runtime.rotate(session, "left")).toEqual({
      width: 2400,
      height: 1080,
      density: 420,
    })
    expect(applied).toEqual([3])
  })
})

describe("AndroidRuntime accessibility", () => {
  const session = {
    avd: "planner_phone",
    serial: "emulator-5554",
    display: { width: 1080, height: 2400, density: 420 },
    discovery,
  }

  it("dumps the UI hierarchy", async () => {
    let serial = ""
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        dumpUi: async (value) => {
          serial = value
          return "<hierarchy />"
        },
      }),
    })
    expect(await runtime.dumpUi(session)).toBe("<hierarchy />")
    expect(serial).toBe("emulator-5554")
  })
})

describe("AndroidRuntime video", () => {
  const session = {
    avd: "planner_phone",
    serial: "emulator-5554",
    display: { width: 1080, height: 2400, density: 420 },
    discovery,
  }

  it("delegates scrcpy with the scaled size and bitrate", async () => {
    let captured: Record<string, unknown> | undefined
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      scrcpy: async (options) => {
        captured = options
        return { kind: "scrcpy", stop: () => undefined }
      },
    })
    const source = await runtime.startVideo(session, "scrcpy", {
      width: 540,
      bitrate: 8_000_000,
      onFrame: () => undefined,
      onError: () => undefined,
    })
    expect(source.kind).toBe("scrcpy")
    expect(captured).toMatchObject({
      serial: "emulator-5554",
      width: 540,
      bitrate: 8_000_000,
      display: { width: 1080, height: 2400, density: 420 },
    })
  })

  it("prefers the native scrcpy sidecar when configured", async () => {
    let captured: Record<string, unknown> | undefined
    let java = 0
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      nativeScrcpy: async (options) => {
        captured = options
        return { kind: "scrcpy", stop: () => undefined }
      },
      scrcpy: async () => {
        java += 1
        return { kind: "scrcpy", stop: () => undefined }
      },
    })
    const source = await runtime.startVideo(session, "scrcpy", {
      width: 540,
      bitrate: 8_000_000,
      onFrame: () => undefined,
      onError: () => undefined,
    })
    expect(source.kind).toBe("scrcpy")
    expect(captured).toMatchObject({
      serial: "emulator-5554",
      width: 540,
      bitrate: 8_000_000,
      display: { width: 1080, height: 2400, density: 420 },
    })
    expect(java).toBe(0)
  })

  it("falls back to Java scrcpy when the native sidecar fails", async () => {
    let java = 0
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      nativeScrcpy: async () => {
        throw new Error("native unavailable")
      },
      scrcpy: async () => {
        java += 1
        return { kind: "scrcpy", stop: () => undefined }
      },
    })
    const source = await runtime.startVideo(session, "scrcpy", {
      width: 540,
      bitrate: 4_000_000,
      onFrame: () => undefined,
      onError: () => undefined,
    })
    expect(source.kind).toBe("scrcpy")
    expect(java).toBe(1)
  })

  it("delegates screenrecord with a proportional height", async () => {
    let captured: Record<string, unknown> | undefined
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      screenrecord: (options) => {
        captured = options
        return { kind: "screenrecord", stop: () => undefined }
      },
    })
    const source = await runtime.startVideo(session, "screenrecord", {
      width: 360,
      bitrate: 4_000_000,
      onFrame: () => undefined,
      onError: () => undefined,
    })
    expect(source.kind).toBe("screenrecord")
    expect(captured).toMatchObject({
      serial: "emulator-5554",
      width: 360,
      display: { width: 1080, height: 2400, density: 420 },
    })
  })
})

describe("AndroidRuntime", () => {
  it("caps boot polling at the total launch budget", async () => {
    let clock = 0
    let sleeps = 0
    let lookups = 0
    const runtime = new AndroidRuntime({
      tools: fakeTools({ bootCompleted: async () => false }),
      findDiscovery: async () => {
        lookups += 1
        return lookups === 1 ? undefined : discovery
      },
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: () => fakeProcess(),
      sleep: async (ms) => {
        sleeps += 1
        clock += sleeps === 1 ? 70_000 : ms
      },
      now: () => clock,
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    await expect(
      runtime.attach({
        id: "planner_phone",
        boot: true,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/launch timed out/i)
    expect(clock).toBe(180_000)
  })

  it("refuses a running AVD without gRPC discovery", async () => {
    let spawned = 0
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
      }),
      findDiscovery: async () => undefined,
      spawn: () => {
        spawned += 1
        return fakeProcess()
      },
    })
    await expect(
      runtime.attach({
        id: "planner_phone",
        boot: true,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/restart this emulator from the pane/i)
    expect(spawned).toBe(0)
  })

  it("launches with -grpc-use-token and never a bare -grpc", async () => {
    let args: string[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      findDiscovery: async () => discovery,
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: (_command, nextArgs) => {
        args = nextArgs
        return fakeProcess()
      },
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    const session = await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    expect(session.serial).toBe("emulator-5554")
    expect(args).toContain("-grpc-use-token")
    expect(args).not.toContain("-no-snapshot")
    expect(args.slice(args.indexOf("-grpc"), args.indexOf("-grpc") + 2)).toEqual([
      "-grpc",
      "8556",
    ])
  })

  it("falls back to a windowed cold boot when headless launches fail", async () => {
    const calls: string[][] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      findDiscovery: async () => discovery,
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: (_command, args) => {
        calls.push(args)
        if (args.includes("-no-window")) {
          return { ...fakeProcess(), exitCode: 1 } as RuntimeProcess
        }
        return fakeProcess()
      },
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    const session = await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    expect(session.serial).toBe("emulator-5554")
    expect(calls).toHaveLength(4)
    const windowed = calls.find((args) => !args.includes("-no-window"))
    expect(windowed).toBeDefined()
    expect(windowed).toContain("-no-snapshot")
    expect(
      windowed!.slice(windowed!.indexOf("-gpu"), windowed!.indexOf("-gpu") + 2),
    ).toEqual(["-gpu", "auto"])
  })

  it("reuses the AVD already resolved by the manager", async () => {
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listAvds: async () => {
          throw new Error("listAvds should not run twice")
        },
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
      }),
      findDiscovery: async () => discovery,
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    const session = await runtime.attach({
      id: "planner_phone",
      boot: false,
      signal: new AbortController().signal,
      avd: {
        name: "planner_phone",
        runtime: "API 35",
        state: "Stopped",
        booted: false,
      },
    })
    expect(session.serial).toBe("emulator-5554")
  })

  it("reports gRPC health from the live client", async () => {
    let healthy = true
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listAvds: async () => [
          {
            name: "planner_phone",
            runtime: "API 36",
            state: "Running",
            booted: true,
          },
        ],
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
      }),
      findDiscovery: async () => discovery,
      client: () => fakeClient({ frames: [], screenshots: [] }, () => healthy),
    })
    const session = await runtime.attach({
      id: "planner_phone",
      boot: false,
      signal: new AbortController().signal,
    })
    expect(runtime.connected(session)).toBe(true)
    healthy = false
    expect(runtime.connected(session)).toBe(false)
  })

  it("kills only the process this attempt launched when aborted", async () => {
    let process: (RuntimeProcess & { killed: number }) | undefined
    let started: () => void = () => undefined
    const spawned = new Promise<void>((resolve) => {
      started = resolve
    })
    const controller = new AbortController()
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      findDiscovery: async () => undefined,
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: () => {
        const next = fakeProcess()
        next.once = () => undefined
        process = next
        started()
        return next
      },
      sleep: (_ms, signal) =>
        new Promise<void>((_resolve, reject) => {
          if (signal?.aborted) {
            reject(new Error("Boot cancelled"))
            return
          }
          signal?.addEventListener(
            "abort",
            () => reject(new Error("Boot cancelled")),
            { once: true },
          )
        }),
    })
    const attaching = runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: controller.signal,
    })
    await spawned
    controller.abort()
    await expect(attaching).rejects.toThrow("Boot cancelled")
    expect(process).toBeDefined()
    expect(process!.killed).toBeGreaterThan(0)
  })

  it("fails fast when spawn reports an error", async () => {
    const runtime = new AndroidRuntime({
      tools: fakeTools(),
      findDiscovery: async () => undefined,
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: () => fakeProcess(new Error("spawn failed")),
      sleep: async () => undefined,
    })
    await expect(
      runtime.attach({
        id: "planner_phone",
        boot: true,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("spawn failed")
  })

  it("throws when an explicit shutdown target is not running", async () => {
    const runtime = new AndroidRuntime({
      tools: fakeTools({ listRunning: async () => [] }),
    })
    await expect(runtime.shutdown("planner_phone")).rejects.toThrow(
      /no running android emulator/i,
    )
  })

  it("reports an offline adb entry as not running", async () => {
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listRunning: async () => [
          { serial: "emulator-5554", state: "offline", avd: "planner_phone" },
        ],
      }),
    })
    expect(await runtime.list()).toEqual([
      {
        name: "planner_phone",
        runtime: "API 36",
        serial: "emulator-5554",
        state: "offline",
        booted: false,
      },
    ])
  })

  it("waits for sys.boot_completed before connecting", async () => {
    const calls: boolean[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        bootCompleted: async () => {
          calls.push(true)
          return calls.length >= 3
        },
      }),
      findDiscovery: async () => discovery,
      ports: async () => ({ adb: 5554, grpc: 8556 }),
      spawn: () => fakeProcess(),
      sleep: async () => undefined,
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    expect(calls).toHaveLength(3)
  })

  it("waits for a running emulator to finish booting before attaching", async () => {
    const calls: boolean[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listAvds: async () => [
          {
            name: "planner_phone",
            runtime: "API 36",
            state: "Running",
            booted: true,
          },
        ],
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
        bootCompleted: async () => {
          calls.push(true)
          return calls.length >= 2
        },
      }),
      findDiscovery: async () => discovery,
      sleep: async () => undefined,
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    expect(calls).toHaveLength(2)
  })

  it("computes a proportional frame height and screenshot size", async () => {
    const calls = {
      frames: [] as Array<{ width: number; height: number }>,
      screenshots: [] as Array<{ width?: number; height?: number }>,
    }
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listAvds: async () => [
          {
            name: "planner_phone",
            runtime: "API 36",
            state: "Running",
            booted: true,
          },
        ],
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
      }),
      findDiscovery: async () => discovery,
      client: () => fakeClient(calls),
    })
    const session = await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    runtime.frames(session, {
      width: 540,
      onFrame: () => undefined,
      onError: () => undefined,
    })
    expect(calls.frames[0]).toEqual({ width: 540, height: 1200 })
    const screenshot = await runtime.screenshot(session, { width: 360 })
    expect(calls.screenshots[0]).toEqual({ width: 360, height: 800 })
    expect(screenshot.scale).toBe(2.625)
  })

  it("shuts down the matching running serial", async () => {
    const shut: string[] = []
    const runtime = new AndroidRuntime({
      tools: fakeTools({
        listAvds: async () => [
          {
            name: "planner_phone",
            runtime: "API 36",
            state: "Running",
            booted: true,
          },
        ],
        listRunning: async () => [
          { serial: "emulator-5554", state: "device", avd: "planner_phone" },
        ],
        shutdown: async (serial) => {
          shut.push(serial)
        },
      }),
      findDiscovery: async () => discovery,
      client: () => fakeClient({ frames: [], screenshots: [] }),
    })
    await runtime.attach({
      id: "planner_phone",
      boot: true,
      signal: new AbortController().signal,
    })
    await runtime.shutdown("planner_phone")
    expect(shut).toEqual(["emulator-5554"])
  })
})
