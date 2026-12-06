import { describe, expect, it } from "vitest"
import type { SimulatorManager } from "./manager"
import { simulatorTool } from "./tool"

function controlManager() {
  const calls = {
    keys: [] as Array<{ key: string; count: number }>,
    appearances: [] as string[],
    keyboards: [] as boolean[],
    clipboard: [] as string[],
    paths: [] as unknown[][],
    flows: [] as Array<Record<string, unknown>>,
    crashes: [] as Array<Record<string, unknown>>,
    builds: [] as Array<Record<string, unknown>>,
    statuses: [] as string[],
    previews: [] as Array<Record<string, unknown>>,
    taps: [] as unknown[][],
    screens: [] as boolean[],
    launches: [] as Array<Record<string, unknown>>,
    typed: [] as string[],
    restarts: [] as Array<Record<string, unknown>>,
    renames: [] as Array<Record<string, unknown>>,
    erases: [] as Array<Record<string, unknown>>,
    deletes: [] as Array<Record<string, unknown>>,
  }
  const manager = {
    state: () => ({
      kind: "ios" as const,
      attached: {
        id: "UDID",
        kind: "ios" as const,
        udid: "UDID",
        name: "iPhone 17",
        runtime: "iOS 27.0",
        state: "Booted",
        booted: true,
      },
      axe: { installed: true },
      busy: false,
      recording: false,
      liveTouch: true,
      settings: {
        scale: 0.5,
        bitrate: 4_000_000,
        androidWidth: 540,
        macClipboard: true,
      },
    }),
    agent: async <T>(
      _sessionID: string,
      _action: string,
      fn: () => Promise<T>,
    ): Promise<T> => fn(),
    pressKey: async (key: string, count: number) => {
      calls.keys.push({ key, count })
    },
    tap: async (...args: unknown[]) => {
      calls.taps.push(args)
    },
    type: async (text: string) => {
      calls.typed.push(text)
    },
    restart: async (input: Record<string, unknown>) => {
      calls.restarts.push(input)
    },
    renameDevice: async (input: Record<string, unknown>) => {
      calls.renames.push(input)
    },
    eraseDevice: async (input: Record<string, unknown>) => {
      calls.erases.push(input)
    },
    deleteDevice: async (input: Record<string, unknown>) => {
      calls.deletes.push(input)
    },
    describe: async (agent: boolean) => {
      calls.screens.push(agent)
      return '{"rows":[{"ref":"e1","text":"Home","role":"Button"}]}'
    },
    launchApp: async (options: Record<string, unknown>) => {
      calls.launches.push(options)
      return {
        bundleID: "com.example.App",
        output: "com.example.App: 123",
        installed: false,
        ...(options.waitForDebugger ? { waitingForDebugger: true } : {}),
      }
    },
    setAppearance: async (appearance: string) => {
      calls.appearances.push(appearance)
    },
    appearance: async () => "dark",
    setSoftwareKeyboard: async (visible: boolean) => {
      calls.keyboards.push(visible)
      return { before: undefined, after: visible }
    },
    deviceClipboard: async () => "device text",
    setDeviceClipboard: async (text: string) => {
      calls.clipboard.push(text)
    },
    touchPath: async (points: unknown[]) => {
      calls.paths.push(points)
    },
    touch2Path: async (points: unknown[]) => {
      calls.paths.push(points)
    },
    flowCapture: async (options: Record<string, unknown>) => {
      calls.flows.push(options)
      return {
        path: "/tmp/Flow/01 Sign in.png",
        folder: "/tmp/Flow",
        step: 1,
        png: "cG5n",
        width: 390,
        height: 844,
      }
    },
    crashReport: async (options: Record<string, unknown>) => {
      calls.crashes.push(options)
      return { text: "Crash report for Planner." }
    },
    startBuild: async (options: Record<string, unknown>) => {
      calls.builds.push(options)
      return "build-1"
    },
    buildStatus: async (id: string) => {
      calls.statuses.push(id)
      return {
        id,
        status: "succeeded",
        scheme: "Planner",
        configuration: "Debug",
        startedAt: Date.now() - 6000,
        durationMs: 6000,
        appPath: "/tmp/Planner.app",
        bundleID: "com.example.Planner",
        errors: [],
        output: "Build succeeded",
      }
    },
    previewsPage: async (options: Record<string, unknown>) => {
      calls.previews.push(options)
      return { path: "/tmp/previews/index.html", folder: "/tmp/previews", count: 2 }
    },
  } as unknown as SimulatorManager
  return { manager, calls }
}

function textOf(result: unknown): string {
  return (result as { content: Array<{ type: string; text?: string }> }).content.find(
    (item) => item.type === "text",
  )?.text ?? ""
}

describe("ios_simulator control actions", () => {
  it("presses a named key and clamps the repeat count", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      { action: "press_key", key: "undo", count: 25 },
      { sessionID: "s1" },
    )
    expect(calls.keys).toEqual([{ key: "undo", count: 20 }])
    expect(textOf(result)).toContain("20 is the limit")
  })

  it("types text and accepts Claude's text alias", async () => {
    const { manager, calls } = controlManager()
    const first = await simulatorTool(manager).execute(
      { action: "type", text: "hello" },
      { sessionID: "s1" },
    )
    const second = await simulatorTool(manager).execute(
      { action: "text", text: "world" },
      { sessionID: "s1" },
    )
    expect(calls.typed).toEqual(["hello", "world"])
    expect(textOf(first)).toContain('Typed "hello"')
    expect(textOf(second)).toContain('Typed "world"')
  })

  it("rejects unknown keys before touching the device", async () => {
    const { manager, calls } = controlManager()
    await expect(
      simulatorTool(manager).execute(
        { action: "press_key", key: "nope" },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("press_key needs key")
    expect(calls.keys).toEqual([])
  })

  it("sets appearance, keyboard, and clipboard", async () => {
    const { manager, calls } = controlManager()
    await simulatorTool(manager).execute(
      { action: "set_appearance", state: "dark" },
      { sessionID: "s1" },
    )
    await simulatorTool(manager).execute(
      { action: "set_keyboard", state: "show" },
      { sessionID: "s1" },
    )
    await simulatorTool(manager).execute(
      { action: "set_clipboard", text: "hello" },
      { sessionID: "s1" },
    )
    expect(calls.appearances).toEqual(["dark"])
    expect(calls.keyboards).toEqual([true])
    expect(calls.clipboard).toEqual(["hello"])
  })

  it("maps touch samples to camel-case delays", async () => {
    const { manager, calls } = controlManager()
    await simulatorTool(manager).execute(
      {
        action: "touch_path",
        points: [
          { x: 10, y: 20 },
          { x: 30, y: 40, dt_ms: 250 },
        ],
      },
      { sessionID: "s1" },
    )
    expect(calls.paths).toEqual([
      [{ x: 10, y: 20 }, { x: 30, y: 40, dtMs: 250 }],
    ])
  })

  it("rejects a one-sample touch path", async () => {
    const { manager, calls } = controlManager()
    await expect(
      simulatorTool(manager).execute(
        { action: "touch_path", points: [{ x: 10, y: 20 }] },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("at least two samples")
    expect(calls.paths).toEqual([])
  })

  it("returns a flow step image and folder", async () => {
    const { manager, calls } = controlManager()
    const result = (await simulatorTool(manager).execute(
      { action: "flow_capture", title: "Sign in", flow: "checkout" },
      { sessionID: "s1" },
    )) as { content: Array<{ type: string; text?: string; uri?: string }> }
    expect(calls.flows).toEqual([{ title: "Sign in", flow: "checkout" }])
    expect(textOf(result)).toContain("/tmp/Flow/01 Sign in.png")
    expect(result.content.some((item) => item.type === "file")).toBe(true)
  })

  it("passes a bundle alias to crash_report", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      { action: "crash_report", bundle_id: "com.example.App" },
      { sessionID: "s1" },
    )
    expect(calls.crashes).toEqual([{ bundleID: "com.example.App" }])
    expect(textOf(result)).toContain("Crash report for Planner")
  })
})

describe("ios_simulator build and previews actions", () => {
  it("starts a build and returns its id immediately", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      {
        action: "build",
        projectPath: "/tmp/App/App.xcodeproj",
        scheme: "Planner",
      },
      { sessionID: "s1" },
    )
    expect(calls.builds).toEqual([
      { projectPath: "/tmp/App/App.xcodeproj", scheme: "Planner" },
    ])
    expect(textOf(result)).toContain("Started build build-1")
    expect(textOf(result)).toContain('build_id "build-1"')
  })

  it("reports a completed build with the app path", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      { action: "build_status", build_id: "build-1" },
      { sessionID: "s1" },
    )
    expect(calls.statuses).toEqual(["build-1"])
    expect(textOf(result)).toContain("succeeded")
    expect(textOf(result)).toContain("/tmp/Planner.app")
    expect(textOf(result)).toContain("com.example.Planner")
  })

  it("passes the previews folder and first render", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      {
        action: "previews_page",
        app_path: "/tmp/previews",
        text: "SignIn.swift:1",
      },
      { sessionID: "s1" },
    )
    expect(calls.previews).toEqual([
      { folder: "/tmp/previews", first: "SignIn.swift:1" },
    ])
    expect(textOf(result)).toContain("/tmp/previews/index.html")
  })
})

describe("ios_simulator device lifecycle", () => {
  it("restarts and renames the selected simulator", async () => {
    const { manager, calls } = controlManager()
    await simulatorTool(manager).execute(
      { action: "restart", udid: "UDID" },
      { sessionID: "s1" },
    )
    await simulatorTool(manager).execute(
      { action: "rename", udid: "UDID", name: "Docs iPhone" },
      { sessionID: "s1" },
    )
    expect(calls.restarts).toEqual([{ kind: "ios", udid: "UDID" }])
    expect(calls.renames).toEqual([{ udid: "UDID", name: "Docs iPhone" }])
  })

  it("requires confirmation before erasing or deleting", async () => {
    const { manager, calls } = controlManager()
    await expect(
      simulatorTool(manager).execute(
        { action: "erase", udid: "UDID" },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("confirm: true")
    await expect(
      simulatorTool(manager).execute(
        { action: "delete", udid: "UDID" },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("confirm: true")
    expect(calls.erases).toEqual([])
    expect(calls.deletes).toEqual([])
  })

  it("erases and deletes after confirmation", async () => {
    const { manager, calls } = controlManager()
    const erased = await simulatorTool(manager).execute(
      { action: "erase", udid: "UDID", confirm: true },
      { sessionID: "s1" },
    )
    const deleted = await simulatorTool(manager).execute(
      { action: "delete", udid: "UDID", confirm: true },
      { sessionID: "s1" },
    )
    expect(calls.erases).toEqual([{ udid: "UDID" }])
    expect(calls.deletes).toEqual([{ udid: "UDID" }])
    expect(textOf(erased)).toContain("Erased")
    expect(textOf(deleted)).toContain("Deleted")
  })
})

describe("ios_simulator session routing", () => {
  it("sends each session's actions to its own manager", async () => {
    const first = controlManager()
    const second = controlManager()
    const tool = simulatorTool(async (sessionID) =>
      sessionID === "first" ? first.manager : second.manager,
    )
    await tool.execute(
      { action: "tap", x: 10, y: 20 },
      { sessionID: "first" },
    )
    await tool.execute(
      { action: "tap", x: 30, y: 40 },
      { sessionID: "second" },
    )
    expect(first.calls.taps).toEqual([[10, 20, undefined, undefined]])
    expect(second.calls.taps).toEqual([[30, 40, undefined, undefined]])
  })
})

describe("launch wait-for-debugger and read_screen", () => {
  it("passes wait_for_debugger and explains the hold", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      { action: "launch", bundleID: "com.example.App", wait_for_debugger: true },
      { sessionID: "s1" },
    )
    expect(calls.launches).toEqual([
      { bundleID: "com.example.App", waitForDebugger: true },
    ])
    expect(textOf(result)).toContain("held before its first instruction")
    expect(textOf(result)).toContain("ios_debugger attach")
  })

  it("appends a stable accessibility tree after tap", async () => {
    const { manager, calls } = controlManager()
    const result = await simulatorTool(manager).execute(
      { action: "tap", x: 20, y: 40, read_screen: true },
      { sessionID: "s1" },
    )
    expect(calls.taps).toEqual([[20, 40, undefined, undefined]])
    expect(calls.screens.length).toBeGreaterThanOrEqual(2)
    expect(textOf(result)).toContain("Accessibility tree")
    expect(textOf(result)).toContain('"text":"Home"')
  })
})
