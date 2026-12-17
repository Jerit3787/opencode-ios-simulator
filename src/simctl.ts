import { spawn } from "node:child_process"
import { readdir, stat } from "node:fs/promises"
import { isAbsolute, join, resolve } from "node:path"
import type { IosRuntimeOption } from "./creation"

export type SimctlDevice = {
  udid: string
  name: string
  runtime: string
  state: string
  booted: boolean
  deviceTypeIdentifier?: string
}

type CommandResult = {
  stdout: Buffer
  stderr: string
  code: number
}

type CommandOptions = {
  input?: string
  timeoutMs?: number
}

export function runCommand(command: string, args: string[], options: CommandOptions = {}): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] })
    const stdout: Buffer[] = []
    let stderr = ""
    let settled = false
    let timer: NodeJS.Timeout | undefined

    const finish = (result: CommandResult) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(result)
    }

    const fail = (error: Error) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      reject(error)
    }

    if (options.timeoutMs) {
      timer = setTimeout(() => {
        child.kill("SIGKILL")
        fail(new Error(`${command} timed out after ${Math.round(options.timeoutMs! / 1000)}s`))
      }, options.timeoutMs)
    }

    child.on("error", fail)
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on("close", (code) => {
      finish({ stdout: Buffer.concat(stdout), stderr, code: code ?? -1 })
    })

    if (options.input !== undefined) child.stdin.end(options.input)
    else child.stdin.end()
  })
}

async function simctl(args: string[], options: CommandOptions = {}): Promise<CommandResult> {
  const result = await runCommand("xcrun", ["simctl", ...args], options)
  if (result.code !== 0) {
    const detail = result.stderr.trim() || result.stdout.toString().trim() || `exit ${result.code}`
    throw new Error(`simctl ${args[0]} failed: ${detail}`)
  }
  return result
}

export function runtimeLabel(identifier: string): string {
  const match = identifier.match(/SimRuntime\.(.+)$/)
  if (!match) return identifier.replace(/^com\.apple\.CoreSimulator\./, "")
  const raw = match[1]
  // Runtime identifiers may carry a device-variant suffix such as
  // "iOS-27-2-iPhone19-4"; only the numeric version belongs in the label.
  const parsed = raw.match(/^([A-Za-z]+)((?:-\d+)+)/)
  return parsed
    ? `${parsed[1]} ${parsed[2].slice(1).replace(/-/g, ".")}`
    : raw.replace(/-/g, ".")
}

type SimctlDeviceJson = {
  udid: string
  name: string
  state: string
  isAvailable?: boolean
  deviceTypeIdentifier?: string
}

type SimctlRuntimeJson = {
  identifier?: unknown
  name?: unknown
  version?: unknown
  buildversion?: unknown
  isAvailable?: unknown
  platform?: unknown
  supportedDeviceTypes?: unknown
}

function validDeviceType(value: unknown): value is { identifier: string; name: string } {
  if (!value || typeof value !== "object") return false
  const entry = value as { identifier?: unknown; name?: unknown }
  return (
    typeof entry.identifier === "string" &&
    entry.identifier.length > 0 &&
    typeof entry.name === "string" &&
    entry.name.length > 0
  )
}

export function parseIosRuntimes(stdout: string): IosRuntimeOption[] {
  const parsed = JSON.parse(stdout) as { runtimes?: unknown }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.runtimes)) {
    throw new Error("simctl's runtime list has an unexpected shape")
  }

  const runtimes: IosRuntimeOption[] = []
  for (const raw of parsed.runtimes as SimctlRuntimeJson[]) {
    if (!raw || typeof raw !== "object") continue
    if (raw.isAvailable === false) continue
    if (raw.platform !== undefined && raw.platform !== "iOS") continue
    if (
      typeof raw.identifier !== "string" ||
      !raw.identifier.startsWith("com.apple.CoreSimulator.SimRuntime.iOS")
    ) {
      continue
    }
    if (
      typeof raw.version !== "string" ||
      !/^\d{1,4}(?:\.\d{1,4}){0,3}$/.test(raw.version)
    ) {
      continue
    }
    const deviceTypes = Array.isArray(raw.supportedDeviceTypes)
      ? raw.supportedDeviceTypes.flatMap((value) =>
          validDeviceType(value)
            ? [{ id: value.identifier, name: value.name }]
            : [],
        )
      : []
    if (deviceTypes.length === 0) continue
    runtimes.push({
      id: raw.identifier,
      name:
        typeof raw.name === "string" && raw.name.trim() !== ""
          ? raw.name.trim()
          : `iOS ${raw.version}`,
      version: raw.version,
      build: typeof raw.buildversion === "string" ? raw.buildversion : "",
      deviceTypes,
    })
  }

  return runtimes.sort((left, right) => {
    const version = right.version.localeCompare(left.version, "en", {
      numeric: true,
    })
    if (version !== 0) return version
    return left.name.localeCompare(right.name)
  })
}

export async function listIosRuntimes(): Promise<IosRuntimeOption[]> {
  const result = await simctl(["list", "runtimes", "-j"])
  return parseIosRuntimes(result.stdout.toString())
}

export function simctlCreateArgs(
  name: string,
  deviceTypeId: string,
  runtimeId: string,
): string[] {
  return ["create", name, deviceTypeId, runtimeId]
}

export function simctlRenameArgs(udid: string, name: string): string[] {
  return ["rename", udid, name]
}

export function simctlEraseArgs(udid: string): string[] {
  return ["erase", udid]
}

export function simctlDeleteArgs(udid: string): string[] {
  return ["delete", udid]
}

export async function createSimctlDevice(
  name: string,
  deviceTypeId: string,
  runtimeId: string,
): Promise<string> {
  const result = await simctl(simctlCreateArgs(name, deviceTypeId, runtimeId), {
    timeoutMs: 60_000,
  })
  const udid = result.stdout.toString().trim()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(udid)) {
    throw new Error(`simctl create returned an unexpected device id: ${udid}`)
  }
  return udid
}

export async function listDevices(): Promise<SimctlDevice[]> {
  const result = await simctl(["list", "devices", "available", "--json"])
  const parsed = JSON.parse(result.stdout.toString()) as {
    devices?: Record<string, SimctlDeviceJson[]>
  }

  const devices: SimctlDevice[] = []
  for (const [runtime, entries] of Object.entries(parsed.devices ?? {})) {
    for (const entry of entries) {
      if (entry.isAvailable === false) continue
      devices.push({
        udid: entry.udid,
        name: entry.name,
        runtime: runtimeLabel(runtime),
        state: entry.state,
        booted: entry.state === "Booted",
        ...(entry.deviceTypeIdentifier
          ? { deviceTypeIdentifier: entry.deviceTypeIdentifier }
          : {}),
      })
    }
  }

  return devices.sort((left, right) => {
    if (left.booted !== right.booted) return left.booted ? -1 : 1
    return left.name.localeCompare(right.name)
  })
}

export async function getDevice(udid: string): Promise<SimctlDevice | undefined> {
  const devices = await listDevices()
  return devices.find((device) => device.udid === udid)
}

export function pickDefaultDevice(devices: SimctlDevice[]): SimctlDevice | undefined {
  return (
    devices.find((device) => device.booted) ??
    devices.find((device) => /^iPhone 17$/i.test(device.name)) ??
    devices.find((device) => /iPhone/i.test(device.name)) ??
    devices[0]
  )
}

/** Polls until simctl reports the device as Booted, then returns that row. */
export async function waitForDeviceBoot(
  udid: string,
  timeoutMs = 180_000,
): Promise<SimctlDevice> {
  const deadline = Date.now() + timeoutMs
  let last: SimctlDevice | undefined
  while (Date.now() < deadline) {
    last = await getDevice(udid)
    if (last?.booted) return last
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  const name = last?.name ?? udid
  throw new Error(
    `${name} did not finish booting within ${Math.round(timeoutMs / 1000)}s.`,
  )
}

export async function bootDevice(udid: string): Promise<SimctlDevice> {
  const before = await getDevice(udid)
  if (!before) throw new Error(`No simulator with UDID ${udid}`)
  if (before.booted) return before

  const boot = await runCommand("xcrun", ["simctl", "boot", udid])
  if (boot.code !== 0 && !/already booted|current state: booted/i.test(boot.stderr)) {
    throw new Error(`Couldn't boot ${before.name}: ${boot.stderr.trim() || `exit ${boot.code}`}`)
  }

  try {
    await simctl(["bootstatus", udid, "-b"], { timeoutMs: 180_000 })
  } catch {
    // A timed-out bootstatus can still be followed by a device that is booting;
    // the poll below is the source of truth, not bootstatus's exit code.
  }

  return waitForDeviceBoot(udid)
}

export async function shutdownDevice(udid: string): Promise<void> {
  const result = await runCommand("xcrun", ["simctl", "shutdown", udid])
  if (result.code !== 0 && !/already shut down|current state: shutdown/i.test(result.stderr)) {
    throw new Error(`Couldn't shut down ${udid}: ${result.stderr.trim() || `exit ${result.code}`}`)
  }
}

export async function renameSimctlDevice(
  udid: string,
  name: string,
): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("A simulator name is required.")
  await simctl(simctlRenameArgs(udid, trimmed), { timeoutMs: 30_000 })
}

export async function eraseSimctlDevice(udid: string): Promise<void> {
  await simctl(simctlEraseArgs(udid), { timeoutMs: 120_000 })
}

export async function deleteSimctlDevice(udid: string): Promise<void> {
  await simctl(simctlDeleteArgs(udid), { timeoutMs: 60_000 })
}

export async function installApp(udid: string, path: string): Promise<string> {
  const result = await simctl(["install", udid, path], { timeoutMs: 180_000 })
  return result.stdout.toString().trim()
}

export function parseLaunchPid(output: string): number | undefined {
  const value = Number(/: (\d+)\s*$/.exec(output.trim())?.[1])
  return Number.isFinite(value) && value > 0 ? value : undefined
}

async function processRunning(udid: string, pid: number): Promise<boolean> {
  const result = await runCommand("xcrun", [
    "simctl",
    "spawn",
    udid,
    "/bin/kill",
    "-0",
    String(pid),
  ])
  if (result.code === 0) return true
  const detail = `${result.stdout}\n${result.stderr}`
  if (/no such process/i.test(detail)) return false
  // Some runtimes lack /bin/kill. Don't turn a launch that did start into a
  // failure just because the probe is unavailable.
  if (/no such file|not found|unable to spawn/i.test(detail)) return true
  return false
}

/** Waits until the launched PID is alive and stays alive through a short settle. */
export async function waitForAppProcess(
  udid: string,
  pid: number,
  timeoutMs = 5_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await processRunning(udid, pid)) {
      await new Promise((resolve) => setTimeout(resolve, 300))
      if (await processRunning(udid, pid)) return
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`The app launched but process ${pid} did not stay running.`)
}

export function launchArguments(
  udid: string,
  bundleID: string,
  options: { waitForDebugger?: boolean } = {},
): string[] {
  return [
    "launch",
    ...(options.waitForDebugger ? ["--wait-for-debugger"] : []),
    udid,
    bundleID,
  ]
}

export async function launchApp(
  udid: string,
  bundleID: string,
  options: boolean | { terminate?: boolean; waitForDebugger?: boolean } = {},
): Promise<string> {
  const terminate = typeof options === "boolean" ? options : options.terminate === true
  const waitForDebugger =
    typeof options === "object" && options.waitForDebugger === true
  if (terminate) {
    await runCommand("xcrun", ["simctl", "terminate", udid, bundleID]).catch(() => undefined)
  }
  const result = await simctl(
    launchArguments(udid, bundleID, { waitForDebugger }),
    { timeoutMs: 60_000 },
  )
  const output = result.stdout.toString().trim()
  const pid = parseLaunchPid(output)
  if (pid !== undefined) await waitForAppProcess(udid, pid)
  return output
}

/** Reads CFBundleIdentifier from a built .app, unless the caller supplied one. */
export async function appBundleID(appPath: string, explicit?: string): Promise<string> {
  if (explicit) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(explicit)) {
      throw new Error(`"${explicit}" is not a valid bundle identifier.`)
    }
    return explicit
  }
  const info = join(resolve(appPath), "Info.plist")
  const result = await runCommand("/usr/libexec/PlistBuddy", [
    "-c",
    "Print :CFBundleIdentifier",
    info,
  ])
  if (result.code !== 0) {
    throw new Error(
      `Couldn't read CFBundleIdentifier from ${info}: ${result.stderr.trim() || `exit ${result.code}`}`,
    )
  }
  const bundleID = result.stdout.toString().trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(bundleID)) {
    throw new Error(`The app's CFBundleIdentifier is invalid: ${bundleID}`)
  }
  return bundleID
}

/** Installs a built .app and launches it in one step. */
export async function installAndLaunch(
  udid: string,
  appPath: string,
  bundleID?: string,
  terminate = true,
  waitForDebugger = false,
): Promise<{ bundleID: string; output: string }> {
  if (!isAbsolute(appPath)) {
    throw new Error("launch needs an absolute path to a built .app bundle.")
  }
  const app = resolve(appPath)
  const info = await stat(join(app, "Info.plist")).catch(() => undefined)
  if (!info?.isFile()) {
    throw new Error(
      `No Info.plist at ${join(app, "Info.plist")}. Pass a built .app bundle, not a folder or an .ipa.`,
    )
  }
  const id = await appBundleID(app, bundleID)
  if (terminate) {
    await runCommand("xcrun", ["simctl", "terminate", udid, id]).catch(() => undefined)
  }
  await installApp(udid, app)
  const output = await launchApp(udid, id, { waitForDebugger })
  return { bundleID: id, output }
}

export type SimulatorBuildOptions = {
  projectPath?: string
  workspacePath?: string
  scheme: string
  configuration?: string
  udid?: string
  device?: string
  derivedDataPath: string
}

export function buildArguments(
  options: SimulatorBuildOptions,
  action: "build" | "showBuildSettings" = "build",
): string[] {
  const hasProject = options.projectPath !== undefined
  const hasWorkspace = options.workspacePath !== undefined
  if (hasProject === hasWorkspace) {
    throw new Error("build needs exactly one of projectPath or workspacePath.")
  }
  const container = options.projectPath ?? options.workspacePath!
  if (!isAbsolute(container)) {
    throw new Error("build paths must be absolute.")
  }
  if (!options.scheme.trim()) {
    throw new Error("build needs a scheme.")
  }
  const destination = options.udid
    ? `platform=iOS Simulator,id=${options.udid}`
    : options.device
      ? `platform=iOS Simulator,name=${options.device}`
      : "generic/platform=iOS Simulator"
  return [
    ...(hasProject ? ["-project", container] : ["-workspace", container]),
    "-scheme",
    options.scheme,
    "-configuration",
    options.configuration ?? "Debug",
    "-destination",
    destination,
    "-derivedDataPath",
    options.derivedDataPath,
    "-skipMacroValidation",
    ...(action === "build" ? ["build"] : ["-showBuildSettings", "-json"]),
  ]
}

function commandTail(value: string, lines = 80): string {
  const trimmed = value.trim()
  if (!trimmed) return ""
  const split = trimmed.split(/\r?\n/)
  return split.slice(-lines).join("\n").slice(-12_000)
}

type BuildSettingEntry = {
  target?: string
  buildSettings?: Record<string, string>
}

export function parseBuildSettings(output: string): BuildSettingEntry[] {
  const start = /\[\s*\{/.exec(output)?.index ?? output.indexOf("[")
  const end = output.lastIndexOf("]")
  if (start < 0 || end <= start) return []
  try {
    const parsed = JSON.parse(output.slice(start, end + 1)) as unknown
    return Array.isArray(parsed) ? (parsed as BuildSettingEntry[]) : []
  } catch {
    return []
  }
}

export async function findBuiltApp(
  options: SimulatorBuildOptions,
  settings: BuildSettingEntry[],
): Promise<{ appPath: string; bundleID?: string } | undefined> {
  const apps = settings.flatMap((entry) => {
    const values = entry.buildSettings ?? {}
    const directory = values.BUILT_PRODUCTS_DIR
    const name = values.FULL_PRODUCT_NAME
    if (!directory || !name || !name.endsWith(".app")) return []
    return [
      {
        appPath: join(directory, name),
        ...(values.PRODUCT_BUNDLE_IDENTIFIER
          ? { bundleID: values.PRODUCT_BUNDLE_IDENTIFIER }
          : {}),
      },
    ]
  })
  if (apps.length > 0) {
    return apps.find((app) => app.appPath.endsWith(`/${options.scheme}.app`)) ?? apps[0]
  }
  const configuration = options.configuration ?? "Debug"
  const products = join(
    options.derivedDataPath,
    "Build",
    "Products",
    `${configuration}-iphonesimulator`,
  )
  try {
    const entries = await readdir(products, { withFileTypes: true })
    const found = entries
      .filter((entry) => entry.isDirectory() && entry.name.endsWith(".app"))
      .map((entry) => join(products, entry.name))
    const preferred =
      found.find((path) => path.endsWith(`/${options.scheme}.app`)) ?? found[0]
    return preferred ? { appPath: preferred } : undefined
  } catch {
    return undefined
  }
}

/** Builds an Xcode project/workspace headlessly and returns the built simulator .app. */
export async function buildApp(options: SimulatorBuildOptions): Promise<{
  appPath: string
  bundleID?: string
  output: string
  durationMs: number
}> {
  const started = Date.now()
  const args = buildArguments(options, "build")
  const build = await runCommand("xcrun", ["xcodebuild", ...args], {
    timeoutMs: 900_000,
  })
  if (build.code !== 0) {
    throw new Error(
      `xcodebuild failed (exit ${build.code}):\n${commandTail(
        `${build.stdout.toString()}\n${build.stderr}`,
      )}`,
    )
  }
  const settings = await runCommand(
    "xcrun",
    ["xcodebuild", ...buildArguments(options, "showBuildSettings")],
    { timeoutMs: 120_000 },
  )
  const found = settings.code === 0
    ? await findBuiltApp(options, parseBuildSettings(settings.stdout.toString()))
    : undefined
  if (!found) {
    throw new Error(
      `xcodebuild finished but no .app was found.\n${commandTail(
        settings.stdout.toString(),
      )}`,
    )
  }
  return {
    ...found,
    output: commandTail(build.stdout.toString()),
    durationMs: Date.now() - started,
  }
}

export type SimulatorLogLevel = "debug" | "info" | "default" | "error" | "fault"

export type SimulatorLogOptions = {
  udid: string
  bundleID: string
  pid?: number
  tail?: number
  since?: string
  level?: SimulatorLogLevel
  filter?: string
}

type LogEntry = {
  timestamp?: string
  eventType?: string
  messageType?: string
  eventMessage?: string
  subsystem?: string
  category?: string
  processID?: number
}

export async function appExecutable(
  udid: string,
  bundleID: string,
): Promise<string | undefined> {
  const container = await runCommand("xcrun", [
    "simctl",
    "get_app_container",
    udid,
    bundleID,
    "app",
  ])
  if (container.code !== 0) return undefined
  const app = container.stdout.toString().trim()
  const executable = await runCommand("/usr/libexec/PlistBuddy", [
    "-c",
    "Print :CFBundleExecutable",
    join(app, "Info.plist"),
  ])
  if (executable.code !== 0) return undefined
  const name = executable.stdout.toString().trim()
  return name || undefined
}

export function logPredicate(name: string, pid?: number): string {
  const escaped = name.replaceAll("\\", "\\\\").replaceAll('"', '\\"')
  return pid !== undefined
    ? `processIdentifier == ${pid}`
    : `process == "${escaped}"`
}

function logLevelRank(level: string | undefined): number {
  switch (level) {
    case "debug": return 0
    case "info": return 1
    case "default": return 2
    case "error": return 3
    case "fault": return 4
    default: return 2
  }
}

function entryRank(level: string | undefined): number {
  switch (level) {
    case "Debug": return 0
    case "Info": return 1
    case "Default": return 2
    case "Error": return 3
    case "Fault": return 4
    default: return 2
  }
}

export function parseLogEntries(
  output: string,
  options: { tail?: number; level?: SimulatorLogLevel; filter?: string } = {},
): string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const minRank = logLevelRank(options.level)
  const needle = options.filter?.toLowerCase()
  const entries = (parsed as LogEntry[]).filter((entry) => {
    if (entry.eventType !== "logEvent" || !entry.eventMessage) return false
    if (entryRank(entry.messageType) < minRank) return false
    if (!needle) return true
    return [entry.eventMessage, entry.subsystem, entry.category]
      .some((value) => value?.toLowerCase().includes(needle))
  })
  const tail = Math.max(1, Math.min(options.tail ?? 100, 1000))
  return entries.slice(-tail).map((entry) => {
    const stamp = entry.timestamp?.replace(/\s+[+-]\d{4}$/, "") ?? ""
    const source = [entry.subsystem, entry.category].filter(Boolean).join("/")
    const message = entry.eventMessage!.replace(/\r?\n/g, "\\n")
    return [stamp, entry.messageType ?? "Default", source, message]
      .filter(Boolean)
      .join(" ")
  })
}

export async function readAppLogs(options: SimulatorLogOptions): Promise<string> {
  const executable = await appExecutable(options.udid, options.bundleID)
  if (!executable && options.pid === undefined) {
    throw new Error(
      `Couldn't find the executable for ${options.bundleID}. Is the app installed?`,
    )
  }
  const args = [
    "simctl",
    "spawn",
    options.udid,
    "log",
    "show",
    "--style",
    "json",
  ]
  if (options.level === "info" || options.level === "debug") args.push("--info")
  if (options.level === "debug") args.push("--debug")
  if (options.since) {
    const start = new Date(options.since)
    if (Number.isNaN(start.getTime())) {
      throw new Error(`"${options.since}" is not a valid log start time.`)
    }
    const pad = (value: number) => String(value).padStart(2, "0")
    args.push(
      "--start",
      `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())} ${pad(start.getHours())}:${pad(start.getMinutes())}:${pad(start.getSeconds())}`,
    )
  } else {
    args.push("--last", "5m")
  }
  args.push(
    "--predicate",
    logPredicate(executable ?? options.bundleID, options.pid),
  )
  const result = await runCommand("xcrun", args, { timeoutMs: 60_000 })
  if (result.code !== 0) {
    throw new Error(
      `Couldn't read logs for ${options.bundleID}: ${result.stderr.trim() || `exit ${result.code}`}`,
    )
  }
  const lines = parseLogEntries(result.stdout.toString(), {
    ...(options.tail === undefined ? {} : { tail: options.tail }),
    ...(options.level === undefined ? {} : { level: options.level }),
    ...(options.filter === undefined ? {} : { filter: options.filter }),
  })
  return lines.length > 0
    ? lines.join("\n")
    : `No matching log entries for ${options.bundleID}.`
}

export async function openUrl(udid: string, url: string): Promise<string> {
  const result = await simctl(["openurl", udid, url])
  return result.stdout.toString().trim()
}

export type ScreenshotDisplay = "primary" | "primary-1"

export function screenshotDisplayFor(
  state: "closed" | "open" | "half_open" | undefined,
): ScreenshotDisplay | undefined {
  if (!state) return undefined
  return state === "closed" ? "primary" : "primary-1"
}

export async function screenshotToFile(
  udid: string,
  path: string,
  display?: string,
): Promise<void> {
  await simctl(
    [
      "io",
      udid,
      "screenshot",
      ...(display ? [`--display=${display}`] : []),
      "--type=png",
      "--mask=black",
      path,
    ],
    { timeoutMs: 30_000 },
  )
}

/**
 * Fast JPEG capture for the screenshot-polled live pane. A full-resolution
 * PNG encode/decode takes seconds on busy simulator screens; JPEG keeps the
 * preview responsive without changing the PNG used by tools and the editor.
 */
export async function jpegScreenshotToFile(
  udid: string,
  path: string,
  display?: string,
): Promise<void> {
  await simctl(
    [
      "io",
      udid,
      "screenshot",
      ...(display ? [`--display=${display}`] : []),
      "--type=jpeg",
      "--mask=black",
      path,
    ],
    { timeoutMs: 5_000 },
  )
}

export type SimulatorAppearance = "light" | "dark" | "unknown"
export type StatusBarMode = "live" | "9:41" | "9:41-full" | "custom"

export function parseStatusBarMode(output: string): StatusBarMode {
  const time = /Time:\s*([^\n]+)/.exec(output)?.[1]?.trim()
  const battery = /Battery Level:\s*(\d+)/.exec(output)?.[1]
  const wifi = /WiFi Bars:\s*(\d+)/.exec(output)?.[1]
  const cell = /Cell Bars:\s*(\d+)/.exec(output)?.[1]
  if (!time && !battery && !wifi && !cell) return "live"
  if (time === "9:41" && battery === "100" && wifi === "3" && cell === "4") {
    return "9:41-full"
  }
  if (time === "9:41" && !battery && !wifi && !cell) return "9:41"
  return "custom"
}

export async function simulatorAppearance(
  udid: string,
): Promise<SimulatorAppearance> {
  const result = await simctl(["ui", udid, "appearance"])
  const value = result.stdout.toString().trim()
  return value === "light" || value === "dark" ? value : "unknown"
}

export async function setSimulatorAppearance(
  udid: string,
  appearance: "light" | "dark",
): Promise<void> {
  await simctl(["ui", udid, "appearance", appearance])
}

/**
 * Slow animations are a guest UIKit default. The installed CoreSimulator
 * runtime's `setCADebugOption:enabled:` encoding is a numeric/void method, not
 * the string/Bool header signature, so the old helper call silently did
 * nothing. Write the same default Xcode's SimulatorDeviceKitPlugin uses and
 * post its Darwin notification, then read it back.
 */
export function slowAnimationArgs(udid: string, enabled: boolean): string[][] {
  return [
    [
      "spawn",
      udid,
      "defaults",
      "write",
      "com.apple.UIKit",
      "SimulatorSlowMotionAnimationState",
      "-bool",
      enabled ? "YES" : "NO",
    ],
    [
      "spawn",
      udid,
      "notifyutil",
      "-p",
      "com.apple.UIKit.SimulatorSlowMotionAnimationState",
    ],
  ]
}

export async function setSimulatorSlowAnimations(
  udid: string,
  enabled: boolean,
): Promise<void> {
  for (const args of slowAnimationArgs(udid, enabled)) await simctl(args)
  const result = await simctl([
    "spawn",
    udid,
    "defaults",
    "read",
    "com.apple.UIKit",
    "SimulatorSlowMotionAnimationState",
  ])
  const value = result.stdout.toString().trim()
  const expected = enabled ? "1" : "0"
  if (value !== expected) {
    throw new Error(
      `Slow animations didn't change (expected ${expected}, got ${value || "empty"}).`,
    )
  }
}

export async function statusBarMode(udid: string): Promise<StatusBarMode> {
  const result = await simctl(["status_bar", udid, "list"])
  return parseStatusBarMode(result.stdout.toString())
}

export async function setStatusBarMode(
  udid: string,
  mode: StatusBarMode,
): Promise<void> {
  await simctl(["status_bar", udid, "clear"])
  if (mode === "live" || mode === "custom") return
  if (mode === "9:41") {
    await simctl(["status_bar", udid, "override", "--time", "9:41"])
    return
  }
  await simctl([
    "status_bar",
    udid,
    "override",
    "--time",
    "9:41",
    "--dataNetwork",
    "wifi",
    "--wifiMode",
    "active",
    "--wifiBars",
    "3",
    "--cellularMode",
    "active",
    "--cellularBars",
    "4",
    "--batteryState",
    "charged",
    "--batteryLevel",
    "100",
  ])
}

export async function addMedia(udid: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await simctl(["addmedia", udid, ...paths], { timeoutMs: 60_000 })
}

export async function getClipboard(udid: string): Promise<string> {
  const result = await simctl(["pbpaste", udid])
  return result.stdout.toString()
}

export async function setClipboard(udid: string, text: string): Promise<void> {
  await simctl(["pbcopy", udid], { input: text })
}
