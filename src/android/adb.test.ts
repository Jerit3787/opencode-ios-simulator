import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  AndroidTools,
  avdRenameArgs,
  avdWipeArgs,
  parseAdbDevices,
  parseAvdList,
  parseAvdRuntime,
  parseDeviceProfiles,
  parseInstalledSystemImages,
  resolveSdkBinary,
  resolveSdkRoot,
  resolveSdkTool,
  type CommandRunner,
} from "./adb"

function fakeRunner(outputs: string[] = []): {
  calls: string[][]
  run: CommandRunner
} {
  const calls: string[][] = []
  let index = 0
  return {
    calls,
    run: async (_command, args) => {
      calls.push(args)
      const stdout = outputs[index++] ?? ""
      return { code: 0, stdout, stderr: "" }
    },
  }
}

describe("parsers", () => {
  it("reads AVD names", () => {
    expect(parseAvdList("planner_phone\nPixel_9\n\n")).toEqual([
      "planner_phone",
      "Pixel_9",
    ])
  })

  it("reads running emulator serials", () => {
    expect(
      parseAdbDevices(
        "List of devices attached\nemulator-5554 device product:sdk model:sdk transport_id:7\n",
      ),
    ).toEqual([{ serial: "emulator-5554", state: "device" }])
  })

  it("labels an AVD from config.ini", () => {
    expect(parseAvdRuntime("target=android-36\n")).toBe("API 36")
    expect(
      parseAvdRuntime(
        "image.sysdir.1=system-images/android-35/google_apis/arm64-v8a\n",
      ),
    ).toBe("API 35")
    expect(parseAvdRuntime("AvdId=planner_phone\n")).toBeUndefined()
  })
})

describe("SDK lookup", () => {
  it("prefers ANDROID_HOME and falls back to the macOS SDK path", () => {
    expect(
      resolveSdkRoot({
        env: { ANDROID_HOME: "/sdk" },
        home: "/home",
        exists: () => true,
      }),
    ).toBe("/sdk")
    expect(
      resolveSdkRoot({
        env: {},
        home: "/home",
        exists: (path) => path === "/home/Library/Android/sdk",
      }),
    ).toBe("/home/Library/Android/sdk")
  })

  it("checks the actual SDK binaries and falls back to PATH", () => {
    expect(
      resolveSdkBinary({
        name: "adb",
        env: { ANDROID_HOME: "/sdk", PATH: "/bin" },
        home: "/home",
        exists: (path) => path === "/sdk/platform-tools/adb",
      }),
    ).toBe("/sdk/platform-tools/adb")
    expect(
      resolveSdkBinary({
        name: "adb",
        env: { ANDROID_HOME: "/sdk", PATH: "/bin" },
        home: "/home",
        exists: (path) => path === "/bin/adb",
      }),
    ).toBe("/bin/adb")
  })

  it("resolves each tool independently", async () => {
    const tools = await AndroidTools.create({
      env: { ANDROID_HOME: "/sdk", PATH: "/bin" },
      home: "/home",
      exists: (path) => path === "/bin/adb" || path === "/bin/emulator",
    })
    expect(tools.adbPath).toBe("/bin/adb")
    expect(tools.emulatorPath).toBe("/bin/emulator")
  })
})

describe("AndroidTools", () => {
  it("maps buttons to Android keyevents", async () => {
    const { calls, run } = fakeRunner(["", "", ""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.button("emulator-5554", "back")
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "input",
      "keyevent",
      "4",
    ])
    await tools.button("emulator-5554", "home")
    expect(calls[1]?.at(-1)).toBe("3")
    await tools.button("emulator-5554", "recents")
    expect(calls[2]?.at(-1)).toBe("187")
  })

  it("runs named key events", async () => {
    const { calls, run } = fakeRunner([""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.key("emulator-5554", 66)
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "input",
      "keyevent",
      "66",
    ])
  })

  it("reads and sets the user rotation", async () => {
    const { calls, run } = fakeRunner(["lock 1", "", ""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    expect(await tools.rotation("emulator-5554")).toBe(1)
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "wm",
      "user-rotation",
    ])
    await tools.setRotation("emulator-5554", 1)
    expect(calls[1]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "wm",
      "fixed-to-user-rotation",
      "enabled",
    ])
    expect(calls[2]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "wm",
      "user-rotation",
      "lock",
      "1",
    ])
  })

  it("dumps the UI hierarchy", async () => {
    const { calls, run } = fakeRunner([
      "UI hierchary dumped to: /sdcard/window_dump.xml",
      '<hierarchy rotation="0"><node bounds="[0,0][10,10]" /></hierarchy>',
      "",
    ])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    expect(await tools.dumpUi("emulator-5554")).toContain("<hierarchy")
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "uiautomator",
      "dump",
      "/sdcard/window_dump.xml",
    ])
    expect(calls[1]).toEqual([
      "-s",
      "emulator-5554",
      "exec-out",
      "cat",
      "/sdcard/window_dump.xml",
    ])
    expect(calls[2]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "rm",
      "-f",
      "/sdcard/window_dump.xml",
    ])
  })

  it("escapes typed text", async () => {
    const { calls, run } = fakeRunner([""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.typeText("emulator-5554", "hello world")
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "input text 'hello%sworld'",
    ])
  })

  it("quotes device-shell metacharacters in text and URLs", async () => {
    const { calls, run } = fakeRunner(["", ""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.typeText("emulator-5554", "hello & goodbye")
    expect(calls[0]?.at(-1)).toBe("input text 'hello%s&%sgoodbye'")
    await tools.openUrl("emulator-5554", "https://example.com/?a=1&b=2")
    expect(calls[1]?.at(-1)).toBe(
      "am start -a android.intent.action.VIEW -d 'https://example.com/?a=1&b=2'",
    )
  })

  it("reads the display and density", async () => {
    const { calls, run } = fakeRunner([
      "Physical size: 1080x2400\n",
      "Physical density: 420\n",
    ])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    expect(await tools.display("emulator-5554")).toEqual({
      width: 1080,
      height: 2400,
      density: 420,
    })
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "wm",
      "size",
    ])
    expect(calls[1]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "wm",
      "density",
    ])
  })

  it("reads the boot-complete property", async () => {
    const { calls, run } = fakeRunner(["1\n"])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    expect(await tools.bootCompleted("emulator-5554")).toBe(true)
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "getprop",
      "sys.boot_completed",
    ])
  })

  it("runs adb commands by argument", async () => {
    const { calls, run } = fakeRunner([""])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.runAdb([
      "-s",
      "emulator-5554",
      "forward",
      "tcp:1234",
      "localabstract:scrcpy_1",
    ])
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "forward",
      "tcp:1234",
      "localabstract:scrcpy_1",
    ])
  })

  it("runs the lifecycle and app commands", async () => {
    const { calls, run } = fakeRunner([
      "",
      "",
      "priority=0 preferredOrder=0\ncom.android.settings/.Settings\n",
      "",
      "",
    ])
    const tools = new AndroidTools({ adb: "adb", emulator: "emulator", run })
    await tools.shutdown("emulator-5554")
    expect(calls[0]).toEqual(["-s", "emulator-5554", "emu", "kill"])
    await tools.install("emulator-5554", "/tmp/app.apk")
    expect(calls[1]).toEqual([
      "-s",
      "emulator-5554",
      "install",
      "-r",
      "/tmp/app.apk",
    ])
    await tools.launch("emulator-5554", "com.android.settings")
    expect(calls[2]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "cmd",
      "package",
      "resolve-activity",
      "--brief",
      "-c",
      "android.intent.category.LAUNCHER",
      "com.android.settings",
    ])
    expect(calls[3]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "am",
      "start",
      "-W",
      "-n",
      "com.android.settings/.Settings",
    ])
    await tools.openUrl("emulator-5554", "https://example.com")
    expect(calls[4]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "am start -a android.intent.action.VIEW -d 'https://example.com'",
    ])
  })

  it("gives installs a long timeout", async () => {
    const calls: Array<{ args: string[]; timeoutMs?: number }> = []
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      run: async (_command, args, options) => {
        calls.push({ args, timeoutMs: options?.timeoutMs })
        return { code: 0, stdout: "", stderr: "" }
      },
    })
    await tools.install("emulator-5554", "/tmp/app.apk")
    expect(calls[0].timeoutMs).toBe(120_000)
  })

  it("lists AVDs with a runtime label from config.ini", async () => {
    const home = await mkdtemp(join(tmpdir(), "android-home-"))
    const avd = join(home, ".android", "avd", "planner_phone.avd")
    await mkdir(avd, { recursive: true })
    await writeFile(join(avd, "config.ini"), "target=android-36\n")
    const { calls, run } = fakeRunner(["planner_phone\n"])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      home,
      run,
    })
    expect(await tools.listAvds()).toEqual([
      { name: "planner_phone", runtime: "API 36", state: "Stopped", booted: false },
    ])
    expect(calls[0]).toEqual(["-list-avds"])
  })
})

describe("system images and device profiles", () => {
  it("normalizes installed system-image paths to package ids", () => {
    expect(
      parseInstalledSystemImages(`Installed packages:
  system-images/android-37.0/google_apis_playstore/arm64-v8a | 8.0.0 | Google Play ARM 64 v8a
  system-images;android-36;google_apis;x86_64 | 7.0.0 | Google APIs Intel x86_64
`),
    ).toEqual([
      "system-images;android-37.0;google_apis_playstore;arm64-v8a",
      "system-images;android-36;google_apis;x86_64",
    ])
  })

  it("reads installed system images from the SDK without sdkmanager", async () => {
    const root = await mkdtemp(join(tmpdir(), "android-sdk-"))
    const installed = join(
      root,
      "system-images",
      "android-37.0",
      "google_apis_playstore",
      "arm64-v8a",
    )
    await mkdir(installed, { recursive: true })
    await writeFile(join(installed, "package.xml"), "<package/>")
    const partial = join(
      root,
      "system-images",
      "android-35",
      "google_apis_playstore",
    )
    await mkdir(partial, { recursive: true })
    const calls: string[][] = []
    const tools = new AndroidTools({
      sdkRoot: root,
      run: async (_command, args) => {
        calls.push(args)
        return { code: 0, stdout: "", stderr: "" }
      },
    })
    expect(await tools.listSystemImages()).toEqual([
      "system-images;android-37.0;google_apis_playstore;arm64-v8a",
    ])
    expect(calls).toEqual([])
  })

  it("returns no images for a known SDK without system-images", async () => {
    const root = await mkdtemp(join(tmpdir(), "android-sdk-empty-"))
    const calls: string[][] = []
    const tools = new AndroidTools({
      sdkRoot: root,
      run: async (_command, args) => {
        calls.push(args)
        return { code: 0, stdout: "", stderr: "" }
      },
    })
    expect(await tools.listSystemImages()).toEqual([])
    expect(calls).toEqual([])
  })

  it("falls back to sdkmanager when the SDK root is unknown", async () => {
    const { calls, run } = fakeRunner([
      "system-images;android-36;google_apis;x86_64 | 7.0.0 | image",
    ])
    const tools = new AndroidTools({ sdkmanager: "sdkmanager", run })
    expect(await tools.listSystemImages()).toEqual([
      "system-images;android-36;google_apis;x86_64",
    ])
    expect(calls[0]).toEqual(["--list_installed"])
  })

  it("reads avdmanager device profiles", () => {
    expect(
      parseDeviceProfiles(`Available devices definitions:
id: 0 or "ai_glasses_displayless"
    Name: Audio Glasses
    OEM : Google
    Tag : ai-glasses
---------
id: 7 or "pixel_7"
    Name: Pixel 7
    OEM : Google
    Tag : android-automotive
`),
    ).toEqual([
      { id: "ai_glasses_displayless", name: "Audio Glasses" },
      { id: "pixel_7", name: "Pixel 7" },
    ])
  })

  it("resolves command-line tools from the SDK", () => {
    expect(
      resolveSdkTool({
        name: "avdmanager",
        env: { ANDROID_HOME: "/sdk" },
        home: "/home",
        exists: (path) => path === "/sdk/cmdline-tools/latest/bin/avdmanager",
      }),
    ).toBe("/sdk/cmdline-tools/latest/bin/avdmanager")
  })
})

describe("createAvd", () => {
  const image =
    "system-images;android-37.0;google_apis_playstore;arm64-v8a"

  it("creates an installed image with the selected device profile", async () => {
    const { calls, run } = fakeRunner([
      "",
      `system-images/android-37.0/google_apis_playstore/arm64-v8a | 8.0.0 | image`,
      "",
    ])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await tools.createAvd({ name: "opencode_probe", image, device: "pixel_7" })
    expect(calls[2]).toEqual([
      "create",
      "avd",
      "-n",
      "opencode_probe",
      "-k",
      image,
      "-d",
      "pixel_7",
    ])
  })

  it("refuses duplicates before invoking avdmanager", async () => {
    const { calls, run } = fakeRunner(["opencode_probe\n"])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await expect(
      tools.createAvd({ name: "opencode_probe", image, device: "pixel_7" }),
    ).rejects.toThrow("already exists")
    expect(calls).toHaveLength(1)
  })

  it("names the sdkmanager package when the image is missing", async () => {
    const { run } = fakeRunner([
      "",
      "system-images/android-36/google_apis;arm64-v8a | 8.0.0 | other",
    ])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await expect(
      tools.createAvd({ name: "opencode_probe", image, device: "pixel_7" }),
    ).rejects.toThrow(`sdkmanager "${image}"`)
  })
})

describe("deleteAvd", () => {
  it("deletes an existing AVD with avdmanager", async () => {
    const { calls, run } = fakeRunner(["opencode_probe\n", ""])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await tools.deleteAvd("opencode_probe")
    expect(calls).toEqual([
      ["-list-avds"],
      ["delete", "avd", "-n", "opencode_probe"],
    ])
  })

  it("rejects an unknown AVD before invoking avdmanager", async () => {
    const { calls, run } = fakeRunner([""])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await expect(tools.deleteAvd("missing")).rejects.toThrow(
      'No Android AVD named "missing"',
    )
    expect(calls).toEqual([["-list-avds"]])
  })
})

describe("renameAvd and wipeAvd", () => {
  it("builds the exact move and wipe arguments", () => {
    expect(avdRenameArgs("old", "new")).toEqual([
      "move",
      "avd",
      "-n",
      "old",
      "-r",
      "new",
    ])
    expect(avdWipeArgs("old")).toEqual([
      "-avd",
      "old",
      "-wipe-data",
      "-no-window",
      "-no-audio",
      "-no-boot-anim",
      "-no-snapshot",
      "-no-snapshot-save",
      "-gpu",
      "swiftshader_indirect",
      "-quit-after-boot",
      "120",
    ])
  })

  it("renames with avdmanager move avd", async () => {
    const { calls, run } = fakeRunner(["opencode_probe\n", ""])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await tools.renameAvd("opencode_probe", "opencode_probe_2")
    expect(calls).toEqual([
      ["-list-avds"],
      ["move", "avd", "-n", "opencode_probe", "-r", "opencode_probe_2"],
    ])
  })

  it("refuses to rename over an existing AVD", async () => {
    const { calls, run } = fakeRunner(["opencode_probe\nopencode_probe_2\n"])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await expect(
      tools.renameAvd("opencode_probe", "opencode_probe_2"),
    ).rejects.toThrow("already exists")
    expect(calls).toEqual([["-list-avds"]])
  })

  it("wipes a stopped AVD headlessly and quits after boot", async () => {
    const { calls, run } = fakeRunner([
      "opencode_probe\n",
      "List of devices attached\n",
      "",
    ])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await tools.wipeAvd("opencode_probe")
    expect(calls).toEqual([
      ["-list-avds"],
      ["devices", "-l"],
      avdWipeArgs("opencode_probe"),
    ])
  })

  it("refuses to wipe a running AVD", async () => {
    const { calls, run } = fakeRunner([
      "opencode_probe\n",
      "List of devices attached\nemulator-5554 device product:sdk model:sdk transport_id:7\n",
      "opencode_probe\n",
    ])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    await expect(tools.wipeAvd("opencode_probe")).rejects.toThrow("Shut down")
    expect(calls).toEqual([
      ["-list-avds"],
      ["devices", "-l"],
      ["-s", "emulator-5554", "emu", "avd", "name"],
    ])
  })
})

describe("AndroidTools.crashReport", () => {
  it("reports a dead app's crash without requiring a live pid", async () => {
    const output = [
      "11-27 10:00:01.000  1234  1250 E AndroidRuntime: FATAL EXCEPTION: main",
      "11-27 10:00:01.001  1234  1250 E AndroidRuntime: Process: com.example.App, PID: 1234",
      "11-27 10:00:01.002  1234  1250 E AndroidRuntime: java.lang.RuntimeException: boom",
      "11-27 10:00:01.003  1234  1250 E AndroidRuntime: \tat com.example.App.main(App.kt:10)",
    ].join("\n")
    const { calls, run } = fakeRunner(["", output])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    const report = await tools.crashReport("emulator-5554", {
      bundleID: "com.example.App",
    })
    expect(report).toContain("Process: com.example.App [1234]")
    expect(report).toContain("java.lang.RuntimeException: boom")
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "pidof",
      "com.example.App",
    ])
    expect(calls[1]).not.toContain("--pid")
  })
})

describe("AndroidTools.logs", () => {
  it("resolves the app pid and filters logcat", async () => {
    const output = [
      "11-27 10:00:00.100  1234  1250 I MyApp: hello",
      "11-27 10:00:01.100  1234  1250 E MyApp: failed",
      "11-27 10:00:02.100  9999  9999 I Other: unrelated",
    ].join("\n")
    const { calls, run } = fakeRunner(["1234\n", output])
    const tools = new AndroidTools({
      adb: "adb",
      emulator: "emulator",
      avdmanager: "avdmanager",
      sdkmanager: "sdkmanager",
      run,
    })
    const result = await tools.logs("emulator-5554", {
      bundleID: "com.example.App",
      tail: 10,
      level: "info",
      filter: "myapp",
    })
    expect(calls[0]).toEqual([
      "-s",
      "emulator-5554",
      "shell",
      "pidof",
      "com.example.App",
    ])
    expect(calls[1]).toContain("--pid")
    expect(result.pid).toBe(1234)
    expect(result.text).toContain("hello")
    expect(result.text).toContain("failed")
    expect(result.text).not.toContain("unrelated")
  })
})
