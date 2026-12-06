import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { delimiter, join } from "node:path"
import {
  parseWmDensity,
  parseWmSize,
} from "./discovery"
import { parseAndroidRotation, type AndroidRotation } from "./rotation"
import {
  filterAndroidLogs,
  findAndroidCrash,
  formatAndroidLogs,
  parseAndroidLogs,
  type AndroidLogEntry,
  type AndroidLogFilter,
} from "./logs"
import type {
  AndroidAvd,
  AndroidAvdCreateOptions,
  AndroidDeviceProfile,
  AndroidDisplay,
  AndroidRunning,
  AndroidToolsStatus,
} from "./types"

export type CommandResult = {
  code: number
  stdout: string
  stderr: string
}

export type CommandRunner = (
  command: string,
  args: string[],
  options?: { timeoutMs?: number; signal?: AbortSignal },
) => Promise<CommandResult>

export type AndroidToolsOptions = {
  adb?: string
  emulator?: string
  avdmanager?: string
  sdkmanager?: string
  sdkRoot?: string
  home?: string
  run?: CommandRunner
  exists?: (path: string) => boolean
  env?: NodeJS.ProcessEnv
}

export function parseAvdList(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function parseAdbDevices(output: string): AndroidRunning[] {
  const devices: AndroidRunning[] = []
  for (const line of output.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 2) continue
    if (!parts[0].startsWith("emulator-")) continue
    devices.push({ serial: parts[0], state: parts[1] })
  }
  return devices
}

export function parseInstalledSystemImages(output: string): string[] {
  const images = new Set<string>()
  for (const line of output.split(/\r?\n/)) {
    const token = line.trim().split(/\s+/)[0]
    if (!token) continue
    if (token.startsWith("system-images;")) images.add(token)
    else if (token.startsWith("system-images/")) {
      images.add(token.replaceAll("/", ";"))
    }
  }
  return [...images]
}

export function parseDeviceProfiles(output: string): AndroidDeviceProfile[] {
  const profiles: AndroidDeviceProfile[] = []
  let current: { id?: string; name?: string } = {}
  const finish = () => {
    if (current.id && current.name) {
      profiles.push({ id: current.id, name: current.name })
    }
    current = {}
  }
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    const id = /^id:\s*(?:\d+\s+or\s+)?"([^"]+)"/.exec(trimmed)?.[1]
    if (id) {
      finish()
      current.id = id
      continue
    }
    const name = /^Name:\s*(.+)$/.exec(trimmed)?.[1]
    if (name) current.name = name.trim()
  }
  finish()
  return profiles
}

export function parseAvdRuntime(config: string): string | undefined {
  const match =
    /(?:target|image\.sysdir\.1)\s*=\s*[^=\n]*?android-(\d+)/i.exec(config)
  return match ? `API ${match[1]}` : undefined
}

export function avdRenameArgs(name: string, newName: string): string[] {
  return ["move", "avd", "-n", name, "-r", newName]
}

export function avdWipeArgs(
  name: string,
  gpu = "swiftshader_indirect",
): string[] {
  return [
    "-avd",
    name,
    "-wipe-data",
    "-no-window",
    "-no-audio",
    "-no-boot-anim",
    "-no-snapshot",
    "-no-snapshot-save",
    "-gpu",
    gpu,
    "-quit-after-boot",
    "120",
  ]
}

export function resolveSdkRoot(input: {
  env?: NodeJS.ProcessEnv
  home?: string
  exists?: (path: string) => boolean
} = {}): string | undefined {
  const env = input.env ?? process.env
  const home = input.home ?? homedir()
  const exists = input.exists ?? existsSync
  const candidates = [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    join(home, "Library", "Android", "sdk"),
  ]
  return candidates.find((candidate) => !!candidate && exists(candidate))
}

export function resolveSdkTool(input: {
  name: "avdmanager" | "sdkmanager"
  env?: NodeJS.ProcessEnv
  home?: string
  exists?: (path: string) => boolean
}): string | undefined {
  const env = input.env ?? process.env
  const home = input.home ?? homedir()
  const exists = input.exists ?? existsSync
  const roots = [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    join(home, "Library", "Android", "sdk"),
  ]
  const versions = [
    "latest",
    "23.0.0",
    "20.0",
    "19.0",
    "18.0",
    "17.0",
    "16.0",
    "15.0",
    "14.0",
    "13.0",
    "12.0",
    "11.0",
    "10.0",
    "9.0",
    "8.0",
    "7.0",
    "6.0",
    "5.0",
    "4.0",
    "3.0",
  ]
  for (const root of roots) {
    if (!root) continue
    for (const version of versions) {
      const candidate = join(root, "cmdline-tools", version, "bin", input.name)
      if (exists(candidate)) return candidate
    }
    const legacy = join(root, "tools", "bin", input.name)
    if (exists(legacy)) return legacy
  }
  for (const directory of (env.PATH ?? "").split(delimiter)) {
    if (!directory) continue
    const candidate = join(directory, input.name)
    if (exists(candidate)) return candidate
  }
  return undefined
}

export function resolveSdkBinary(input: {
  name: "adb" | "emulator"
  env?: NodeJS.ProcessEnv
  home?: string
  exists?: (path: string) => boolean
}): string | undefined {
  const env = input.env ?? process.env
  const home = input.home ?? homedir()
  const exists = input.exists ?? existsSync
  const roots = [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    join(home, "Library", "Android", "sdk"),
  ]
  for (const root of roots) {
    if (!root) continue
    const candidate =
      input.name === "adb"
        ? join(root, "platform-tools", "adb")
        : join(root, "emulator", "emulator")
    if (exists(candidate)) return candidate
  }
  for (const directory of (env.PATH ?? "").split(delimiter)) {
    if (!directory) continue
    const candidate = join(directory, input.name)
    if (exists(candidate)) return candidate
  }
  return undefined
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

export const runCommand: CommandRunner = async (command, args, options = {}) => {
  try {
    const result = await new Promise<{ stdout: string; stderr: string }>(
      (resolve, reject) => {
        execFile(
          command,
          args,
          {
            timeout: options.timeoutMs ?? 15_000,
            signal: options.signal,
            maxBuffer: 4 * 1024 * 1024,
          },
          (error, stdout, stderr) => {
            if (error) {
              reject(
                Object.assign(error, {
                  stdout: String(stdout ?? ""),
                  stderr: String(stderr ?? ""),
                }),
              )
              return
            }
            resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? "") })
          },
        )
      },
    )
    return { code: 0, ...result }
  } catch (error) {
    const cause = error as {
      code?: number | string
      stdout?: string
      stderr?: string
      message?: string
    }
    return {
      code: typeof cause.code === "number" ? cause.code : 1,
      stdout: cause.stdout ?? "",
      stderr: cause.stderr ?? cause.message ?? "Command failed.",
    }
  }
}

export class AndroidTools {
  readonly adbPath: string
  readonly emulatorPath: string
  readonly avdmanagerPath: string
  readonly sdkmanagerPath: string
  private readonly home: string
  private readonly sdkRoot?: string
  private readonly run: CommandRunner

  constructor(options: AndroidToolsOptions = {}) {
    this.adbPath = options.adb ?? "adb"
    this.emulatorPath = options.emulator ?? "emulator"
    this.avdmanagerPath = options.avdmanager ?? "avdmanager"
    this.sdkmanagerPath = options.sdkmanager ?? "sdkmanager"
    this.sdkRoot = options.sdkRoot
    this.home = options.home ?? homedir()
    this.run = options.run ?? runCommand
  }

  static async create(options: AndroidToolsOptions = {}): Promise<AndroidTools> {
    const env = options.env ?? process.env
    const adb = options.adb ?? resolveSdkBinary({
      name: "adb",
      env,
      home: options.home,
      exists: options.exists,
    })
    const emulator = options.emulator ?? resolveSdkBinary({
      name: "emulator",
      env,
      home: options.home,
      exists: options.exists,
    })
    const avdmanager = options.avdmanager ?? resolveSdkTool({
      name: "avdmanager",
      env,
      home: options.home,
      exists: options.exists,
    })
    const sdkmanager = options.sdkmanager ?? resolveSdkTool({
      name: "sdkmanager",
      env,
      home: options.home,
      exists: options.exists,
    })
    return new AndroidTools({
      ...options,
      adb: adb ?? "adb",
      emulator: emulator ?? "emulator",
      avdmanager: avdmanager ?? "avdmanager",
      sdkmanager: sdkmanager ?? "sdkmanager",
      sdkRoot:
        options.sdkRoot ??
        resolveSdkRoot({ env, home: options.home, exists: options.exists }),
    })
  }

  runAdb(
    args: string[],
    options: { timeoutMs?: number } = {},
  ): Promise<CommandResult> {
    return this.run(this.adbPath, args, options)
  }

  async status(): Promise<AndroidToolsStatus> {
    const [adb, emulator] = await Promise.all([
      this.run(this.adbPath, ["version"]),
      this.run(this.emulatorPath, ["-version"]),
    ])
    const error = [adb, emulator]
      .filter((result) => result.code !== 0)
      .map((result) => result.stderr.trim())
      .filter(Boolean)
      .join("\n")
    return {
      adb: adb.code === 0,
      emulator: emulator.code === 0,
      ...(error ? { error } : {}),
    }
  }

  async listAvds(): Promise<AndroidAvd[]> {
    const result = await this.run(this.emulatorPath, ["-list-avds"])
    if (result.code !== 0) return []
    return Promise.all(
      parseAvdList(result.stdout).map(async (name) => {
        const runtime = await this.avdRuntime(name)
        return {
          name,
          ...(runtime ? { runtime } : {}),
          state: "Stopped",
          booted: false,
        }
      }),
    )
  }

  async listSystemImages(): Promise<string[]> {
    const installed = await this.installedSystemImages()
    if (installed) return installed
    const result = await this.run(this.sdkmanagerPath, ["--list_installed"], {
      timeoutMs: 60_000,
    })
    if (result.code !== 0) {
      throw new Error(
        "Couldn't list Android system images. Install the Android SDK command-line tools, then run: sdkmanager --list_installed",
      )
    }
    return parseInstalledSystemImages(result.stdout)
  }

  private async installedSystemImages(): Promise<string[] | undefined> {
    if (!this.sdkRoot) return undefined
    const base = join(this.sdkRoot, "system-images")
    if (!existsSync(base)) return []
    let apis: string[]
    try {
      apis = await readdir(base)
    } catch {
      return undefined
    }
    const images: string[] = []
    for (const api of apis) {
      if (!api.startsWith("android-")) continue
      const apiDir = join(base, api)
      let tags: string[]
      try {
        tags = await readdir(apiDir)
      } catch {
        continue
      }
      for (const tag of tags) {
        const tagDir = join(apiDir, tag)
        let abis: string[]
        try {
          abis = await readdir(tagDir)
        } catch {
          continue
        }
        for (const abi of abis) {
          const directory = join(tagDir, abi)
          if (
            !existsSync(join(directory, "package.xml")) &&
            !existsSync(join(directory, "source.properties"))
          ) {
            continue
          }
          images.push(`system-images;${api};${tag};${abi}`)
        }
      }
    }
    return images.sort()
  }

  async listDeviceProfiles(): Promise<AndroidDeviceProfile[]> {
    const result = await this.run(this.avdmanagerPath, ["list", "device"], {
      timeoutMs: 60_000,
    })
    if (result.code !== 0) {
      throw new Error(
        "Couldn't list Android device profiles. Install the Android SDK command-line tools, then run: avdmanager list device",
      )
    }
    return parseDeviceProfiles(result.stdout)
  }

  async createAvd(options: AndroidAvdCreateOptions): Promise<void> {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(options.name)) {
      throw new Error(
        "AVD names may use letters, numbers, dots, underscores and hyphens (1-64 characters).",
      )
    }
    if (!/^system-images;[A-Za-z0-9._-]+;[A-Za-z0-9._-]+;[A-Za-z0-9._-]+$/.test(options.image)) {
      throw new Error(
        "image must be an installed system image id such as system-images;android-37.0;google_apis_playstore;arm64-v8a.",
      )
    }
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(options.device)) {
      throw new Error("device must be a device profile id from avdmanager list device.")
    }
    if (options.sdcard && !/^\d+[KMG]$/.test(options.sdcard)) {
      throw new Error("sdcard must be a size such as 512M.")
    }
    const existing = await this.listAvds()
    if (existing.some((avd) => avd.name === options.name)) {
      throw new Error(`An AVD named "${options.name}" already exists.`)
    }
    const images = await this.listSystemImages()
    if (!images.includes(options.image)) {
      throw new Error(
        `System image "${options.image}" is not installed. Run: sdkmanager "${options.image}"`,
      )
    }
    const args = [
      "create",
      "avd",
      "-n",
      options.name,
      "-k",
      options.image,
      "-d",
      options.device,
    ]
    if (options.sdcard) args.push("-c", options.sdcard)
    const result = await this.run(this.avdmanagerPath, args, {
      timeoutMs: 120_000,
    })
    if (result.code !== 0) {
      throw new Error(
        result.stderr.trim() ||
          `avdmanager create avd failed with exit ${result.code}.`,
      )
    }
  }

  async deleteAvd(name: string): Promise<void> {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) {
      throw new Error(
        "AVD names may use letters, numbers, dots, underscores and hyphens (1-64 characters).",
      )
    }
    const existing = await this.listAvds()
    if (!existing.some((avd) => avd.name === name)) {
      throw new Error(`No Android AVD named "${name}".`)
    }
    const result = await this.run(
      this.avdmanagerPath,
      ["delete", "avd", "-n", name],
      { timeoutMs: 60_000 },
    )
    if (result.code !== 0) {
      throw new Error(
        result.stderr.trim() ||
          `avdmanager delete avd failed with exit ${result.code}.`,
      )
    }
  }

  async renameAvd(name: string, newName: string): Promise<void> {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) {
      throw new Error(
        "AVD names may use letters, numbers, dots, underscores and hyphens (1-64 characters).",
      )
    }
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(newName)) {
      throw new Error(
        "The new AVD name may use letters, numbers, dots, underscores and hyphens (1-64 characters).",
      )
    }
    if (name === newName) return
    const existing = await this.listAvds()
    if (!existing.some((avd) => avd.name === name)) {
      throw new Error(`No Android AVD named "${name}".`)
    }
    if (existing.some((avd) => avd.name === newName)) {
      throw new Error(`An AVD named "${newName}" already exists.`)
    }
    const result = await this.run(
      this.avdmanagerPath,
      avdRenameArgs(name, newName),
      { timeoutMs: 60_000 },
    )
    if (result.code !== 0) {
      throw new Error(
        result.stderr.trim() ||
          `avdmanager move avd failed with exit ${result.code}.`,
      )
    }
  }

  async wipeAvd(name: string): Promise<void> {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) {
      throw new Error(
        "AVD names may use letters, numbers, dots, underscores and hyphens (1-64 characters).",
      )
    }
    const existing = await this.listAvds()
    if (!existing.some((avd) => avd.name === name)) {
      throw new Error(`No Android AVD named "${name}".`)
    }
    const running = await this.listRunning()
    if (
      running.some(
        (candidate) =>
          (candidate.avd === name || candidate.serial === name) &&
          candidate.state === "device",
      )
    ) {
      throw new Error(`Shut down "${name}" before wiping its data.`)
    }
    let last: { code: number; stderr: string } | undefined
    for (const gpu of ["swiftshader_indirect", "auto"] as const) {
      const result = await this.run(
        this.emulatorPath,
        avdWipeArgs(name, gpu),
        { timeoutMs: 180_000 },
      )
      if (result.code === 0) return
      last = result
    }
    throw new Error(
      last?.stderr.trim() ||
        `emulator -wipe-data failed with exit ${last?.code ?? -1}.`,
    )
  }

  async listRunning(): Promise<AndroidRunning[]> {
    const result = await this.run(this.adbPath, ["devices", "-l"])
    if (result.code !== 0) return []
    const running = parseAdbDevices(result.stdout)
    for (const device of running) {
      if (device.state !== "device") continue
      const avd = await this.runningAvd(device.serial)
      if (avd) device.avd = avd
    }
    return running
  }

  async runningAvd(serial: string): Promise<string | undefined> {
    const result = await this.run(this.adbPath, [
      "-s",
      serial,
      "emu",
      "avd",
      "name",
    ])
    if (result.code !== 0) return undefined
    return result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && line !== "OK")
  }

  async display(serial: string, signal?: AbortSignal): Promise<AndroidDisplay> {
    const [size, density] = await Promise.all([
      this.run(this.adbPath, ["-s", serial, "shell", "wm", "size"], { signal }),
      this.run(this.adbPath, ["-s", serial, "shell", "wm", "density"], { signal }),
    ])
    const parsedSize = parseWmSize(size.stdout)
    const parsedDensity = parseWmDensity(density.stdout)
    if (!parsedSize || !parsedDensity) {
      throw new Error("Couldn't read the Android emulator display.")
    }
    return { ...parsedSize, density: parsedDensity }
  }

  async bootCompleted(serial: string, signal?: AbortSignal): Promise<boolean> {
    const result = await this.run(
      this.adbPath,
      ["-s", serial, "shell", "getprop", "sys.boot_completed"],
      { signal },
    )
    return result.code === 0 && result.stdout.trim() === "1"
  }

  async shutdown(serial: string): Promise<void> {
    await this.require(this.adbPath, ["-s", serial, "emu", "kill"])
  }

  async install(serial: string, path: string): Promise<void> {
    const result = await this.run(
      this.adbPath,
      ["-s", serial, "install", "-r", path],
      { timeoutMs: 120_000 },
    )
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || `Command failed with exit ${result.code}.`)
    }
  }

  async launch(serial: string, packageName: string): Promise<void> {
    const resolved = await this.run(this.adbPath, [
      "-s",
      serial,
      "shell",
      "cmd",
      "package",
      "resolve-activity",
      "--brief",
      "-c",
      "android.intent.category.LAUNCHER",
      packageName,
    ])
    const component = resolved.stdout
      .toString()
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .at(-1)
    if (
      resolved.code === 0 &&
      component &&
      component.includes("/") &&
      !component.includes(" ")
    ) {
      await this.require(this.adbPath, [
        "-s",
        serial,
        "shell",
        "am",
        "start",
        "-W",
        "-n",
        component,
      ])
      return
    }
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      `monkey -p ${shellQuote(packageName)} -c android.intent.category.LAUNCHER 1`,
    ])
  }

  async openUrl(serial: string, url: string): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      `am start -a android.intent.action.VIEW -d ${shellQuote(url)}`,
    ])
  }

  async typeText(serial: string, text: string): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      `input text ${shellQuote(text.replace(/ /g, "%s"))}`,
    ])
  }

  async button(
    serial: string,
    button: "home" | "back" | "recents",
  ): Promise<void> {
    const keycode = button === "home" ? 3 : button === "back" ? 4 : 187
    await this.key(serial, keycode)
  }

  async key(serial: string, keycode: number): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "input",
      "keyevent",
      String(keycode),
    ])
  }

  async keyCombo(
    serial: string,
    modifiers: number[],
    keycode: number,
  ): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "input",
      "keycombination",
      ...modifiers.map(String),
      String(keycode),
    ])
  }

  async appearance(serial: string): Promise<"light" | "dark" | "unknown"> {
    const result = await this.run(this.adbPath, [
      "-s",
      serial,
      "shell",
      "cmd",
      "uimode",
      "night",
    ])
    if (result.code !== 0) return "unknown"
    const output = result.stdout.toLowerCase()
    if (/night mode: yes|enabled/.test(output)) return "dark"
    if (/night mode: no|disabled/.test(output)) return "light"
    return "unknown"
  }

  async setAppearance(serial: string, mode: "light" | "dark"): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "cmd",
      "uimode",
      "night",
      mode === "dark" ? "yes" : "no",
    ])
  }

  async setSoftwareKeyboard(serial: string, visible: boolean): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "settings",
      "put",
      "secure",
      "show_ime_with_hard_keyboard",
      visible ? "1" : "0",
    ])
  }

  async airplaneMode(serial: string, enabled: boolean): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "cmd",
      "connectivity",
      "airplane-mode",
      enabled ? "enable" : "disable",
    ])
  }

  async touchPath(
    serial: string,
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void> {
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index]!
      const delay = Math.min(Math.max(point.dtMs ?? 0, 0), 1000)
      if (index > 0 && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
      const phase =
        index === 0 ? "DOWN" : index === points.length - 1 ? "UP" : "MOVE"
      await this.require(this.adbPath, [
        "-s",
        serial,
        "shell",
        "input",
        "motionevent",
        phase,
        String(Math.round(point.x)),
        String(Math.round(point.y)),
      ])
    }
  }

  async pidOf(serial: string, packageName: string): Promise<number | undefined> {
    const result = await this.run(this.adbPath, [
      "-s",
      serial,
      "shell",
      "pidof",
      packageName,
    ])
    if (result.code !== 0) return undefined
    const pid = Number(result.stdout.trim().split(/\s+/)[0])
    return Number.isInteger(pid) && pid > 0 ? pid : undefined
  }

  async logs(
    serial: string,
    options: AndroidLogFilter & { bundleID?: string } = {},
  ): Promise<{
    entries: AndroidLogEntry[]
    text: string
    pid?: number
  }> {
    let pid = options.pid
    if (pid === undefined && options.bundleID) {
      pid = await this.pidOf(serial, options.bundleID)
      if (pid === undefined) {
        throw new Error(
          `No running process for ${options.bundleID}. Launch the app first, or omit bundle_id to read all logcat output.`,
        )
      }
    }
    const tail = Math.min(1000, Math.max(1, Math.trunc(options.tail ?? 100)))
    const result = await this.run(
      this.adbPath,
      [
        "-s",
        serial,
        "shell",
        "logcat",
        "-d",
        "-v",
        "threadtime",
        "-t",
        String(Math.min(4000, Math.max(200, tail * 8))),
        ...(pid === undefined ? [] : ["--pid", String(pid)]),
      ],
      { timeoutMs: 30_000 },
    )
    if (result.code !== 0) {
      throw new Error(
        result.stderr.trim() || `logcat failed with exit ${result.code}.`,
      )
    }
    const parsed = parseAndroidLogs(result.stdout)
    const entries = filterAndroidLogs(parsed, options)
    return {
      entries,
      text: formatAndroidLogs(entries),
      ...(pid === undefined ? {} : { pid }),
    }
  }

  async crashReport(
    serial: string,
    options: { bundleID?: string } = {},
  ): Promise<string | undefined> {
    // A crashed app has no pid, so resolve it only as a filter when it is
    // still alive; otherwise match the fatal block by its Process line.
    const pid = options.bundleID
      ? await this.pidOf(serial, options.bundleID)
      : undefined
    const all = await this.logs(serial, {
      ...(pid === undefined ? {} : { pid }),
      tail: 1000,
      level: "debug",
    })
    return findAndroidCrash(all.entries, {
      ...(options.bundleID ? { bundleID: options.bundleID } : {}),
      ...(pid === undefined ? {} : { pid }),
    })?.text
  }

  async dumpUi(serial: string): Promise<string> {
    const dump = () =>
      this.run(this.adbPath, [
        "-s",
        serial,
        "shell",
        "uiautomator",
        "dump",
        "/sdcard/window_dump.xml",
      ])
    let result = await dump()
    if (
      result.code !== 0 ||
      /ERROR|Exception/i.test(result.stdout + result.stderr)
    ) {
      result = await dump()
    }
    const cat = await this.run(this.adbPath, [
      "-s",
      serial,
      "exec-out",
      "cat",
      "/sdcard/window_dump.xml",
    ])
    await this.run(this.adbPath, [
      "-s",
      serial,
      "shell",
      "rm",
      "-f",
      "/sdcard/window_dump.xml",
    ]).catch(() => undefined)
    if (cat.code !== 0 || !cat.stdout.includes("<hierarchy")) {
      throw new Error(
        cat.stderr.trim() || "Couldn't read the Android UI hierarchy.",
      )
    }
    return cat.stdout
  }

  async rotation(
    serial: string,
    signal?: AbortSignal,
  ): Promise<AndroidRotation> {
    const result = await this.run(
      this.adbPath,
      ["-s", serial, "shell", "wm", "user-rotation"],
      { signal },
    )
    return parseAndroidRotation(result.stdout)
  }

  async setRotation(serial: string, rotation: AndroidRotation): Promise<void> {
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "wm",
      "fixed-to-user-rotation",
      "enabled",
    ])
    await this.require(this.adbPath, [
      "-s",
      serial,
      "shell",
      "wm",
      "user-rotation",
      "lock",
      String(rotation),
    ])
  }

  private async require(command: string, args: string[]): Promise<void> {
    const result = await this.run(command, args)
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || `Command failed with exit ${result.code}.`)
    }
  }

  private async avdRuntime(name: string): Promise<string | undefined> {
    try {
      const config = await readFile(
        join(this.home, ".android", "avd", `${name}.avd`, "config.ini"),
        "utf8",
      )
      return parseAvdRuntime(config)
    } catch {
      return undefined
    }
  }
}
