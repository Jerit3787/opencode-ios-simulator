import type { JsonSchema } from "effect"
import type { SimulatorManager } from "./manager"
import { resolveManager, type ManagerSource } from "./manager-source"
import { isNamedKey, namedKeys, type NamedKey } from "./keys"
import { withReadScreen } from "./read-screen"

const actions = [
  "status",
  "list",
  "attach",
  "detach",
  "boot",
  "shutdown",
  "restart",
  "rename",
  "erase",
  "delete",
  "screenshot",
  "describe",
  "inspect",
  "tap",
  "swipe",
  "type",
  "text",
  "button",
  "key",
  "rotate",
  "open_url",
  "launch",
  "install",
  "build",
  "build_status",
  "logs",
  "read",
  "crash_report",
  "press_key",
  "set_appearance",
  "appearance",
  "set_keyboard",
  "set_clipboard",
  "clipboard",
  "touch_path",
  "touch2_path",
  "flow_capture",
  "previews_page",
  "set_posture",
  "posture",
] as const

type Action = (typeof actions)[number]

type Input = {
  action: Action
  udid?: string
  name?: string
  confirm?: boolean
  boot?: boolean
  x?: number
  y?: number
  unit?: "points" | "percent"
  hold?: number
  startX?: number
  startY?: number
  endX?: number
  endY?: number
  duration?: number
  text?: string
  label?: string
  id?: string
  ref?: string
  elementType?: string
  button?: "home" | "lock" | "siri" | "side-button" | "apple-pay" | "volume-up" | "volume-down"
  keycode?: number
  key?: string
  count?: number
  state?: string
  points?: Array<{ x: number; y: number; dt_ms?: number }>
  points2?: Array<{ x1: number; y1: number; x2: number; y2: number; dt_ms?: number }>
  title?: string
  note?: string
  flow?: string
  bundle_id?: string
  angle?: number
  direction?: "left" | "right"
  url?: string
  bundleID?: string
  terminate?: boolean
  wait_for_debugger?: boolean
  path?: string
  projectPath?: string
  workspacePath?: string
  build_id?: string
  app_path?: string
  scheme?: string
  configuration?: string
  device?: string
  tail?: number
  since?: string
  level?: "debug" | "info" | "default" | "error" | "fault"
  filter?: string
  mode?: "agent" | "tree"
  read_screen?: boolean
}

const input: JsonSchema.JsonSchema = {
  type: "object",
  properties: {
    action: {
      type: "string",
      enum: actions,
      description: "The simulator operation to run.",
    },
    udid: {
      type: "string",
      description: "Simulator UDID. Omit to use the attached device or the first booted one.",
    },
    name: {
      type: "string",
      description: "For rename: the simulator's new display name.",
    },
    confirm: {
      type: "boolean",
      description:
        "For erase and delete: must be true. These actions destroy the simulator's data or remove it entirely.",
    },
    boot: {
      type: "boolean",
      description: "Boot the device if it is shut down. Defaults to true.",
    },
    x: { type: "number", description: "Tap X. Points by default; 0..1 with unit=percent." },
    y: { type: "number", description: "Tap Y. Points by default; 0..1 with unit=percent." },
    unit: {
      type: "string",
      enum: ["points", "percent"],
      description: "Coordinate unit for tap and swipe. Defaults to points.",
    },
    hold: { type: "number", description: "Hold the tap for this many seconds (long press)." },
    startX: { type: "number", description: "Swipe start X." },
    startY: { type: "number", description: "Swipe start Y." },
    endX: { type: "number", description: "Swipe end X." },
    endY: { type: "number", description: "Swipe end Y." },
    duration: { type: "number", description: "Swipe duration in seconds." },
    text: { type: "string", description: "Text to type into the focused field." },
    label: { type: "string", description: "Tap the first accessibility element with this label." },
    id: { type: "string", description: "Tap the first accessibility element with this identifier." },
    ref: {
      type: "string",
      description: "Tap a ref returned by describe mode=agent. Use it before the snapshot expires.",
    },
    elementType: {
      type: "string",
      description: "Narrow a label or id tap to this accessibility element type.",
    },
    button: {
      type: "string",
      enum: ["home", "lock", "siri", "side-button", "apple-pay", "volume-up", "volume-down"],
      description: "Hardware button to press.",
    },
    keycode: { type: "number", description: "HID usage code to send to the simulator keyboard." },
    key: {
      type: "string",
      description:
        "For press_key: return, delete, forward_delete, left, right, up, down, home, end, page_up, page_down, escape, tab, space, select_all, cut, copy, paste, undo, or redo.",
    },
    count: {
      type: "number",
      description: "For press_key: how many times to press it, 1 to 20 (default 1).",
    },
    state: {
      type: "string",
      description:
        "For set_appearance: light or dark. For set_keyboard: show or hide.",
    },
    points: {
      type: "array",
      description:
        "For touch_path: touch samples in device points. First is touch-down, last is touch-up. dt_ms is the delay before that sample (0-1000 ms); at most 30 seconds in all.",
      items: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          dt_ms: { type: "number" },
        },
        required: ["x", "y"],
      },
    },
    points2: {
      type: "array",
      description:
        "For touch2_path: two-finger samples in device points, each with x1/y1 and x2/y2. First is touch-down, last is touch-up; at most 30 seconds in all.",
      items: {
        type: "object",
        properties: {
          x1: { type: "number" },
          y1: { type: "number" },
          x2: { type: "number" },
          y2: { type: "number" },
          dt_ms: { type: "number" },
        },
        required: ["x1", "y1", "x2", "y2"],
      },
    },
    title: {
      type: "string",
      description:
        "For flow_capture: a short name for this screen, saved with the step.",
    },
    note: {
      type: "string",
      description: "For flow_capture: what a reviewer should look at on this screen.",
    },
    flow: {
      type: "string",
      description:
        "For flow_capture: the flow these steps belong to, which names their Desktop folder.",
    },
    bundle_id: {
      type: "string",
      description: "Alias for bundleID.",
    },
    angle: {
      type: "number",
      description:
        "For set_posture with state half_open: the hinge angle in degrees, 0 (shut) to 180 (flat). Default 90.",
    },
    direction: {
      type: "string",
      enum: ["left", "right"],
      description: "Rotation direction. Defaults to right.",
    },
    url: { type: "string", description: "URL or deep link to open on the device." },
    bundleID: {
      type: "string",
      description:
        "For launch: bundle identifier. If omitted with path, read from the .app's Info.plist.",
    },
    terminate: {
      type: "boolean",
      description: "Terminate the app before launching it again.",
    },
    wait_for_debugger: {
      type: "boolean",
      description:
        "For launch: hold the app before its first instruction until ios_debugger attach connects. Any running copy is terminated first. If no debugger attaches within 90 seconds, the app is terminated.",
    },
    path: {
      type: "string",
      description:
        "For launch: absolute path to a built .app; it is installed and launched. For install: an absolute .app path.",
    },
    projectPath: {
      type: "string",
      description: "For build: absolute path to the .xcodeproj. Use with scheme.",
    },
    build_id: {
      type: "string",
      description: "For build_status: the id returned by build.",
    },
    app_path: {
      type: "string",
      description:
        "For previews_page: absolute path to the folder holding Xcode RenderPreview PNGs and their JSON. Defaults to the session's previews folder.",
    },
    workspacePath: {
      type: "string",
      description: "For build: absolute path to the .xcworkspace. Use with scheme.",
    },
    scheme: { type: "string", description: "For build: the Xcode scheme to build." },
    configuration: {
      type: "string",
      description: "For build: build configuration. Defaults to Debug.",
    },
    device: {
      type: "string",
      description:
        "For build: simulator name or UDID. Defaults to the attached simulator.",
    },
    tail: {
      type: "number",
      description: "For logs: how many of the newest entries to return (default 100, max 1000).",
    },
    since: {
      type: "string",
      description: "For logs: ISO timestamp or date string; only entries after it are read.",
    },
    level: {
      type: "string",
      enum: ["debug", "info", "default", "error", "fault"],
      description: "For logs: minimum level to include. Defaults to default.",
    },
    filter: {
      type: "string",
      description: "For logs: case-insensitive substring to match in the message, subsystem, or category.",
    },
    mode: {
      type: "string",
      enum: ["agent", "tree"],
      description:
        "describe mode. agent returns compact rows with refs; tree returns the full accessibility tree.",
    },
    read_screen: {
      type: "boolean",
      description:
        "For tap, swipe, type/text, button and press_key: true also returns the accessibility tree after the action, waiting up to 3 s for it to stabilize.",
    },
  },
  required: ["action"],
  additionalProperties: false,
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] }
}

function describeState(manager: SimulatorManager): string {
  const state = manager.state()
  if (state.kind === "android") {
    return "The Android emulator is attached. Use android_emulator for Android actions."
  }
  const axeState = state.axe
  const axe = axeState?.installed
    ? `AXe ${axeState.version ?? "installed"}`
    : `AXe not installed${axeState?.error ? ` — ${axeState.error}` : ""}`

  if (!state.attached) {
    return `No simulator attached. ${axe}\nUse action "attach" to choose and boot one, or "list" to see what is available.`
  }

  const display = state.display
  const screen = display
    ? `${display.width}×${display.height} pt @${display.scale}x (${display.orientation})`
    : "display unknown"

  return [
    `${state.attached.name} (${state.attached.runtime}) — ${state.attached.booted ? "booted" : state.attached.state}`,
    `UDID: ${state.attached.udid ?? state.attached.id}`,
    `Screen: ${screen}`,
    axe,
    state.busy ? `Busy: ${state.action ?? "working"}` : "Idle",
  ].join("\n")
}

function requireKey(value: string | undefined): NamedKey {
  if (!value) {
    throw new Error(`press_key needs key, one of: ${namedKeys.join(", ")}.`)
  }
  if (!isNamedKey(value)) {
    throw new Error(`press_key needs key, one of: ${namedKeys.join(", ")}.`)
  }
  return value
}

function requirePoints<T extends { x: number; y: number; dt_ms?: number }>(
  values: T[] | undefined,
  action: "touch_path" | "touch2_path",
): T[] {
  if (!values || values.length < 2) {
    throw new Error(`${action} needs at least two samples.`)
  }
  if (values.length > 256) {
    throw new Error(`${action} takes at most 256 samples.`)
  }
  let total = 0
  for (const value of values) {
    for (const number of Object.values(value)) {
      if (typeof number === "number" && !Number.isFinite(number)) {
        throw new Error(`${action} samples must use finite numbers.`)
      }
    }
    const delay = value.dt_ms ?? 0
    if (delay < 0 || delay > 1000) {
      throw new Error(`${action} dt_ms must be between 0 and 1000.`)
    }
    total += delay
  }
  if (total > 30_000) {
    throw new Error(`${action} is limited to 30 seconds in all.`)
  }
  return values
}

function requirePoints2(
  values: Array<{ x1: number; y1: number; x2: number; y2: number; dt_ms?: number }> | undefined,
): Array<{ x1: number; y1: number; x2: number; y2: number; dt_ms?: number }> {
  if (!values || values.length < 2) {
    throw new Error("touch2_path needs at least two samples.")
  }
  if (values.length > 256) {
    throw new Error("touch2_path takes at most 256 samples.")
  }
  let total = 0
  for (const value of values) {
    for (const number of Object.values(value)) {
      if (typeof number === "number" && !Number.isFinite(number)) {
        throw new Error("touch2_path samples must use finite numbers.")
      }
    }
    const delay = value.dt_ms ?? 0
    if (delay < 0 || delay > 1000) {
      throw new Error("touch2_path dt_ms must be between 0 and 1000.")
    }
    total += delay
  }
  if (total > 30_000) {
    throw new Error("touch2_path is limited to 30 seconds in all.")
  }
  return values
}

function describeDevices(devices: Awaited<ReturnType<SimulatorManager["list"]>>): string {
  if (devices.length === 0) return "No iOS simulators are available."
  return devices
    .map(
      (device) =>
        `${device.booted ? "●" : "○"} ${device.name} — ${device.runtime} — ${device.state}\n  ${device.udid ?? device.id}`,
    )
    .join("\n")
}

export function simulatorTool(source: ManagerSource) {
  return {
    name: "ios_simulator",
    description:
      "Control the iOS Simulator on this Mac and verify iOS app changes. You and the user share one attached device, so re-read the screen after acting instead of assuming the previous state. " +
      "Typical loop: status → attach → build → build_status → launch (with the built .app) → screenshot → describe/inspect → tap/swipe/type (text is an alias) → screenshot; use logs when the app misbehaves or crash_report after a crash. " +
      "press_key sends named keys and edit commands, set_appearance/set_keyboard/set_clipboard control device state, touch_path/touch2_path drive sampled drags and pinches, and flow_capture saves numbered Desktop screenshots. " +
      "Coordinates are device points unless unit is \"percent\" (0..1). Prefer a ref from describe mode=agent, or an accessibility label/id, over guessing coordinates. " +
      "restart, rename, erase, and delete manage the device lifecycle; erase and delete are destructive and require confirm: true. " +
      "Actions are serialized with the user's taps in the iOS Simulator pane. Use action \"screenshot\" to see the screen; it returns a PNG plus the point size.",
    input,
    options: { codemode: false },
    execute: async (raw: unknown, context: { sessionID: string }) => {
      const value = raw as Input
      const sessionID = String(context.sessionID)
      const manager = await resolveManager(source, sessionID)
      const action = value.action
      const run = <T>(fn: () => Promise<T>) => manager.agent(sessionID, action, fn)
      const iosOnly =
        action !== "status" &&
        action !== "list" &&
        action !== "attach" &&
        action !== "boot" &&
        action !== "shutdown" &&
        action !== "previews_page"
      if (iosOnly && manager.state().kind === "android") {
        throw new Error("The Android emulator is attached. Use android_emulator.")
      }

      switch (action) {
        case "status":
          return run(async () => text(describeState(manager)))

        case "list":
          return run(async () => text(describeDevices(await manager.list("ios"))))

        case "attach":
          return run(async () => {
            await manager.attach({
              kind: "ios",
              id: value.udid,
              boot: value.boot,
            })
            return text(describeState(manager))
          })

        case "detach":
          return run(async () => {
            await manager.detach()
            return text("Detached the simulator. It keeps running unless you shut it down.")
          })

        case "boot":
          return run(async () => {
            await manager.boot({ udid: value.udid, kind: "ios" })
            return text(describeState(manager))
          })

        case "shutdown":
          return run(async () => {
            await manager.shutdown({ udid: value.udid, kind: "ios" })
            return text("Shut down the simulator.")
          })

        case "restart":
          return run(async () => {
            await manager.restart({ kind: "ios", udid: value.udid })
            return text(describeState(manager))
          })

        case "rename":
          return run(async () => {
            const name = value.name?.trim()
            if (!name) throw new Error("rename needs name.")
            await manager.renameDevice({ udid: value.udid, name })
            return text(`Renamed the simulator to ${name}.\n${describeState(manager)}`)
          })

        case "erase":
          return run(async () => {
            if (value.confirm !== true) {
              throw new Error("erase needs confirm: true; it destroys all data on the simulator.")
            }
            await manager.eraseDevice({ udid: value.udid })
            return text("Erased the simulator. It is shut down.")
          })

        case "delete":
          return run(async () => {
            if (value.confirm !== true) {
              throw new Error("delete needs confirm: true; it removes the simulator from this Mac.")
            }
            await manager.deleteDevice({ udid: value.udid })
            return text("Deleted the simulator.")
          })

        case "screenshot":
          return run(async () => {
            const shot = await manager.captureForTool()
            const state = manager.state()
            const device = state.attached?.name ?? "iOS Simulator"
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Screenshot of ${device}. ${shot.pixelWidth}×${shot.pixelHeight} px, ${shot.width}×${shot.height} pt @${shot.scale}x. Coordinates for tap/swipe are in points unless unit is "percent".`,
                },
                {
                  type: "file" as const,
                  uri: `data:image/png;base64,${shot.png}`,
                  mime: "image/png",
                  name: "ios-simulator.png",
                },
              ],
            }
          })

        case "describe":
        case "inspect":
          return run(async () =>
            text(await manager.describe(value.mode !== "tree")),
          )

        case "tap":
          return run(async () => {
            if (value.ref || value.label || value.id) {
              await manager.tapTarget({
                ref: value.ref,
                label: value.label,
                id: value.id,
                elementType: value.elementType,
              })
              const target = value.ref ? `ref ${value.ref}` : value.label ? `"${value.label}"` : value.id
              return text(
                await withReadScreen(
                  manager,
                  `Tapped ${target}. Take a screenshot or describe the screen to verify the result.`,
                  value.read_screen,
                ),
              )
            }
            if (value.x === undefined || value.y === undefined) {
              throw new Error("tap needs x and y, or a ref/label/id.")
            }
            await manager.tap(value.x, value.y, value.unit, value.hold)
            return text(
              await withReadScreen(
                manager,
                `Tapped (${value.x}, ${value.y}) ${value.unit ?? "points"}. Take a screenshot to verify the result.`,
                value.read_screen,
              ),
            )
          })

        case "swipe":
          return run(async () => {
            if (
              value.startX === undefined ||
              value.startY === undefined ||
              value.endX === undefined ||
              value.endY === undefined
            ) {
              throw new Error("swipe needs startX, startY, endX, and endY.")
            }
            await manager.swipe(
              value.startX,
              value.startY,
              value.endX,
              value.endY,
              value.unit,
              value.duration,
            )
            return text(
              await withReadScreen(
                manager,
                "Swiped. Take a screenshot to verify the result.",
                value.read_screen,
              ),
            )
          })

        case "type":
        case "text":
          return run(async () => {
            if (!value.text) throw new Error("type needs text.")
            await manager.type(value.text)
            return text(
              await withReadScreen(
                manager,
                `Typed ${JSON.stringify(value.text)}.`,
                value.read_screen,
              ),
            )
          })

        case "button":
          return run(async () => {
            if (!value.button) throw new Error("button needs a button name.")
            await manager.button(value.button)
            return text(
              await withReadScreen(
                manager,
                `Pressed ${value.button}.`,
                value.read_screen,
              ),
            )
          })

        case "key":
          return run(async () => {
            if (value.keycode === undefined) throw new Error("key needs a keycode.")
            await manager.key(value.keycode)
            return text(`Sent keycode ${value.keycode}.`)
          })

        case "press_key":
          return run(async () => {
            const key = requireKey(value.key)
            const count = value.count === undefined ? 1 : Math.trunc(value.count)
            if (!Number.isFinite(count) || count < 1) {
              throw new Error("count must be a whole number, 1 or more.")
            }
            const times = Math.min(count, 20)
            await manager.pressKey(key, times)
            return text(
              await withReadScreen(
                manager,
                `Pressed ${key}${times === 1 ? "" : ` ${times} times`}` +
                  `${count > 20 ? " (20 is the limit per call)" : ""}.`,
                value.read_screen,
              ),
            )
          })

        case "rotate":
          return run(async () => {
            await manager.rotate(value.direction)
            const state = manager.state()
            const display = state.display
            return text(
              display
                ? `Rotated ${value.direction ?? "right"}. Screen is now ${display.width}×${display.height} pt (${display.orientation}).`
                : `Rotated ${value.direction ?? "right"}.`,
            )
          })

        case "set_appearance":
          return run(async () => {
            if (value.state !== "light" && value.state !== "dark") {
              throw new Error("set_appearance needs state light or dark.")
            }
            await manager.setAppearance(value.state)
            return text(`Set the simulator appearance to ${value.state}.`)
          })

        case "appearance":
          return run(async () => {
            const appearance = await manager.appearance()
            return text(
              appearance === "unknown"
                ? "The simulator didn't report its appearance."
                : `The simulator is in ${appearance} mode.`,
            )
          })

        case "set_keyboard":
          return run(async () => {
            if (value.state !== "show" && value.state !== "hide") {
              throw new Error("set_keyboard needs state show or hide.")
            }
            const visible = value.state === "show"
            const result = await manager.setSoftwareKeyboard(visible)
            const setting = visible
              ? "shows when a text field has focus"
              : "stays hidden"
            if (result.before === undefined) {
              return text(
                `Set the on-screen keyboard to ${setting}. The previous setting was unknown; ` +
                  "focus a text field and take a screenshot to check.",
              )
            }
            return text(
              result.before === visible
                ? `The on-screen keyboard of the simulator already ${setting}.`
                : `The on-screen keyboard of the simulator now ${setting}.`,
            )
          })

        case "set_clipboard":
          return run(async () => {
            if (value.text === undefined) {
              throw new Error("set_clipboard needs text.")
            }
            if (value.text.length > 4096) {
              throw new Error("set_clipboard takes at most 4096 characters.")
            }
            await manager.setDeviceClipboard(value.text)
            return text(`Put ${value.text.length} characters on the simulator clipboard.`)
          })

        case "clipboard":
          return run(async () => {
            const contents = await manager.deviceClipboard()
            return text(
              contents === ""
                ? "The simulator clipboard is empty."
                : contents,
            )
          })

        case "touch_path":
          return run(async () => {
            const points = requirePoints(value.points, "touch_path")
            await manager.touchPath(
              points.map((point) => ({
                x: point.x,
                y: point.y,
                ...(point.dt_ms === undefined ? {} : { dtMs: point.dt_ms }),
              })),
            )
            return text(
              `Dragged through ${points.length} samples. Take a screenshot to verify the result.`,
            )
          })

        case "touch2_path":
          return run(async () => {
            const points = requirePoints2(value.points2)
            await manager.touch2Path(
              points.map((point) => ({
                x1: point.x1,
                y1: point.y1,
                x2: point.x2,
                y2: point.y2,
                ...(point.dt_ms === undefined ? {} : { dtMs: point.dt_ms }),
              })),
            )
            return text(
              `Two-finger touch through ${points.length} samples. Take a screenshot to verify the result.`,
            )
          })

        case "previews_page":
          return run(async () => {
            const result = await manager.previewsPage({
              ...(value.app_path || value.path
                ? { folder: value.app_path ?? value.path! }
                : {}),
              ...(value.text ? { first: value.text } : {}),
            })
            if (result.count === 0) {
              return text(
                `No preview PNGs with readable JSON were found in ${result.folder}. ` +
                  "Render each preview with Xcode 27's RenderPreview tool, write the call's JSON beside the PNG, then call previews_page again.",
              )
            }
            return text(
              `Wrote a preview page for ${result.count} render${result.count === 1 ? "" : "s"}: ${result.path}. ` +
                `Source folder: ${result.folder}.`,
            )
          })

        case "set_posture":
          return run(async () => {
            if (
              value.state !== "closed" &&
              value.state !== "open" &&
              value.state !== "half_open"
            ) {
              throw new Error(
                "set_posture needs state closed, open, or half_open.",
              )
            }
            const result = await manager.setPosture(value.state, value.angle)
            return text(
              `Set the hinge to ${result.state.replace("_", " ")} (${Math.round(result.degrees)}°). ` +
                `The ${result.litScreen} screen is lit; take a screenshot to see it.`,
            )
          })

        case "posture":
          return run(async () => {
            const result = await manager.posture()
            return text(
              `The hinge is ${result.state.replace("_", " ")} (${Math.round(result.degrees)}°). ` +
                `The ${result.litScreen} screen is lit.`,
            )
          })

        case "flow_capture":
          return run(async () => {
            if (!value.title) throw new Error("flow_capture needs a title.")
            const result = await manager.flowCapture({
              title: value.title,
              ...(value.note ? { note: value.note } : {}),
              ...(value.flow ? { flow: value.flow } : {}),
            })
            return {
              content: [
                {
                  type: "text" as const,
                  text:
                    `Saved step ${result.step} "${value.title}" to ${result.path}. ` +
                    `Flow folder: ${result.folder}.`,
                },
                {
                  type: "file" as const,
                  uri: `data:image/png;base64,${result.png}`,
                  mime: "image/png",
                  name: `${String(result.step).padStart(2, "0")}.png`,
                },
              ],
            }
          })

        case "open_url":
          return run(async () => {
            if (!value.url) throw new Error("open_url needs a url.")
            await manager.openUrl(value.url)
            return text(`Opened ${value.url}.`)
          })

        case "launch":
          return run(async () => {
            if (!value.bundleID && !value.path) {
              throw new Error("launch needs a bundleID or an absolute path to a built .app.")
            }
            const result = await manager.launchApp({
              ...(value.path ? { path: value.path } : {}),
              ...(value.bundleID ? { bundleID: value.bundleID } : {}),
              ...(value.udid ? { udid: value.udid } : {}),
              ...(value.terminate === undefined
                ? {}
                : { terminate: value.terminate }),
              ...(value.wait_for_debugger
                ? { waitForDebugger: true }
                : {}),
            })
            const pid = /: (\d+)/.exec(result.output)?.[1]
            const action = result.installed ? "Installed and launched" : "Launched"
            const held = value.wait_for_debugger
              ? "\nThe app is held before its first instruction waiting for a debugger. " +
                "Call ios_debugger attach now (no arguments needed). " +
                "If no debugger attaches within 90 seconds, the app is terminated."
              : ""
            return text(
              `${action} ${result.bundleID}${pid ? ` (pid ${pid})` : ""}.` +
                `${result.output ? `\n${result.output}` : ""}${held}`,
            )
          })

        case "install":
          return run(async () => {
            if (!value.path) throw new Error("install needs an absolute app path.")
            const output = await manager.install(value.path)
            return text(`Installed ${value.path}.${output ? `\n${output}` : ""}`)
          })

        case "logs":
        case "read":
          return run(async () => {
            const output = await manager.logs({
              ...(value.bundleID || value.bundle_id
                ? { bundleID: value.bundleID ?? value.bundle_id }
                : {}),
              ...(value.tail === undefined ? {} : { tail: value.tail }),
              ...(value.since ? { since: value.since } : {}),
              ...(value.level ? { level: value.level } : {}),
              ...(value.filter ? { filter: value.filter } : {}),
            })
            return text(output)
          })

        case "crash_report":
          return run(async () => {
            const result = await manager.crashReport({
              ...(value.bundleID || value.bundle_id
                ? { bundleID: value.bundleID ?? value.bundle_id }
                : {}),
            })
            return text(result.text)
          })

        case "build":
          return run(async () => {
            if (!value.projectPath && !value.workspacePath) {
              throw new Error("build needs exactly one of projectPath or workspacePath.")
            }
            if (!value.scheme) throw new Error("build needs a scheme.")
            const id = await manager.startBuild({
              ...(value.projectPath ? { projectPath: value.projectPath } : {}),
              ...(value.workspacePath ? { workspacePath: value.workspacePath } : {}),
              scheme: value.scheme,
              ...(value.configuration ? { configuration: value.configuration } : {}),
              ...(value.device || value.udid
                ? { device: value.device ?? value.udid }
                : {}),
            })
            return text(
              `Started build ${id} for ${value.scheme}. ` +
                `Call build_status with build_id "${id}" for progress, errors, and the built .app path.`,
            )
          })

        case "build_status":
          return run(async () => {
            if (!value.build_id) throw new Error("build_status needs a build_id.")
            const record = await manager.buildStatus(value.build_id, 20_000)
            if (!record) {
              throw new Error(`No build with id ${value.build_id}. Call build first.`)
            }
            const errors = record.errors.length
              ? `\nErrors:\n${record.errors.map((error) => `  - ${error}`).join("\n")}`
              : ""
            const output = record.output
              ? `\n${record.output.split("\n").slice(-30).join("\n")}`
              : ""
            if (record.status === "running") {
              return text(
                `Build ${record.id} (${record.scheme}) is still running after ${Math.round(
                  (Date.now() - record.startedAt) / 1000,
                )}s.${errors}${output}`,
              )
            }
            const seconds = ((record.durationMs ?? 0) / 1000).toFixed(1)
            if (record.status === "failed") {
              return text(
                `Build ${record.id} (${record.scheme}) failed after ${seconds}s.` +
                  `${record.exitCode === undefined ? "" : ` Exit ${record.exitCode}.`}` +
                  `${errors}${output}`,
              )
            }
            return text(
              `Build ${record.id} (${record.scheme}) succeeded in ${seconds}s.\n` +
                `App: ${record.appPath ?? "unknown"}` +
                `${record.bundleID ? `\nBundle: ${record.bundleID}` : ""}` +
                `${errors}${output}`,
            )
          })

        default:
          throw new Error(`Unknown iOS Simulator action: ${String(action)}`)
      }
    },
  }
}
