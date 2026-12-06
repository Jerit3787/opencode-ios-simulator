import type { JsonSchema } from "effect"
import { ANDROID_KEYCODES, parseAndroidKey } from "./android/keys"
import { isNamedKey, namedKeys, type NamedKey } from "./keys"
import type { SimulatorManager } from "./manager"
import { resolveManager, type ManagerSource } from "./manager-source"
import { withReadScreen } from "./read-screen"

const actions = [
  "status",
  "list",
  "attach",
  "detach",
  "boot",
  "shutdown",
  "restart",
  "rename_avd",
  "wipe_avd",
  "delete_avd",
  "screenshot",
  "tap",
  "swipe",
  "type",
  "text",
  "button",
  "key",
  "rotate",
  "describe",
  "inspect",
  "logs",
  "read",
  "crash_report",
  "open_url",
  "launch",
  "install",
  "setup",
  "list_system_images",
  "list_device_profiles",
  "create_avd",
  "press_key",
  "set_appearance",
  "appearance",
  "set_keyboard",
  "airplane_mode",
  "touch_path",
  "touch2_path",
  "set_clipboard",
  "clipboard",
  "previews_page",
] as const

type Action = (typeof actions)[number]

type Input = {
  action: Action
  id?: string
  confirm?: boolean
  boot?: boolean
  x?: number
  y?: number
  unit?: "points" | "percent"
  startX?: number
  startY?: number
  endX?: number
  endY?: number
  duration?: number
  text?: string
  button?: "home" | "back" | "recents"
  key?: string
  keycode?: number
  count?: number
  state?: string
  points?: Array<{ x: number; y: number; dt_ms?: number }>
  points2?: Array<{ x1: number; y1: number; x2: number; y2: number; dt_ms?: number }>
  app_path?: string
  read_screen?: boolean
  direction?: "left" | "right"
  mode?: "agent" | "tree"
  ref?: string
  url?: string
  packageName?: string
  bundleID?: string
  bundle_id?: string
  tail?: number
  since?: string
  level?: "debug" | "info" | "default" | "error" | "fault"
  filter?: string
  path?: string
  name?: string
  image?: string
  device?: string
  sdcard?: string
}

const input: JsonSchema.JsonSchema = {
  type: "object",
  properties: {
    action: {
      type: "string",
      enum: actions,
      description: "The Android emulator operation to run.",
    },
    id: {
      type: "string",
      description:
        "AVD name. Omit to use the attached emulator, the first running AVD, or the first AVD.",
    },
    boot: {
      type: "boolean",
      description: "Boot the AVD if it is stopped. Defaults to true.",
    },
    confirm: {
      type: "boolean",
      description:
        "For delete_avd: must be true. It removes the AVD and everything on it from this Mac.",
    },
    x: {
      type: "number",
      description: "Tap X. Display pixels by default; 0..1 with unit=percent.",
    },
    y: {
      type: "number",
      description: "Tap Y. Display pixels by default; 0..1 with unit=percent.",
    },
    unit: {
      type: "string",
      enum: ["points", "percent"],
      description: "Coordinate unit for tap and swipe. Defaults to points.",
    },
    startX: { type: "number", description: "Swipe start X." },
    startY: { type: "number", description: "Swipe start Y." },
    endX: { type: "number", description: "Swipe end X." },
    endY: { type: "number", description: "Swipe end Y." },
    duration: { type: "number", description: "Swipe duration in seconds." },
    text: { type: "string", description: "Text to type into the focused field." },
    button: {
      type: "string",
      enum: ["home", "back", "recents"],
      description: "Android navigation button.",
    },
    key: {
      type: "string",
      enum: Object.keys(ANDROID_KEYCODES),
      description:
        "Named Android key for action=key, e.g. enter, tab, escape, backspace, delete, arrows, media keys.",
    },
    keycode: {
      type: "integer",
      minimum: 1,
      maximum: 999,
      description:
        "Raw Android keycode for action=key when no named key fits.",
    },
    count: {
      type: "number",
      description: "For press_key: how many times to press it, 1 to 20 (default 1).",
    },
    state: {
      type: "string",
      description:
        "For set_appearance: light or dark. For set_keyboard: show or hide. For airplane_mode: on or off.",
    },
    points: {
      type: "array",
      description:
        "For touch_path: touch samples in display pixels. First is touch-down, last is touch-up. dt_ms is the delay before that sample (0-1000 ms); at most 30 seconds in all.",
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
        "For touch2_path: two-finger samples in display pixels, each with x1/y1 and x2/y2. First is touch-down, last is touch-up; at most 30 seconds in all.",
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
    app_path: {
      type: "string",
      description:
        "For previews_page: absolute path to the folder holding rendered Compose preview PNGs. Defaults to the session's previews folder.",
    },
    read_screen: {
      type: "boolean",
      description:
        "For tap, swipe, type, button and press_key: true also returns the accessibility tree after the action, waiting up to 3 s for it to stabilize.",
    },
    direction: {
      type: "string",
      enum: ["left", "right"],
      description: "Rotation direction for action=rotate. Defaults to right.",
    },
    mode: {
      type: "string",
      enum: ["agent", "tree"],
      description:
        "describe mode. agent returns compact rows with refs; tree returns every node.",
    },
    ref: {
      type: "string",
      description:
        "Tap a ref returned by describe. Refs expire when describe runs again.",
    },
    url: { type: "string", description: "URL or deep link to open." },
    packageName: {
      type: "string",
      description: "Android package name to launch, e.g. com.android.settings.",
    },
    bundleID: {
      type: "string",
      description: "For logs/read: the app's package name.",
    },
    bundle_id: {
      type: "string",
      description: "Alias for bundleID.",
    },
    tail: {
      type: "number",
      description: "For logs/read: how many of the newest entries to return (default 100, max 1000).",
    },
    since: {
      type: "string",
      description: "For logs/read: ISO timestamp; only entries after it are returned.",
    },
    level: {
      type: "string",
      enum: ["debug", "info", "default", "error", "fault"],
      description: "For logs/read: minimum log level. Defaults to info.",
    },
    filter: {
      type: "string",
      description: "For logs/read: case-insensitive substring match on tag or message.",
    },
    path: {
      type: "string",
      description: "Absolute path to an APK to install.",
    },
    name: {
      type: "string",
      description: "For create_avd: the new AVD name.",
    },
    image: {
      type: "string",
      description:
        "For create_avd: an installed system image id, e.g. system-images;android-37.0;google_apis_playstore;arm64-v8a.",
    },
    device: {
      type: "string",
      description:
        "For create_avd: a device profile id from list_device_profiles, e.g. pixel_7.",
    },
    sdcard: {
      type: "string",
      description: "For create_avd: optional SD card size, e.g. 512M.",
    },
  },
  required: ["action"],
  additionalProperties: false,
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] }
}

function requireAndroid(manager: SimulatorManager): void {
  const state = manager.state()
  if (state.kind === "ios") {
    throw new Error("The iOS simulator is attached. Use ios_simulator.")
  }
  if (state.kind !== "android" || !state.attached) {
    throw new Error("Attach an Android emulator first.")
  }
}

function describeState(manager: SimulatorManager): string {
  const state = manager.state()
  if (state.kind === "ios") {
    return "The iOS simulator is attached. Use ios_simulator for iOS actions."
  }
  const tools = state.android
    ? `adb ${state.android.adb ? "installed" : "missing"}, emulator ${
        state.android.emulator ? "installed" : "missing"
      }${state.android.error ? ` — ${state.android.error}` : ""}`
    : "Android tools haven't been checked."

  if (!state.attached || state.kind !== "android") {
    return `No Android emulator attached. ${tools}\nUse action "attach" with an AVD name, or "list" to see what is available.`
  }

  const display = state.display
  const screen = display
    ? `${display.width}×${display.height} display px @${display.scale}x (${display.orientation})`
    : "display unknown"

  return [
    `${state.attached.name} (${state.attached.runtime}) — ${
      state.attached.booted ? "running" : state.attached.state
    }`,
    `AVD: ${state.attached.id}${state.attached.serial ? ` (${state.attached.serial})` : ""}`,
    `Screen: ${screen}`,
    `Video: ${state.android?.video ?? "unknown"}`,
    tools,
    state.busy ? `Busy: ${state.action ?? "working"}` : "Idle",
  ].join("\n")
}

function describeDevices(
  devices: Awaited<ReturnType<SimulatorManager["list"]>>,
): string {
  if (devices.length === 0) {
    return "No Android emulators are available. Create one with android_emulator action create_avd, or in Android Studio."
  }
  return devices
    .map(
      (device) =>
        `${device.booted ? "●" : "○"} ${device.name} — ${
          device.runtime
        } — ${device.state}${device.serial ? `\n  ${device.serial}` : ""}`,
    )
    .join("\n")
}

async function describeSetup(manager: SimulatorManager): Promise<string> {
  const state = manager.state()
  const avds = await manager.list("android").catch(() => [])
  let images: string[] = []
  let imageError: string | undefined
  try {
    images = await manager.androidSystemImages()
  } catch (error) {
    imageError = error instanceof Error ? error.message : String(error)
  }
  let profiles: Array<{ id: string; name: string }> = []
  try {
    profiles = await manager.androidDeviceProfiles()
  } catch {
    // Setup still lists what is available when avdmanager is missing.
  }
  const status = state.android
    ? `gRPC ${state.android.gRPC ? "ready" : "not ready"}${state.android.phase ? `, phase ${state.android.phase}` : ""}`
    : "Android tools are not initialized."
  const imageLines = imageError
    ? `  (unavailable: ${imageError})`
    : images.length > 0
      ? images.map((image) => `  ${image}`).join("\n")
      : "  (none — install one with sdkmanager)"
  const avdLines =
    avds.length > 0
      ? avds.map((avd) => `  ${avd.name}${avd.runtime ? ` — ${avd.runtime}` : ""}`).join("\n")
      : "  (none)"
  return [
    "Android setup",
    status,
    "Installed system images:",
    imageLines,
    "AVDs:",
    avdLines,
    `Device profiles: ${profiles.length}`,
    'Install an image: sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"',
    'Create an AVD: android_emulator { action: "create_avd", name: "pixel7_work", image: "system-images;android-37.0;google_apis_playstore;arm64-v8a", device: "pixel_7" }',
  ].join("\n")
}

function requirePressKey(value: string | undefined): NamedKey {
  if (!value) {
    throw new Error(`press_key needs key, one of: ${namedKeys.join(", ")}.`)
  }
  if (!isNamedKey(value)) {
    throw new Error(`press_key needs key, one of: ${namedKeys.join(", ")}.`)
  }
  return value
}

function requireTouchPoints2(
  values: Array<{
    x1: number
    y1: number
    x2: number
    y2: number
    dt_ms?: number
  }> | undefined,
): Array<{
  x1: number
  y1: number
  x2: number
  y2: number
  dt_ms?: number
}> {
  if (!values || values.length < 2) {
    throw new Error("touch2_path needs at least two samples.")
  }
  if (values.length > 256) {
    throw new Error("touch2_path takes at most 256 samples.")
  }
  let total = 0
  for (const value of values) {
    if (
      !Number.isFinite(value.x1) ||
      !Number.isFinite(value.y1) ||
      !Number.isFinite(value.x2) ||
      !Number.isFinite(value.y2)
    ) {
      throw new Error("touch2_path samples must use finite coordinates.")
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

function requireTouchPoints(
  values: Array<{ x: number; y: number; dt_ms?: number }> | undefined,
): Array<{ x: number; y: number; dt_ms?: number }> {
  if (!values || values.length < 2) {
    throw new Error("touch_path needs at least two samples.")
  }
  if (values.length > 256) {
    throw new Error("touch_path takes at most 256 samples.")
  }
  let total = 0
  for (const value of values) {
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) {
      throw new Error("touch_path samples must use finite coordinates.")
    }
    const delay = value.dt_ms ?? 0
    if (delay < 0 || delay > 1000) {
      throw new Error("touch_path dt_ms must be between 0 and 1000.")
    }
    total += delay
  }
  if (total > 30_000) {
    throw new Error("touch_path is limited to 30 seconds in all.")
  }
  return values
}

export function androidTool(source: ManagerSource) {
  return {
    name: "android_emulator",
    description:
      "Control an Android emulator on this Mac and verify Android app changes. You and the user share one attached device, so re-read the screen after acting instead of assuming the previous state. " +
      "Typical loop: status → attach → launch or install → screenshot → tap/swipe/type → screenshot. " +
      "Use setup, list_system_images, list_device_profiles and create_avd to inspect or add AVDs; restart reboots the selected AVD, rename_avd renames it, wipe_avd resets its data after confirm: true, and delete_avd removes it after confirm: true. " +
      "Coordinates are display pixels unless unit is \"percent\" (0..1). " +
      "press_key sends named keys and edit commands, set_appearance/set_keyboard control device state, airplane_mode toggles offline testing, and touch_path/touch2_path drive sampled drags. " +
      "describe (or inspect) returns accessibility rows and refs; logs/read return logcat filtered by level and text, defaulting to the launched app; crash_report extracts the newest fatal-exception block. " +
      "Also supports screenshots, typing, Home/Back/Recents, rotation, clipboard, open_url, launch, install, previews_page, and MP4 recording via start/stop on the pane. " +
      "Actions are serialized with the user's taps in the Simulator pane.",
    input,
    options: { codemode: false },
    execute: async (raw: unknown, context: { sessionID: string }) => {
      const value = raw as Input
      const sessionID = String(context.sessionID)
      const manager = await resolveManager(source, sessionID)
      const action = value.action
      const run = <T>(fn: () => Promise<T>) => manager.agent(sessionID, action, fn)

      switch (action) {
        case "status":
          return run(async () => text(describeState(manager)))

        case "list":
          return run(async () => text(describeDevices(await manager.list("android"))))

        case "attach":
          return run(async () => {
            await manager.attach({
              kind: "android",
              id: value.id,
              boot: value.boot,
            })
            return text(describeState(manager))
          })

        case "boot":
          return run(async () => {
            await manager.attach({
              kind: "android",
              id: value.id,
              boot: true,
            })
            return text(describeState(manager))
          })

        case "detach":
          return run(async () => {
            requireAndroid(manager)
            await manager.detach()
            return text("Detached the Android emulator. It keeps running.")
          })

        case "shutdown":
          return run(async () => {
            await manager.shutdown({ kind: "android", id: value.id })
            return text("Shut down the Android emulator.")
          })

        case "restart":
          return run(async () => {
            requireAndroid(manager)
            await manager.restart({ kind: "android", id: value.id })
            return text(describeState(manager))
          })

        case "rename_avd":
          return run(async () => {
            requireAndroid(manager)
            if (!value.id) throw new Error("rename_avd needs id (the current AVD name).")
            if (!value.name) throw new Error("rename_avd needs name (the new AVD name).")
            await manager.renameAndroidAvd(value.id, value.name)
            return text(`Renamed AVD ${value.id} to ${value.name}.`)
          })

        case "wipe_avd":
          return run(async () => {
            requireAndroid(manager)
            if (!value.id) throw new Error("wipe_avd needs id (the AVD name).")
            if (value.confirm !== true) {
              throw new Error(
                "wipe_avd needs confirm: true; it deletes every app, file and setting on the AVD.",
              )
            }
            await manager.wipeAndroidAvd(value.id)
            return text(`Wiped AVD ${value.id}. It is shut down.`)
          })

        case "delete_avd":
          return run(async () => {
            requireAndroid(manager)
            if (!value.id) throw new Error("delete_avd needs id (the AVD name).")
            if (value.confirm !== true) {
              throw new Error(
                "delete_avd needs confirm: true; it removes the AVD and everything on it.",
              )
            }
            await manager.deleteAndroidAvd(value.id)
            return text(`Deleted AVD ${value.id}.`)
          })

        case "screenshot":
          return run(async () => {
            requireAndroid(manager)
            const shot = await manager.captureForTool()
            const state = manager.state()
            const device = state.attached?.name ?? "Android emulator"
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Screenshot of ${device}. ${shot.pixelWidth}×${shot.pixelHeight} px, ${shot.width}×${shot.height} display px @${shot.scale}x. Coordinates for tap/swipe are display pixels unless unit is "percent".`,
                },
                {
                  type: "file" as const,
                  uri: `data:image/png;base64,${shot.png}`,
                  mime: "image/png",
                  name: "android-emulator.png",
                },
              ],
            }
          })

        case "describe":
        case "inspect":
          return run(async () => {
            requireAndroid(manager)
            return text(await manager.describe(value.mode !== "tree"))
          })

        case "tap":
          return run(async () => {
            requireAndroid(manager)
            if (value.ref) {
              await manager.tapTarget({ ref: value.ref })
              return text(
                await withReadScreen(
                  manager,
                  `Tapped ref ${value.ref}. Take a screenshot or describe the screen to verify the result.`,
                  value.read_screen,
                ),
              )
            }
            if (value.x === undefined || value.y === undefined) {
              throw new Error("tap needs x and y, or a ref.")
            }
            await manager.tap(value.x, value.y, value.unit)
            return text(
              await withReadScreen(
                manager,
                `Tapped (${value.x}, ${value.y}) ${value.unit ?? "display px"}. Take a screenshot to verify the result.`,
                value.read_screen,
              ),
            )
          })

        case "swipe":
          return run(async () => {
            requireAndroid(manager)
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
            requireAndroid(manager)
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
            requireAndroid(manager)
            if (!value.button) throw new Error("button needs home, back, or recents.")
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
            requireAndroid(manager)
            const code = parseAndroidKey({
              key: value.key,
              keycode: value.keycode,
            })
            await manager.key(code)
            return text(
              value.key
                ? `Pressed ${value.key}.`
                : `Pressed keycode ${code}.`,
            )
          })

        case "press_key":
          return run(async () => {
            requireAndroid(manager)
            const key = requirePressKey(value.key)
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

        case "set_appearance":
          return run(async () => {
            requireAndroid(manager)
            if (value.state !== "light" && value.state !== "dark") {
              throw new Error("set_appearance needs state light or dark.")
            }
            await manager.setAppearance(value.state)
            return text(`Set the emulator appearance to ${value.state}.`)
          })

        case "appearance":
          return run(async () => {
            requireAndroid(manager)
            const appearance = await manager.appearance()
            return text(
              appearance === "unknown"
                ? "The emulator didn't report its appearance."
                : `The emulator is in ${appearance} mode.`,
            )
          })

        case "set_keyboard":
          return run(async () => {
            requireAndroid(manager)
            if (value.state !== "show" && value.state !== "hide") {
              throw new Error("set_keyboard needs state show or hide.")
            }
            await manager.setSoftwareKeyboard(value.state === "show")
            return text(
              value.state === "show"
                ? "The on-screen keyboard will show when a text field has focus."
                : "The on-screen keyboard will stay hidden.",
            )
          })

        case "airplane_mode":
          return run(async () => {
            requireAndroid(manager)
            if (value.state !== "on" && value.state !== "off") {
              throw new Error("airplane_mode needs state on or off.")
            }
            await manager.airplaneMode(value.state === "on")
            return text(
              `Airplane mode is ${value.state}. ` +
                (value.state === "on"
                  ? "The emulator can't reach the internet or 10.0.2.2 until you turn it off."
                  : "The emulator can reach the network again."),
            )
          })

        case "touch_path":
          return run(async () => {
            requireAndroid(manager)
            const points = requireTouchPoints(value.points)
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
            requireAndroid(manager)
            const points = requireTouchPoints2(value.points2)
            await manager.touch2Path(
              points.map((point) => ({
                x1: point.x1,
                y1: point.y1,
                x2: point.x2,
                y2: point.y2,
                ...(point.dt_ms === undefined ? {} : { dtMs: point.dt_ms }),
              })),
              value.unit,
            )
            return text(
              `Two-finger touch through ${points.length} samples. Take a screenshot to verify the result.`,
            )
          })

        case "set_clipboard":
          return run(async () => {
            requireAndroid(manager)
            if (value.text === undefined) {
              throw new Error("set_clipboard needs text.")
            }
            if (value.text.length > 4096) {
              throw new Error("set_clipboard takes at most 4096 characters.")
            }
            await manager.setDeviceClipboard(value.text)
            return text(`Put ${value.text.length} characters on the emulator clipboard.`)
          })

        case "clipboard":
          return run(async () => {
            requireAndroid(manager)
            const contents = await manager.deviceClipboard()
            return text(
              contents === "" ? "The emulator clipboard is empty." : contents,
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
                `No Compose preview PNGs were found in ${result.folder}. ` +
                  "Render the @Preview functions with Google's Android CLI or Android Studio, put the PNGs in that folder, then call previews_page again.",
              )
            }
            return text(
              `Wrote a preview page for ${result.count} render${result.count === 1 ? "" : "s"}: ${result.path}. ` +
                `Source folder: ${result.folder}.`,
            )
          })

        case "rotate":
          return run(async () => {
            requireAndroid(manager)
            await manager.rotate(value.direction)
            const display = manager.state().display
            return text(
              `Rotated ${value.direction ?? "right"}. Screen is now ${
                display?.width ?? "?"
              }×${display?.height ?? "?"} px (${
                display?.orientation ?? "unknown"
              }).`,
            )
          })

        case "open_url":
          return run(async () => {
            requireAndroid(manager)
            if (!value.url) throw new Error("open_url needs a url.")
            await manager.openUrl(value.url)
            return text(`Opened ${value.url}.`)
          })

        case "launch":
          return run(async () => {
            requireAndroid(manager)
            if (!value.packageName) throw new Error("launch needs a packageName.")
            await manager.launch(value.packageName)
            return text(`Launched ${value.packageName}.`)
          })

        case "install":
          return run(async () => {
            requireAndroid(manager)
            if (!value.path) throw new Error("install needs an absolute APK path.")
            await manager.install(value.path)
            return text(`Installed ${value.path}.`)
          })

        case "logs":
        case "read":
          return run(async () => {
            requireAndroid(manager)
            return text(
              await manager.logs({
                ...(value.bundleID || value.bundle_id
                  ? { bundleID: value.bundleID ?? value.bundle_id }
                  : {}),
                ...(value.tail === undefined ? {} : { tail: value.tail }),
                ...(value.since === undefined ? {} : { since: value.since }),
                ...(value.level === undefined ? {} : { level: value.level }),
                ...(value.filter === undefined ? {} : { filter: value.filter }),
              }),
            )
          })

        case "crash_report":
          return run(async () => {
            requireAndroid(manager)
            const result = await manager.crashReport({
              ...(value.bundleID || value.bundle_id
                ? { bundleID: value.bundleID ?? value.bundle_id }
                : {}),
            })
            return text(result.text)
          })

        case "setup":
          return run(async () => text(await describeSetup(manager)))

        case "list_system_images":
          return run(async () => {
            const images = await manager.androidSystemImages()
            return text(
              images.length > 0
                ? `Installed system images:\n${images.map((image) => `  ${image}`).join("\n")}`
                : 'No system images are installed. Run: sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"',
            )
          })

        case "list_device_profiles":
          return run(async () => {
            const profiles = await manager.androidDeviceProfiles()
            return text(
              profiles.length > 0
                ? profiles.map((profile) => `${profile.id} — ${profile.name}`).join("\n")
                : "No device profiles were returned by avdmanager.",
            )
          })

        case "create_avd":
          return run(async () => {
            if (!value.name) throw new Error("create_avd needs a name.")
            if (!value.image) throw new Error("create_avd needs an installed system image id.")
            if (!value.device) throw new Error("create_avd needs a device profile id.")
            const avd = await manager.createAndroidAvd({
              name: value.name,
              image: value.image,
              device: value.device,
              ...(value.sdcard ? { sdcard: value.sdcard } : {}),
            })
            return text(
              `Created AVD ${avd.name}${avd.runtime ? ` (${avd.runtime})` : ""}. ` +
                "It is listed as stopped; attach it with action \"attach\".",
            )
          })

        default:
          throw new Error(`Unknown Android emulator action: ${String(action)}`)
      }
    },
  }
}
