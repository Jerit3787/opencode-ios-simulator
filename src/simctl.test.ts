import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  appBundleID,
  buildArguments,
  installAndLaunch,
  logPredicate,
  launchArguments,
  parseIosRuntimes,
  parseLaunchPid,
  parseLogEntries,
  parseStatusBarMode,
  pickDefaultDevice,
  runtimeLabel,
  screenshotDisplayFor,
  simctlCreateArgs,
  simctlDeleteArgs,
  simctlEraseArgs,
  simctlRenameArgs,
  slowAnimationArgs,
  type SimctlDevice,
} from "./simctl"

function device(name: string, booted = false): SimctlDevice {
  return {
    udid: name.toLowerCase().replaceAll(" ", "-"),
    name,
    runtime: "iOS 27.0",
    state: booted ? "Booted" : "Shutdown",
    booted,
  }
}

describe("runtimeLabel", () => {
  it("turns a simulator runtime identifier into a readable version", () => {
    expect(runtimeLabel("com.apple.CoreSimulator.SimRuntime.iOS-27-0")).toBe("iOS 27.0")
    expect(runtimeLabel("com.apple.CoreSimulator.SimRuntime.watchOS-11-2")).toBe("watchOS 11.2")
    expect(
      runtimeLabel("com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4"),
    ).toBe("iOS 27.2")
  })

  it("leaves an unknown identifier readable", () => {
    expect(runtimeLabel("custom")).toBe("custom")
  })
})

describe("device lifecycle commands", () => {
  it("builds rename, erase, and delete arguments", () => {
    expect(simctlRenameArgs("UDID", "Docs iPhone")).toEqual([
      "rename",
      "UDID",
      "Docs iPhone",
    ])
    expect(simctlEraseArgs("UDID")).toEqual(["erase", "UDID"])
    expect(simctlDeleteArgs("UDID")).toEqual(["delete", "UDID"])
  })
})

describe("slow animations", () => {
  it("writes the guest default and posts its notification", () => {
    expect(slowAnimationArgs("UDID", true)).toEqual([
      [
        "spawn",
        "UDID",
        "defaults",
        "write",
        "com.apple.UIKit",
        "SimulatorSlowMotionAnimationState",
        "-bool",
        "YES",
      ],
      [
        "spawn",
        "UDID",
        "notifyutil",
        "-p",
        "com.apple.UIKit.SimulatorSlowMotionAnimationState",
      ],
    ])
    expect(slowAnimationArgs("UDID", false)[0]?.at(-1)).toBe("NO")
  })
})

describe("parseIosRuntimes", () => {
  const SAMPLE = JSON.stringify({
    runtimes: [
      {
        identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        name: "iOS 27.2",
        version: "27.2",
        buildversion: "24B8117",
        isAvailable: true,
        platform: "iOS",
        supportedDeviceTypes: [
          {
            identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
            name: "iPhone 18 Pro",
          },
          {
            identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
            name: "iPhone Duo",
          },
        ],
      },
      {
        identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
        name: "iOS 27.2",
        version: "27.2",
        buildversion: "24B91014",
        isAvailable: true,
        platform: "iOS",
        supportedDeviceTypes: [
          {
            identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
            name: "iPhone Duo",
          },
        ],
      },
      {
        identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
        name: "iOS 27.0",
        version: "27.0",
        buildversion: "24A1",
        isAvailable: false,
        platform: "iOS",
        supportedDeviceTypes: [
          {
            identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
            name: "iPhone 18 Pro",
          },
        ],
      },
    ],
  })

  it("keeps available iOS runtimes and their supported device types", () => {
    const runtimes = parseIosRuntimes(SAMPLE)
    expect(runtimes).toHaveLength(2)
    const generic = runtimes.find(
      (runtime) => runtime.id === "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
    )
    const duo = runtimes.find(
      (runtime) =>
        runtime.id ===
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
    )
    expect(generic?.build).toBe("24B8117")
    expect(generic?.deviceTypes.map((deviceType) => deviceType.name)).toEqual([
      "iPhone 18 Pro",
      "iPhone Duo",
    ])
    expect(duo?.build).toBe("24B91014")
    expect(duo?.deviceTypes).toEqual([
      {
        id: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
        name: "iPhone Duo",
      },
    ])
  })

  it("skips non-iOS, malformed, and device-less runtimes and sorts newest first", () => {
    const runtimes = parseIosRuntimes(
      JSON.stringify({
        runtimes: [
          {
            identifier: "com.apple.CoreSimulator.SimRuntime.iOS-26-1",
            name: "iOS 26.1",
            version: "26.1",
            isAvailable: true,
            platform: "iOS",
            supportedDeviceTypes: [
              {
                identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
                name: "iPhone 18 Pro",
              },
            ],
          },
          {
            identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
            name: "iOS 27.0",
            version: "27.0",
            isAvailable: true,
            platform: "iOS",
            supportedDeviceTypes: [
              {
                identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
                name: "iPhone 18 Pro",
              },
            ],
          },
          {
            identifier: "com.apple.CoreSimulator.SimRuntime.watchOS-27-0",
            name: "watchOS 27.0",
            version: "27.0",
            isAvailable: true,
            platform: "watchOS",
            supportedDeviceTypes: [
              {
                identifier: "com.apple.CoreSimulator.SimDeviceType.Apple-Watch",
                name: "Apple Watch",
              },
            ],
          },
          {
            identifier: "com.apple.CoreSimulator.SimRuntime.iOS-25-0",
            name: "iOS 25.0",
            version: "25.0",
            isAvailable: true,
            platform: "iOS",
            supportedDeviceTypes: [],
          },
          {
            identifier: "bad",
            version: "not-a-version",
            supportedDeviceTypes: [],
          },
          null,
        ],
      }),
    )
    expect(runtimes.map((runtime) => runtime.version)).toEqual(["27.0", "26.1"])
    expect(runtimes[0]?.build).toBe("")
  })

  it("rejects a runtime list with the wrong shape", () => {
    expect(() => parseIosRuntimes("{}")).toThrow(
      "simctl's runtime list has an unexpected shape",
    )
  })
})

describe("simctlCreateArgs", () => {
  it("builds the simctl create invocation", () => {
    expect(
      simctlCreateArgs(
        "Probe",
        "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      ),
    ).toEqual([
      "create",
      "Probe",
      "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
    ])
  })
})

describe("screenshotDisplayFor", () => {
  it("captures the outer screen when closed and the inner screen otherwise", () => {
    expect(screenshotDisplayFor("closed")).toBe("primary")
    expect(screenshotDisplayFor("half_open")).toBe("primary-1")
    expect(screenshotDisplayFor("open")).toBe("primary-1")
    expect(screenshotDisplayFor(undefined)).toBeUndefined()
  })
})

describe("parseStatusBarMode", () => {
  it("treats an empty override list as live", () => {
    expect(
      parseStatusBarMode("Current Status Bar Overrides:\n=============================\n"),
    ).toBe("live")
  })

  it("recognizes the time-only preset", () => {
    expect(parseStatusBarMode("Current Status Bar Overrides:\nTime: 9:41 \n")).toBe(
      "9:41",
    )
  })

  it("recognizes the full screenshot preset", () => {
    expect(
      parseStatusBarMode(
        "Time: 9:41\nWiFi Bars: 3\nCell Bars: 4\nBattery Level: 100\n",
      ),
    ).toBe("9:41-full")
  })

  it("calls anything else custom", () => {
    expect(parseStatusBarMode("Time: 8:00\nBattery Level: 50\n")).toBe("custom")
  })
})

describe("pickDefaultDevice", () => {
  it("prefers a device that is already booted", () => {
    const devices = [device("iPhone 17"), device("iPad Air", true), device("iPhone 18 Pro")]
    expect(pickDefaultDevice(devices)?.name).toBe("iPad Air")
  })

  it("prefers iPhone 17 when nothing is booted", () => {
    const devices = [device("iPhone 18 Pro"), device("iPhone 17"), device("iPad Air")]
    expect(pickDefaultDevice(devices)?.name).toBe("iPhone 17")
  })

  it("falls back to any iPhone, then the first device", () => {
    expect(pickDefaultDevice([device("iPad Air"), device("iPhone Air")])?.name).toBe("iPhone Air")
    expect(pickDefaultDevice([device("iPad Air"), device("Apple TV")])?.name).toBe("iPad Air")
  })

  it("returns undefined for an empty inventory", () => {
    expect(pickDefaultDevice([])).toBeUndefined()
  })
})

describe("app bundles", () => {
  it("reads the bundle identifier from a built .app", async () => {
    const root = await mkdtemp(join(tmpdir(), "opencode-app-"))
    try {
      const app = join(root, "Planner.app")
      await mkdir(app)
      await writeFile(
        join(app, "Info.plist"),
        `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.example.Planner</string>
</dict></plist>`,
      )
      await expect(appBundleID(app)).resolves.toBe("com.example.Planner")
      await expect(appBundleID("/missing/Planner.app", "com.example.Explicit")).resolves.toBe(
        "com.example.Explicit",
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it("rejects a relative path or a folder with no Info.plist before installing", async () => {
    await expect(installAndLaunch("UDID", "Build/Planner.app")).rejects.toThrow(
      "absolute path",
    )
    const root = await mkdtemp(join(tmpdir(), "opencode-app-"))
    try {
      await expect(installAndLaunch("UDID", join(root, "Planner.app"))).rejects.toThrow(
        "No Info.plist",
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("buildArguments", () => {
  it("builds a project for the generic simulator by default", () => {
    const args = buildArguments({
      projectPath: "/work/Planner.xcodeproj",
      scheme: "Runner",
      derivedDataPath: "/tmp/derived",
    })
    expect(args).toEqual([
      "-project",
      "/work/Planner.xcodeproj",
      "-scheme",
      "Runner",
      "-configuration",
      "Debug",
      "-destination",
      "generic/platform=iOS Simulator",
      "-derivedDataPath",
      "/tmp/derived",
      "-skipMacroValidation",
      "build",
    ])
  })

  it("targets an attached UDID and asks for JSON build settings", () => {
    const args = buildArguments(
      {
        workspacePath: "/work/Planner.xcworkspace",
        scheme: "Runner",
        configuration: "Release",
        udid: "ABC-123",
        derivedDataPath: "/tmp/derived",
      },
      "showBuildSettings",
    )
    expect(args).toContain("platform=iOS Simulator,id=ABC-123")
    expect(args).toContain("Release")
    expect(args.slice(-2)).toEqual(["-showBuildSettings", "-json"])
  })

  it("uses a simulator name when no UDID is given", () => {
    const args = buildArguments({
      workspacePath: "/work/Planner.xcworkspace",
      scheme: "Runner",
      device: "iPhone 18 Pro",
      derivedDataPath: "/tmp/derived",
    })
    expect(args).toContain("platform=iOS Simulator,name=iPhone 18 Pro")
  })

  it("rejects ambiguous or relative containers", () => {
    expect(() =>
      buildArguments({
        projectPath: "/work/A.xcodeproj",
        workspacePath: "/work/A.xcworkspace",
        scheme: "A",
        derivedDataPath: "/tmp/d",
      }),
    ).toThrow("exactly one")
    expect(() =>
      buildArguments({
        projectPath: "A.xcodeproj",
        scheme: "A",
        derivedDataPath: "/tmp/d",
      }),
    ).toThrow("absolute")
  })
})

describe("parseLogEntries", () => {
  const entries = [
    { eventType: "activityCreateEvent", eventMessage: "ignored", messageType: "Default" },
    { eventType: "logEvent", messageType: "Debug", eventMessage: "debug line", subsystem: "com.example.app" },
    { eventType: "logEvent", messageType: "Info", eventMessage: "info line", subsystem: "com.example.app" },
    { eventType: "logEvent", messageType: "Default", eventMessage: "network finished", subsystem: "com.apple.CFNetwork", category: "Summary" },
    { eventType: "logEvent", messageType: "Error", eventMessage: "network failed", subsystem: "com.apple.CFNetwork", category: "Summary" },
    { eventType: "logEvent", messageType: "Fault", eventMessage: "crashed", subsystem: "com.example.app" },
  ]
  const output = JSON.stringify(entries)

  it("drops activity events and honors the minimum level", () => {
    const lines = parseLogEntries(output, { level: "error" })
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain("network failed")
    expect(lines[1]).toContain("crashed")
  })

  it("filters by message, subsystem, or category and returns the newest tail", () => {
    expect(parseLogEntries(output, { filter: "CFNETWORK" })).toHaveLength(2)
    expect(parseLogEntries(output, { filter: "Summary", tail: 1 })).toHaveLength(1)
    expect(parseLogEntries(output, { filter: "Summary", tail: 1 })[0]).toContain(
      "network failed",
    )
  })

  it("returns nothing for malformed or empty output", () => {
    expect(parseLogEntries("not json")).toEqual([])
    expect(parseLogEntries("[]")).toEqual([])
  })
})

describe("logPredicate", () => {
  it("uses a PID when one is known and escapes process names", () => {
    expect(logPredicate("Runner", 42)).toBe("processIdentifier == 42")
    expect(logPredicate('My "App"')).toBe('process == "My \\"App\\""')
  })
})

describe("parseLaunchPid", () => {
  it("reads simctl launch's bundle: pid output", () => {
    expect(parseLaunchPid("com.example.App: 12345")).toBe(12345)
    expect(parseLaunchPid("com.example.App: 12345\n")).toBe(12345)
    expect(parseLaunchPid("no pid here")).toBeUndefined()
    expect(parseLaunchPid("com.example.App: 0")).toBeUndefined()
  })
})

describe("launchArguments", () => {
  it("adds the debugger hold flag before the device and bundle", () => {
    expect(
      launchArguments("UDID", "com.example.App", { waitForDebugger: true }),
    ).toEqual([
      "launch",
      "--wait-for-debugger",
      "UDID",
      "com.example.App",
    ])
    expect(launchArguments("UDID", "com.example.App")).toEqual([
      "launch",
      "UDID",
      "com.example.App",
    ])
  })
})
