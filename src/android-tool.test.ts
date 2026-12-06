import { describe, expect, it } from "vitest"
import { androidTool } from "./android-tool"
import type { SimulatorManager } from "./manager"
import type { DeviceKind, SimulatorState } from "./rpc"
import { simulatorTool } from "./tool"

function stateFor(kind: DeviceKind | undefined): SimulatorState {
  const attached =
    kind === "android"
      ? {
          id: "planner_phone",
          kind: "android" as const,
          serial: "emulator-5554",
          name: "planner_phone",
          runtime: "API 36",
          state: "Running",
          booted: true,
        }
      : kind === "ios"
        ? {
            id: "UDID",
            kind: "ios" as const,
            udid: "UDID",
            name: "iPhone 17",
            runtime: "iOS 27.0",
            state: "Booted",
            booted: true,
          }
        : undefined
  return {
    ...(kind ? { kind } : {}),
    ...(attached ? { attached } : {}),
    ...(kind === "android"
      ? { android: { adb: true, emulator: true, gRPC: true, video: "scrcpy" } }
      : {}),
    ...(kind === "ios" ? { axe: { installed: true } } : {}),
    busy: false,
    recording: false,
    liveTouch: true,
    settings: { scale: 0.5, bitrate: 4_000_000, androidWidth: 540, macClipboard: true },
    ...(kind === "android"
      ? {
          display: {
            width: 1080,
            height: 2400,
            scale: 2.625,
            orientation: "portrait",
          },
        }
      : {}),
  }
}

function fakeManager(kind: DeviceKind | undefined) {
  const calls = {
    listKinds: [] as Array<DeviceKind | undefined>,
    attaches: [] as Array<Record<string, unknown>>,
    detaches: 0,
    shutdowns: [] as Array<Record<string, unknown>>,
    buttons: [] as string[],
    keys: [] as number[],
    rotations: [] as Array<"left" | "right" | undefined>,
    describes: [] as boolean[],
    targets: [] as string[],
    taps: [] as unknown[][],
    previewFolders: [] as string[],
    touch2Paths: [] as Array<Record<string, unknown>>,
    clipboard: "",
    pressKeys: [] as Array<{ key: string; count: number }>,
    typed: [] as string[],
    logs: [] as Array<Record<string, unknown>>,
    crashes: [] as Array<Record<string, unknown>>,
    restarts: [] as Array<Record<string, unknown>>,
    androidDeletes: [] as string[],
    avdRenames: [] as Array<{ name: string; newName: string }>,
    avdWipes: [] as string[],
    renames: [] as Array<Record<string, unknown>>,
    erases: [] as Array<Record<string, unknown>>,
    deletes: [] as Array<Record<string, unknown>>,
  }
  const manager = {
    state: () => stateFor(kind),
    list: async (next?: DeviceKind) => {
      calls.listKinds.push(next)
      return []
    },
    agent: async <T>(
      _sessionID: string,
      _action: string,
      fn: () => Promise<T>,
    ): Promise<T> => fn(),
    human: async <T>(_action: string, fn: () => Promise<T>): Promise<T> => fn(),
    attach: async (input: Record<string, unknown>) => {
      calls.attaches.push(input)
      return stateFor("android")
    },
    detach: async () => {
      calls.detaches += 1
      return stateFor(undefined)
    },
    shutdown: async (input: Record<string, unknown>) => {
      calls.shutdowns.push(input)
      return stateFor(undefined)
    },
    restart: async (input: Record<string, unknown>) => {
      calls.restarts.push(input)
      return stateFor(kind)
    },
    deleteAndroidAvd: async (name: string) => {
      calls.androidDeletes.push(name)
      return stateFor(undefined)
    },
    renameAndroidAvd: async (name: string, newName: string) => {
      calls.avdRenames.push({ name, newName })
      return stateFor("android")
    },
    wipeAndroidAvd: async (name: string) => {
      calls.avdWipes.push(name)
      return stateFor(undefined)
    },
    renameDevice: async (input: Record<string, unknown>) => {
      calls.renames.push(input)
      return stateFor("ios")
    },
    eraseDevice: async (input: Record<string, unknown>) => {
      calls.erases.push(input)
      return stateFor(undefined)
    },
    deleteDevice: async (input: Record<string, unknown>) => {
      calls.deletes.push(input)
      return stateFor(undefined)
    },
    captureForTool: async () => ({
      path: "",
      png: "cG5n",
      pixelWidth: 540,
      pixelHeight: 1200,
      width: 1080,
      height: 2400,
      scale: 2.625,
    }),
    tap: async (...args: unknown[]) => {
      calls.taps.push(args)
    },
    swipe: async () => undefined,
    type: async (text: string) => {
      calls.typed.push(text)
    },
    button: async (name: string) => {
      calls.buttons.push(name)
    },
    key: async (code: number) => {
      calls.keys.push(code)
    },
    touch2Path: async (points: unknown[], unit: string) => {
      calls.touch2Paths.push({ points, unit })
    },
    pressKey: async (key: string, count: number) => {
      calls.pressKeys.push({ key, count })
    },
    logs: async (options: Record<string, unknown>) => {
      calls.logs.push(options)
      return "11-27 10:00:00.100 I/MyApp [1234]: hello"
    },
    crashReport: async (options: Record<string, unknown>) => {
      calls.crashes.push(options)
      return { text: "FATAL EXCEPTION: main" }
    },
    deviceClipboard: async () => calls.clipboard,
    setDeviceClipboard: async (text: string) => {
      calls.clipboard = text
    },
    rotate: async (direction?: "left" | "right") => {
      calls.rotations.push(direction)
      return stateFor("android")
    },
    describe: async (agent: boolean) => {
      calls.describes.push(agent)
      return '{"snapshot":"snap-1","rows":[{"ref":"e1","text":"Search settings"}]}'
    },
    tapTarget: async (target: { ref?: string }) => {
      calls.targets.push(target.ref ?? "")
    },
    openUrl: async () => "",
    launch: async () => "",
    install: async () => "",
    previewsPage: async (input: { folder?: string }) => {
      calls.previewFolders.push(input.folder ?? "")
      return {
        path: `${input.folder ?? "/tmp/previews"}/index.html`,
        folder: input.folder ?? "/tmp/previews",
        count: 2,
      }
    },
  } as unknown as SimulatorManager
  return { manager, calls }
}

describe("ios_simulator scoping", () => {
  it("redirects status when Android is attached", async () => {
    const { manager } = fakeManager("android")
    const result = (await simulatorTool(manager).execute(
      { action: "status" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(result.content[0].text).toContain("android_emulator")
  })

  it("lists only iOS devices", async () => {
    const { manager, calls } = fakeManager("ios")
    await simulatorTool(manager).execute({ action: "list" }, { sessionID: "s1" })
    expect(calls.listKinds).toEqual(["ios"])
  })

  it("rejects iOS actions while Android is attached", async () => {
    const { manager } = fakeManager("android")
    await expect(
      simulatorTool(manager).execute(
        { action: "tap", x: 1, y: 1 },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow(/use android_emulator/i)
  })
})

describe("android_emulator", () => {
  it("reports the active video backend", async () => {
    const { manager } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "status" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(result.content[0].text).toContain("Video: scrcpy")
  })

  it("attaches an AVD through the shared facade", async () => {
    const { manager, calls } = fakeManager(undefined)
    await androidTool(manager).execute(
      { action: "attach", id: "planner_phone" },
      { sessionID: "s1" },
    )
    expect(calls.attaches).toEqual([
      { kind: "android", id: "planner_phone", boot: undefined },
    ])
  })

  it("lists only Android devices", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute({ action: "list" }, { sessionID: "s1" })
    expect(calls.listKinds).toEqual(["android"])
  })

  it("returns the PNG plus display sizes for a screenshot", async () => {
    const { manager } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "screenshot" },
      { sessionID: "s1" },
    )) as { content: Array<{ type: string; text?: string; mime?: string }> }
    expect(result.content[1]).toMatchObject({ type: "file", mime: "image/png" })
    expect(result.content[0].text).toContain("1080×2400")
  })

  it("types text and accepts Claude's text alias", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute(
      { action: "type", text: "hello" },
      { sessionID: "s1" },
    )
    await androidTool(manager).execute(
      { action: "text", text: "world" },
      { sessionID: "s1" },
    )
    expect(calls.typed).toEqual(["hello", "world"])
  })

  it("presses Android navigation buttons", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute({ action: "button", button: "back" }, { sessionID: "s1" })
    expect(calls.buttons).toEqual(["back"])
  })

  it("presses a named key", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "key", key: "enter" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.keys).toEqual([66])
    expect(result.content[0].text).toContain("enter")
  })

  it("presses a raw keycode", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute(
      { action: "key", keycode: 66 },
      { sessionID: "s1" },
    )
    expect(calls.keys).toEqual([66])
  })

  it("requires exactly one key input", async () => {
    const { manager } = fakeManager("android")
    await expect(
      androidTool(manager).execute({ action: "key" }, { sessionID: "s1" }),
    ).rejects.toThrow("exactly one")
  })

  it("describes the UI in agent and tree modes", async () => {
    const { manager, calls } = fakeManager("android")
    const agent = (await androidTool(manager).execute(
      { action: "describe" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(agent.content[0].text).toContain("Search settings")
    await androidTool(manager).execute(
      { action: "describe", mode: "tree" },
      { sessionID: "s1" },
    )
    expect(calls.describes).toEqual([true, false])
  })

  it("taps an accessibility ref", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "tap", ref: "e4" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.targets).toEqual(["e4"])
    expect(result.content[0].text).toContain("e4")
  })

  it("requires coordinates or a ref for tap", async () => {
    const { manager } = fakeManager("android")
    await expect(
      androidTool(manager).execute({ action: "tap" }, { sessionID: "s1" }),
    ).rejects.toThrow("ref")
  })

  it("does not list accessibility describe as unsupported", () => {
    const { manager } = fakeManager("android")
    expect(androidTool(manager).description).not.toContain(
      "does not support accessibility describe",
    )
  })

  it("rotates through the shared facade", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "rotate", direction: "left" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.rotations).toEqual(["left"])
    expect(result.content[0].text).toContain("Rotated left")
  })

  it("does not list rotation as unsupported", () => {
    const { manager } = fakeManager("android")
    expect(androidTool(manager).description).not.toContain("describe, rotation")
  })

  it("does not list key events as unsupported", () => {
    const { manager } = fakeManager("android")
    expect(androidTool(manager).description).not.toContain("key events")
  })

  it("presses a named key and returns the accessibility tree", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "press_key", key: "return", count: 2, read_screen: true },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.pressKeys).toEqual([{ key: "return", count: 2 }])
    expect(result.content[0].text).toContain("Pressed return 2 times")
    expect(result.content[0].text).toContain("Accessibility tree")
    expect(result.content[0].text).toContain("Search settings")
  })

  it("reads logcat and crash reports for the app", async () => {
    const { manager, calls } = fakeManager("android")
    const logs = (await androidTool(manager).execute(
      {
        action: "logs",
        bundle_id: "com.example.App",
        tail: 25,
        level: "error",
        filter: "network",
      },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    const crash = (await androidTool(manager).execute(
      { action: "crash_report", bundle_id: "com.example.App" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.logs).toEqual([
      {
        bundleID: "com.example.App",
        tail: 25,
        level: "error",
        filter: "network",
      },
    ])
    expect(logs.content[0].text).toContain("hello")
    expect(calls.crashes).toEqual([{ bundleID: "com.example.App" }])
    expect(crash.content[0].text).toContain("FATAL EXCEPTION")
  })

  it("accepts inspect as an alias for describe", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute(
      { action: "inspect", mode: "tree" },
      { sessionID: "s1" },
    )
    expect(calls.describes).toEqual([false])
  })

  it("sends two-finger paths with delays and a unit", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      {
        action: "touch2_path",
        unit: "percent",
        points2: [
          { x1: 0.25, y1: 0.5, x2: 0.75, y2: 0.5 },
          { x1: 0.3, y1: 0.6, x2: 0.7, y2: 0.4, dt_ms: 120 },
        ],
      },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.touch2Paths).toEqual([
      {
        points: [
          { x1: 0.25, y1: 0.5, x2: 0.75, y2: 0.5 },
          { x1: 0.3, y1: 0.6, x2: 0.7, y2: 0.4, dtMs: 120 },
        ],
        unit: "percent",
      },
    ])
    expect(result.content[0].text).toContain("Two-finger touch")
  })

  it("round-trips the Android clipboard", async () => {
    const { manager } = fakeManager("android")
    const set = (await androidTool(manager).execute(
      { action: "set_clipboard", text: "hello" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    const get = (await androidTool(manager).execute(
      { action: "clipboard" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(set.content[0].text).toContain("5 characters")
    expect(get.content[0].text).toBe("hello")
  })

  it("packs rendered Compose previews into a page", async () => {
    const { manager, calls } = fakeManager("android")
    const result = (await androidTool(manager).execute(
      { action: "previews_page", app_path: "/tmp/compose" },
      { sessionID: "s1" },
    )) as { content: Array<{ text: string }> }
    expect(calls.previewFolders).toEqual(["/tmp/compose"])
    expect(result.content[0].text).toContain("/tmp/compose/index.html")
  })

  it("restarts an AVD and deletes one after confirmation", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute(
      { action: "restart", id: "planner_phone" },
      { sessionID: "s1" },
    )
    await androidTool(manager).execute(
      { action: "delete_avd", id: "planner_phone", confirm: true },
      { sessionID: "s1" },
    )
    expect(calls.restarts).toEqual([{ kind: "android", id: "planner_phone" }])
    expect(calls.androidDeletes).toEqual(["planner_phone"])
  })

  it("renames an AVD and wipes one after confirmation", async () => {
    const { manager, calls } = fakeManager("android")
    await androidTool(manager).execute(
      { action: "rename_avd", id: "planner_phone", name: "planner_phone_2" },
      { sessionID: "s1" },
    )
    await androidTool(manager).execute(
      { action: "wipe_avd", id: "planner_phone_2", confirm: true },
      { sessionID: "s1" },
    )
    expect(calls.avdRenames).toEqual([
      { name: "planner_phone", newName: "planner_phone_2" },
    ])
    expect(calls.avdWipes).toEqual(["planner_phone_2"])
  })

  it("requires confirmation before wiping an AVD", async () => {
    const { manager, calls } = fakeManager("android")
    await expect(
      androidTool(manager).execute(
        { action: "wipe_avd", id: "planner_phone" },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("confirm: true")
    expect(calls.avdWipes).toEqual([])
  })

  it("requires confirmation before deleting an AVD", async () => {
    const { manager, calls } = fakeManager("android")
    await expect(
      androidTool(manager).execute(
        { action: "delete_avd", id: "planner_phone" },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow("confirm: true")
    expect(calls.androidDeletes).toEqual([])
  })

  it("routes each session's Android actions to its own manager", async () => {
    const first = fakeManager("android")
    const second = fakeManager("android")
    const tool = androidTool(async (sessionID) =>
      sessionID === "first" ? first.manager : second.manager,
    )
    await tool.execute({ action: "tap", x: 10, y: 20 }, { sessionID: "first" })
    await tool.execute({ action: "tap", x: 30, y: 40 }, { sessionID: "second" })
    expect(first.calls.taps).toEqual([[10, 20, undefined]])
    expect(second.calls.taps).toEqual([[30, 40, undefined]])
  })

  it("rejects Android actions while iOS is attached", async () => {
    const { manager } = fakeManager("ios")
    await expect(
      androidTool(manager).execute(
        { action: "tap", x: 1, y: 1 },
        { sessionID: "s1" },
      ),
    ).rejects.toThrow(/use ios_simulator/i)
  })
})
