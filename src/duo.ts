import { execFile } from "node:child_process"
import { copyFile, mkdir, stat, chmod } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { promisify } from "node:util"
import { duoTouchHelperPath, ensureHidBinary } from "./hid"
import type { SimulatorDisplay } from "./rpc"

const run = promisify(execFile)

export type DuoOrientation = "rot0" | "rot90" | "rot180" | "rot270"

export type DuoDisplay = {
  name: string
  active: boolean
  displayId: number
  uniqueId: string
  pointScale: number
  orientation: DuoOrientation
  primary: boolean
  width: number
  height: number
  pixelWidth: number
  pixelHeight: number
}

export type DuoPosture = {
  degrees: number
  state: "closed" | "open" | "half_open"
  litScreen: "outer" | "inner"
  display: DuoDisplay
}

type RawDisplay = {
  name?: unknown
  active?: unknown
  displayId?: unknown
  uniqueId?: unknown
  pointScale?: unknown
  currentOrientation?: unknown
  primary?: unknown
  nativeSize?: unknown
}

function isOrientation(value: unknown): value is DuoOrientation {
  return (
    value === "rot0" ||
    value === "rot90" ||
    value === "rot180" ||
    value === "rot270"
  )
}

export function parseDuoDisplays(value: unknown): DuoDisplay[] {
  const result = (value as { result?: { displays?: unknown } } | undefined)?.result
  const raw = Array.isArray(result?.displays) ? result.displays : []
  const displays: DuoDisplay[] = []
  for (const entry of raw as RawDisplay[]) {
    if (typeof entry.name !== "string" || !entry.name.startsWith("LCD")) continue
    if (
      typeof entry.displayId !== "number" ||
      typeof entry.uniqueId !== "string" ||
      typeof entry.pointScale !== "number" ||
      !isOrientation(entry.currentOrientation) ||
      !Array.isArray(entry.nativeSize) ||
      entry.nativeSize.length !== 2
    ) {
      continue
    }
    const [pixelWidth, pixelHeight] = entry.nativeSize
    if (
      typeof pixelWidth !== "number" ||
      typeof pixelHeight !== "number" ||
      pixelWidth <= 0 ||
      pixelHeight <= 0 ||
      entry.pointScale <= 0
    ) {
      continue
    }
    const rotated = entry.currentOrientation === "rot90" || entry.currentOrientation === "rot270"
    const width = (rotated ? pixelHeight : pixelWidth) / entry.pointScale
    const height = (rotated ? pixelWidth : pixelHeight) / entry.pointScale
    displays.push({
      name: entry.name,
      active: entry.active === true,
      displayId: entry.displayId,
      uniqueId: entry.uniqueId,
      pointScale: entry.pointScale,
      orientation: entry.currentOrientation,
      primary: entry.primary === true,
      width,
      height,
      pixelWidth,
      pixelHeight,
    })
  }
  return displays
}

export function activeDuoDisplay(displays: DuoDisplay[]): DuoDisplay {
  const active = displays.find((display) => display.active)
  if (!active) {
    throw new Error(
      "The Duo's active display is not ready yet. Wait a moment, then try again.",
    )
  }
  return active
}

/**
 * Maps a point in the interface's current orientation to the display's
 * normalized native axes, which is what the per-display touchscreen expects.
 */
export function toNativePoint(
  display: Pick<DuoDisplay, "width" | "height" | "orientation">,
  x: number,
  y: number,
): { nx: number; ny: number } {
  const u = Math.min(1, Math.max(0, x / display.width))
  const v = Math.min(1, Math.max(0, y / display.height))
  switch (display.orientation) {
    case "rot90":
      return { nx: v, ny: 1 - u }
    case "rot180":
      return { nx: 1 - u, ny: 1 - v }
    case "rot270":
      return { nx: 1 - v, ny: u }
    default:
      return { nx: u, ny: v }
  }
}

export function simulatorDisplayFor(display: DuoDisplay): SimulatorDisplay {
  return {
    width: Math.round(display.width),
    height: Math.round(display.height),
    scale: display.pointScale,
    orientation:
      display.orientation === "rot90" || display.orientation === "rot270"
        ? "landscape"
        : "portrait",
  }
}

export function postureState(degrees: number): "closed" | "open" | "half_open" {
  return degrees <= 5 ? "closed" : degrees >= 175 ? "open" : "half_open"
}

async function helperPath(): Promise<string> {
  if (!(await ensureHidBinary())) {
    throw new Error(
      "The native simulator helpers aren't available. Run npm run build in the plugin directory.",
    )
  }
  const source = duoTouchHelperPath
  const directory = join(homedir(), ".cache", "opencode-ios-simulator")
  const target = join(directory, "duo-touch-helper")
  await mkdir(directory, { recursive: true })
  let copy = true
  try {
    const [from, to] = await Promise.all([stat(source), stat(target)])
    copy = from.mtimeMs > to.mtimeMs
  } catch {
    copy = true
  }
  if (copy) {
    await copyFile(source, target)
    await chmod(target, 0o755)
  }
  return target
}

async function helper(
  udid: string,
  args: string[],
  timeout = 20_000,
): Promise<string> {
  try {
    const result = await run(
      "xcrun",
      ["simctl", "spawn", udid, await helperPath(), ...args],
      { timeout, maxBuffer: 4_000_000 },
    )
    return result.stdout
  } catch (error) {
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? String((error as { stderr?: unknown }).stderr ?? "").trim()
        : ""
    const reason = stderr || (error instanceof Error ? error.message : String(error))
    throw new Error(`Duo touch helper failed: ${reason.slice(0, 600)}`)
  }
}

export async function readDuoDisplays(udid: string): Promise<DuoDisplay[]> {
  let stdout: string
  try {
    const result = await run(
      "xcrun",
      [
        "devicectl",
        "device",
        "info",
        "displays",
        "-d",
        udid,
        "--json-output",
        "-",
      ],
      { timeout: 15_000, maxBuffer: 4_000_000 },
    )
    stdout = result.stdout
  } catch (error) {
    throw new Error(
      `Couldn't read the Duo's displays: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    throw new Error("Couldn't parse the Duo's display information.")
  }
  const displays = parseDuoDisplays(parsed)
  if (displays.length === 0) {
    throw new Error(
      "The Duo's displays aren't ready yet. Wait a moment, then try again.",
    )
  }
  return displays
}

export async function readActiveDuoDisplay(udid: string): Promise<DuoDisplay> {
  return activeDuoDisplay(await readDuoDisplays(udid))
}

export function chooseTouchscreenId(
  display: DuoDisplay,
  displays: DuoDisplay[],
  touchscreens: string[],
): string {
  if (touchscreens.includes(display.uniqueId)) return display.uniqueId
  if (display.primary) {
    throw new Error(
      `The cover screen's touchscreen (${display.uniqueId}) is missing. Try again after the fold settles.`,
    )
  }
  const cover = new Set(
    displays.filter((entry) => entry.primary).map((entry) => entry.uniqueId),
  )
  const candidates = touchscreens.filter((id) => !cover.has(id))
  if (candidates.length === 1) return candidates[0]!
  throw new Error(
    `Couldn't match the lit screen to a touchscreen. Displays: ${displays
      .map((entry) => `${entry.name}=${entry.uniqueId}`)
      .join(", ")}; touchscreens: ${touchscreens.join(", ")}.`,
  )
}

async function touchscreenIds(udid: string): Promise<string[]> {
  const output = await helper(udid, ["touchscreens"], 10_000)
  return output
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean)
}

async function touchscreenFor(
  udid: string,
  display: DuoDisplay,
  displays: DuoDisplay[],
): Promise<string> {
  return chooseTouchscreenId(display, displays, await touchscreenIds(udid))
}

async function hingeAngle(udid: string): Promise<number> {
  const output = await helper(udid, ["hinge-angle"], 10_000)
  const value = Number(output.trim())
  if (!Number.isFinite(value)) {
    throw new Error("The Duo didn't report a hinge angle.")
  }
  return value
}

export async function duoPosture(udid: string): Promise<DuoPosture> {
  const degrees = await hingeAngle(udid)
  const display = await readActiveDuoDisplay(udid)
  const state = postureState(degrees)
  return {
    degrees,
    state,
    litScreen: display.primary ? "outer" : "inner",
    display,
  }
}

function expectedScreen(degrees: number): "outer" | "inner" | undefined {
  if (degrees <= 30) return "outer"
  if (degrees >= 120) return "inner"
  return undefined
}

async function waitForScreen(
  udid: string,
  expected: "outer" | "inner" | undefined,
  timeoutMs = 8_000,
): Promise<DuoDisplay> {
  const deadline = Date.now() + timeoutMs
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const display = await readActiveDuoDisplay(udid)
      const screen = display.primary ? "outer" : "inner"
      if (!expected || screen === expected) return display
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(
    lastError instanceof Error
      ? lastError.message
      : `The ${expected ?? "active"} screen did not become active after moving the hinge.`,
  )
}

export async function duoSetPosture(
  udid: string,
  state: "closed" | "open" | "half_open",
  angle?: number,
): Promise<DuoPosture> {
  const target =
    state === "closed" ? 0 : state === "open" ? 180 : (angle ?? 90)
  if (!Number.isFinite(target) || target < 0 || target > 180) {
    throw new Error("The hinge angle must be between 0 and 180 degrees.")
  }
  let current: number | undefined
  try {
    current = await hingeAngle(udid)
  } catch {
    current = undefined
  }
  if (current === undefined) {
    await helper(udid, ["hinge", String(target)])
  } else {
    const seconds = Math.max(0.4, Math.abs(target - current) / 120)
    await helper(udid, [
      "hinge-sweep",
      String(current),
      String(target),
      seconds.toFixed(2),
    ])
  }
  const display = await waitForScreen(udid, expectedScreen(target))
  const degrees = await hingeAngle(udid).catch(() => target)
  const actual = postureState(degrees)
  return {
    degrees,
    state: actual,
    litScreen: display.primary ? "outer" : "inner",
    display,
  }
}

export async function duoTap(
  udid: string,
  x: number,
  y: number,
  hold?: number,
): Promise<DuoDisplay> {
  const displays = await readDuoDisplays(udid)
  const display = activeDuoDisplay(displays)
  const touchscreen = await touchscreenFor(udid, display, displays)
  const { nx, ny } = toNativePoint(display, x, y)
  await helper(udid, [
    "tap",
    touchscreen,
    nx.toFixed(5),
    ny.toFixed(5),
    String(hold && hold > 0 ? Math.min(hold, 10) : 0.08),
  ])
  return display
}

export async function duoSwipe(
  udid: string,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  duration = 0.3,
): Promise<DuoDisplay> {
  const displays = await readDuoDisplays(udid)
  const display = activeDuoDisplay(displays)
  const touchscreen = await touchscreenFor(udid, display, displays)
  const start = toNativePoint(display, startX, startY)
  const end = toNativePoint(display, endX, endY)
  await helper(udid, [
    "swipe",
    touchscreen,
    start.nx.toFixed(5),
    start.ny.toFixed(5),
    end.nx.toFixed(5),
    end.ny.toFixed(5),
    String(Math.max(0.05, duration)),
  ])
  return display
}

export async function duoPath(
  udid: string,
  points: Array<{ x: number; y: number; dtMs?: number }>,
): Promise<DuoDisplay> {
  const displays = await readDuoDisplays(udid)
  const display = activeDuoDisplay(displays)
  const touchscreen = await touchscreenFor(udid, display, displays)
  const args = ["path", touchscreen, String(points.length)]
  for (const point of points) {
    const { nx, ny } = toNativePoint(display, point.x, point.y)
    args.push(nx.toFixed(5), ny.toFixed(5), String(Math.max(0, point.dtMs ?? 0)))
  }
  await helper(udid, args, 30_000)
  return display
}
