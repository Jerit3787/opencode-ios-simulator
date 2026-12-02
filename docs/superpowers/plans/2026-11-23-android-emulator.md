# Android Emulator Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a token-authenticated Android emulator backend to the existing Simulator pane: live PNG mirroring, direct touch input, screenshots, AVD lifecycle, a platform-aware UI, and an `android_emulator` agent tool.

**Architecture:** Keep `SimulatorManager` as the facade and add `AndroidManager` behind it over a narrow `AndroidBackend` seam. A dependency-free gRPC-over-HTTP/2 client talks to the emulator's `EmulatorController`; a localhost PNG frame server feeds a canvas player; the existing coalesced `TouchStream` drives gRPC input.

**Tech Stack:** TypeScript, Effect Schema, SolidJS GUI plugin API, Node `http2`/`http`/`net`/`child_process`, Vitest, Android emulator gRPC, adb.

**Spec:** `docs/superpowers/specs/2026-11-23-android-emulator-design.md`

## Global Constraints

- Emulator only; no physical Android devices.
- One attached device total, iOS or Android.
- Android gRPC must use `-grpc-use-token`; never launch with bare `-grpc`.
- Frames are PNG over gRPC; default width 540, presets 360/540/720/1080.
- No Android recording, rotation, accessibility describe, keyboard/HID keys, or scrcpy in v1.
- `ios_simulator` stays iOS-scoped; `android_emulator` is Android-scoped.
- Device identity is `id` + `kind`; `udid` (iOS) and `serial` (Android) are optional aliases.
- `androidWidth` joins the existing `StreamSettings` object; exact-object tests are updated.
- `SHARED_VERSION` is bumped when the state shape changes.
- Keep every `--v2-*` token used by `src/styles.ts` defined by the OpenCode GUI (`src/styles.test.ts` guards this).
- This checkout is not a git repository; skip commit steps and use each task's verification checkpoint.
- macOS SDK paths first: `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `~/Library/Android/sdk`.

## Review Focus

1. An AVD already running without gRPC must produce a clear attach error, not get killed or attached insecurely. Pinned by the runtime attach tests and the manual lifecycle check.
2. Boot cancel and shutdown must not leave a queued action or a pane-launched emulator behind. Pinned by the cancel-boot manager test and the runtime abort test.
3. A missing/invalid discovery token or file must fail closed. Pinned by discovery validation, gRPC auth, and frame-server token tests.
4. The combined facade must not change iOS list/attach/touch/settings behavior. Pinned by the existing iOS suite plus the facade branch tests.
5. Frame or input stream failure must keep the last frame, reopen input on the next touch, and never block touch on video. Pinned by the manager input-recovery test and the Android player fallback.

---

## File Structure

New:
- `src/android/types.ts` — Android types, `AndroidBackend` seam, stream interface.
- `src/android/proto.ts` — protobuf fields, screenshot/touch messages, PNG `Image` parser, gRPC frame reader.
- `src/android/discovery.ts` — running-emulator `.ini` parsing, validation, and directory lookup.
- `src/android/adb.ts` — SDK lookup, AVD/adb parsers, command wrappers.
- `src/android/grpc.ts` — `EmulatorClient` over `node:http2`.
- `src/android/stream.ts` — token-gated PNG frame server.
- `src/android/manager.ts` — Android lifecycle, state, frame source, input, actions.
- `src/android/runtime.ts` — real backend: launch, boot, discovery, client, stream, adb actions.
- `src/android-view.tsx` — canvas player for the PNG stream.
- `src/android-tool.ts` — `android_emulator` agent tool.
- Tests beside each pure module; `src/manager-android.test.ts`; `src/android-tool.test.ts`.

Modified:
- `src/settings.ts`, `src/settings.test.ts` — `androidWidth`.
- `src/rpc.ts` — device identity, Android state, attach/boot/shutdown/cancelBoot, width, button names.
- `src/manager.ts`, `src/manager.test.ts` — facade platform branches and settings.
- `src/index.ts` — runtime construction, tool registration, `SHARED_VERSION`.
- `src/tool.ts` — iOS scoping and device identity.
- `src/panel.tsx`, `src/gui.tsx`, `src/styles.ts` — platform-aware pane.
- `src/settings-page.tsx` — Android streaming section.
- `README.md` — Android setup and limitations.

---

### Task 1: Android width setting

**Files:**
- Modify: `src/settings.ts`
- Modify: `src/rpc.ts` (`StreamSettingsSchema`, `StreamSettingsPatchSchema` only)
- Modify: `src/manager.ts` (`setSettings`, `state().settings` only)
- Test: `src/settings.test.ts`, `src/manager.test.ts`

**Interfaces:**
- Consumes: existing `StreamSettings`, `normalizeStreamSettings`, `SimulatorManager.setSettings`.
- Produces:
  - `StreamSettings = { scale: number; bitrate: number; androidWidth: number }`
  - `DEFAULT_STREAM_SETTINGS.androidWidth === 540`
  - `MIN_ANDROID_WIDTH = 360`, `MAX_ANDROID_WIDTH = 1080`
  - `ANDROID_WIDTH_PRESETS = [360, 540, 720, 1080] as const`
  - `androidWidthOptionsFor(current: number): number[]`
  - `SimulatorManager.setSettings(scale?: number, bitrate?: number, androidWidth?: number): Promise<SimulatorState>`

- [ ] **Step 1: Write the failing settings tests**

Add to `src/settings.test.ts`:

```ts
it("normalizes the Android width", () => {
  expect(normalizeStreamSettings({ androidWidth: 720 }).androidWidth).toBe(720)
  expect(normalizeStreamSettings({ androidWidth: 100 }).androidWidth).toBe(360)
  expect(normalizeStreamSettings({ androidWidth: 5000 }).androidWidth).toBe(1080)
  expect(normalizeStreamSettings({ androidWidth: "nope" }).androidWidth).toBe(540)
})

it("offers Android width presets and keeps an off-preset current value", () => {
  expect(androidWidthOptionsFor(540)).toEqual([360, 540, 720, 1080])
  expect(androidWidthOptionsFor(600)).toEqual([360, 540, 600, 720, 1080])
})
```

Update every exact `{ scale, bitrate }` assertion in `src/settings.test.ts` and `src/manager.test.ts` to include `androidWidth: 540`. Add to `src/manager.test.ts`:

```ts
it("persists and applies the Android width", async () => {
  const saved: StreamSettings[] = []
  const manager = new SimulatorManager({
    saveSettings: async (value) => { saved.push(value) },
  })
  const state = await manager.setSettings(undefined, undefined, 720)
  expect(state.settings.androidWidth).toBe(720)
  expect(saved[0]).toEqual({ scale: 0.5, bitrate: 4_000_000, androidWidth: 720 })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/settings.test.ts src/manager.test.ts`
Expected: FAIL because `androidWidth` and `androidWidthOptionsFor` do not exist.

- [ ] **Step 3: Implement the setting**

Extend `StreamSettings`, defaults, bounds, presets, `normalizeStreamSettings` (round and clamp the width), and `androidWidthOptionsFor`. In `SimulatorManager.setSettings`, merge all three fields, persist all three, and notify. In `rpc.ts`, add `androidWidth: Schema.Number` to `StreamSettingsSchema` and `androidWidth: Schema.optional(Schema.Number)` to the patch schema.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/settings.test.ts src/manager.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck checkpoint**

Run: `npm run typecheck`
Expected: PASS. Settings-page call sites may still pass two arguments; that is fine because both new parameters are optional.

---

### Task 2: Protobuf and gRPC frame primitives

**Files:**
- Create: `src/android/types.ts` (AndroidTouch/AndroidImage only)
- Create: `src/android/proto.ts`
- Test: `src/android/proto.test.ts`

**Interfaces:**
- Produces:
  - `type AndroidTouch = { x: number; y: number; id: number; pressure: number }`
  - `type AndroidImage = { width: number; height: number; rotation: number; png: Buffer }`
  - `type AndroidInput = { send(touches: AndroidTouch[]): void; close(): void; readonly closed: boolean }`
  - `varint(value: number): number[]`
  - `fieldVarint(field: number, value: number): number[]`
  - `fieldBytes(field: number, bytes: Uint8Array): number[]`
  - `message(fields: number[][]): Buffer`
  - `parseFields(data: Buffer): Array<[number, number | Buffer]>`
  - `encodeScreenshotRequest(width: number, height: number): Buffer`
  - `encodeTouchInput(touches: AndroidTouch[]): Buffer`
  - `parseImage(data: Buffer): AndroidImage`
  - `grpcFrame(payload: Buffer): Buffer`
  - `class GrpcFrameReader { push(chunk: Buffer): Buffer[] }`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import {
  GrpcFrameReader,
  encodeScreenshotRequest,
  encodeTouchInput,
  grpcFrame,
  message,
  parseFields,
  parseImage,
} from "./proto"

const bytesField = (field: number, bytes: Buffer): number[] => [
  (field << 3) | 2, ...varint(bytes.length), ...bytes,
]
const varint = (value: number): number[] => {
  const out: number[] = []
  let n = value
  do {
    const byte = n % 128
    n = Math.floor(n / 128)
    out.push(n > 0 ? byte | 128 : byte)
  } while (n > 0)
  return out
}

describe("screenshot request", () => {
  it("asks for PNG at the requested size", () => {
    expect(parseFields(encodeScreenshotRequest(540, 1200))).toEqual([
      [1, 0], [3, 540], [4, 1200],
    ])
  })
})

describe("image parsing", () => {
  it("reads sizes, rotation, and PNG bytes", () => {
    const rotation = message([[1, 2]])
    const format = message([[3, 540], [4, 1200], [...bytesField(2, rotation)]])
    const image = message([[...bytesField(1, format)], [...bytesField(4, Buffer.from("png"))]])
    expect(parseImage(image)).toEqual({
      width: 540, height: 1200, rotation: 2, png: Buffer.from("png"),
    })
  })
})

describe("touch encoding", () => {
  it("wraps a touch event in an input event", () => {
    const fields = parseFields(encodeTouchInput([{ x: 540, y: 1040, id: 0, pressure: 1 }]))
    const touchEvent = parseFields(fields[0][1] as Buffer)
    const touch = parseFields(touchEvent[0][1] as Buffer)
    expect(fields[0][0]).toBe(2)
    expect(touch).toEqual([[1, 540], [2, 1040], [3, 0], [4, 1]])
  })
})

describe("gRPC framing", () => {
  it("splits and rejoins a frame", () => {
    const framed = grpcFrame(Buffer.from("hello"))
    const reader = new GrpcFrameReader()
    expect(reader.push(framed.subarray(0, 2))).toEqual([])
    expect(reader.push(framed.subarray(2))).toEqual([Buffer.from("hello")])
  })

  it("rejects compressed frames", () => {
    const framed = grpcFrame(Buffer.from("hello"))
    framed[0] = 1
    expect(() => new GrpcFrameReader().push(framed)).toThrow(/compress/i)
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/proto.test.ts`
Expected: FAIL because `./proto` does not exist.

- [ ] **Step 3: Implement `src/android/types.ts` and `src/android/proto.ts`**

`parseFields` decodes varints for wire type 0 and length-delimited buffers for wire type 2; throw on truncated input or unsupported wire types. `parseImage` reads the nested format width (field 3), height (field 4), rotation (format field 2, then rotation field 1), and PNG bytes (field 4). `encodeScreenshotRequest` uses format `0`, width field 3, height field 4. `encodeTouchInput` nests `InputEvent` field 2 → `TouchEvent` field 1 → repeated `Touch` fields 1–4. `GrpcFrameReader` reads a 5-byte header, rejects a non-zero compression flag, caps payloads at 64 MiB, and keeps a partial tail.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/proto.test.ts`
Expected: PASS.

---

### Task 3: Emulator discovery

**Files:**
- Modify: `src/android/types.ts` (discovery/AVD/display/status types)
- Create: `src/android/discovery.ts`
- Test: `src/android/discovery.test.ts`

**Interfaces:**
- Produces:
  - `type AndroidDiscovery = { serial: string; avd: string; grpcPort: number; token: string }`
  - `type AndroidAvd = { name: string; runtime?: string; serial?: string; state: string; booted: boolean }`
  - `type AndroidRunning = { serial: string; state: string; avd?: string }`
  - `type AndroidDisplay = { width: number; height: number; density: number }`
  - `type AndroidToolsStatus = { adb: boolean; emulator: boolean; error?: string }`
  - `parseDiscovery(text: string): AndroidDiscovery | undefined`
  - `parseWmSize(output: string): { width: number; height: number } | undefined`
  - `parseWmDensity(output: string): number | undefined`
  - `runningDiscoveryDirs(home?: string, temp?: string): string[]`
  - `findDiscovery(dirs: string[], input: { serial: string; avd?: string }): Promise<AndroidDiscovery | undefined>`

- [ ] **Step 1: Write the failing tests**

```ts
import { chmod, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  findDiscovery, parseDiscovery, parseWmDensity, parseWmSize,
} from "./discovery"

describe("discovery parsing", () => {
  it("reads a valid running emulator file", () => {
    expect(parseDiscovery(
      "port.serial=5554\navd.name=planner_phone\ngrpc.port=8556\ngrpc.token=secret\n",
    )).toEqual({ serial: "emulator-5554", avd: "planner_phone", grpcPort: 8556, token: "secret" })
  })

  it("fails closed without a token or a valid port", () => {
    expect(parseDiscovery("port.serial=5554\navd.name=x\ngrpc.port=8556\n")).toBeUndefined()
    expect(parseDiscovery("port.serial=5554\navd.name=x\ngrpc.port=0\ngrpc.token=t\n")).toBeUndefined()
  })

  it("reads the active display size and density", () => {
    expect(parseWmSize("Physical size: 1080x2400\nOverride size: 720x1600\n"))
      .toEqual({ width: 720, height: 1600 })
    expect(parseWmDensity("Physical density: 420\nOverride density: 320\n")).toBe(320)
  })
})

describe("findDiscovery", () => {
  it("matches the serial and AVD in a private file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "android-discovery-"))
    const file = join(dir, "pid_1.ini")
    await writeFile(file, "port.serial=5554\navd.name=planner_phone\ngrpc.port=8556\ngrpc.token=secret\n", { mode: 0o600 })
    expect(await findDiscovery([dir], { serial: "emulator-5554", avd: "planner_phone" }))
      .toEqual({ serial: "emulator-5554", avd: "planner_phone", grpcPort: 8556, token: "secret" })
  })

  it("rejects a group-readable file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "android-discovery-"))
    const file = join(dir, "pid_1.ini")
    await writeFile(file, "port.serial=5554\navd.name=x\ngrpc.port=8556\ngrpc.token=secret\n", { mode: 0o600 })
    await chmod(file, 0o644)
    expect(await findDiscovery([dir], { serial: "emulator-5554" })).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/discovery.test.ts`
Expected: FAIL because `./discovery` does not exist.

- [ ] **Step 3: Implement discovery**

Normalize `5554` and `emulator-5554` to `emulator-5554`. Require non-empty `avd.name` and `grpc.token`, and `grpc.port` 1–65535. `findDiscovery` reads `.ini` files newest-first, skips files larger than 64 KiB, requires the current user as owner when `process.getuid` exists, and rejects any group/other permission bits. `runningDiscoveryDirs` returns the macOS emulator cache first, then `$TMPDIR/avd/running`, then `~/.android/avd/running`. `parseWmSize` and `parseWmDensity` prefer the `Override` line because that is the active coordinate space.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/discovery.test.ts`
Expected: PASS.

---

### Task 4: adb and emulator command wrappers

**Files:**
- Create: `src/android/adb.ts`
- Test: `src/android/adb.test.ts`

**Interfaces:**
- Consumes: `AndroidAvd`, `AndroidRunning`, `AndroidDisplay`, `AndroidToolsStatus` from Task 3.
- Produces:
  - `type CommandResult = { code: number; stdout: string; stderr: string }`
  - `type CommandRunner = (command: string, args: string[], options?: { timeoutMs?: number; signal?: AbortSignal }) => Promise<CommandResult>`
  - `parseAvdList(output: string): string[]`
  - `parseAdbDevices(output: string): AndroidRunning[]`
  - `resolveSdkRoot(input?: { env?: NodeJS.ProcessEnv; home?: string; exists?: (path: string) => boolean }): string | undefined`
  - `parseAvdRuntime(config: string): string | undefined`
  - `class AndroidTools` with `static create(options?): Promise<AndroidTools>`, `status()`, `listAvds()`, `listRunning()`, `runningAvd(serial)`, `display(serial, signal?)`, `shutdown(serial)`, `install(serial, path)`, `launch(serial, packageName)`, `openUrl(serial, url)`, `typeText(serial, text)`, `button(serial, "home" | "back" | "recents")`, and readonly `adbPath`/`emulatorPath`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import { AndroidTools, parseAdbDevices, parseAvdList, parseAvdRuntime } from "./adb"

it("reads AVD names and emulator serials", () => {
  expect(parseAvdList("planner_phone\nPixel_9\n")).toEqual(["planner_phone", "Pixel_9"])
  expect(parseAdbDevices(
    "List of devices attached\nemulator-5554 device product:sdk model:sdk transport_id:7\n",
  )).toEqual([{ serial: "emulator-5554", state: "device" }])
})

it("labels an AVD from config.ini", () => {
  expect(parseAvdRuntime("target=android-36\n")).toBe("API 36")
  expect(parseAvdRuntime("image.sysdir.1=system-images/android-35/google_apis/arm64-v8a\n")).toBe("API 35")
})

it("maps buttons to Android keyevents", async () => {
  const calls: string[][] = []
  const tools = new AndroidTools({
    adb: "adb", emulator: "emulator",
    run: async (_command, args) => { calls.push(args); return { code: 0, stdout: "", stderr: "" } },
  })
  await tools.button("emulator-5554", "back")
  expect(calls[0]).toEqual(["-s", "emulator-5554", "shell", "input", "keyevent", "4"])
})

it("escapes typed text", async () => {
  const calls: string[][] = []
  const tools = new AndroidTools({
    adb: "adb", emulator: "emulator",
    run: async (_command, args) => { calls.push(args); return { code: 0, stdout: "", stderr: "" } },
  })
  await tools.typeText("emulator-5554", "hello world")
  expect(calls[0]).toEqual(["-s", "emulator-5554", "shell", "input", "text", "hello%sworld"])
})
```

Also assert `display()` runs `wm size` then `wm density`, `shutdown` runs `emu kill`, `install` runs `install -r`, `launch` runs `monkey -p <pkg> -c android.intent.category.LAUNCHER 1`, and `openUrl` runs `am start -a android.intent.action.VIEW -d <url>`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/adb.test.ts`
Expected: FAIL because `./adb` does not exist.

- [ ] **Step 3: Implement the wrappers**

Use `execFile` with argument arrays; never a shell. `resolveSdkRoot` checks `ANDROID_HOME`, `ANDROID_SDK_ROOT`, then `~/Library/Android/sdk`. `AndroidTools.create` uses `adb` and `emulator` under the SDK root, falling back to `PATH`, and reports missing tools through `status()` instead of throwing. `listAvds` reads `emulator -list-avds`, then enriches each with `parseAvdRuntime` from `~/.android/avd/<name>.avd/config.ini` and any running serial. `display()` parses `wm size`/`wm density`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/adb.test.ts`
Expected: PASS.

---

### Task 5: Emulator gRPC client

**Files:**
- Create: `src/android/grpc.ts`
- Test: `src/android/grpc.test.ts`

**Interfaces:**
- Consumes: `AndroidDiscovery`, `AndroidImage`, `AndroidTouch`, `AndroidInput` from Task 2, and proto helpers from Task 2.
- Produces:
  - `class EmulatorClient`
  - `constructor(discovery: AndroidDiscovery)`
  - `streamScreens(options: { width: number; height: number }, onFrame: (image: AndroidImage) => void, onError: (error: Error) => void): () => void`
  - `getScreenshot(options?: { width?: number; height?: number }): Promise<AndroidImage>`
  - `openInput(): AndroidInput`
  - `close(): void`

- [ ] **Step 1: Write the failing client tests**

Start a local `http2.createServer` fake. It records `authorization`, `:path`, and request frames. For `streamScreenshot`, respond with two `grpcFrame`-wrapped `Image` messages and end trailers `grpc-status: 0`. For `getScreenshot`, respond with one. For `streamInputEvent`, collect payloads until the request ends, then return trailers.

```ts
it("sends the bearer token and streams PNG frames", async () => {
  const client = new EmulatorClient({ port, token: "secret", serial: "emulator-5554", avd: "planner_phone" })
  const frames: AndroidImage[] = []
  const stop = client.streamScreens({ width: 540, height: 1200 }, (image) => frames.push(image), fail)
  await waitFor(() => frames.length === 2)
  expect(auth).toBe("Bearer secret")
  expect(frames[0]).toMatchObject({ width: 540, height: 1200, png: Buffer.from("one") })
  stop()
})

it("reads a unary screenshot", async () => {
  const image = await new EmulatorClient(discovery).getScreenshot({ width: 360, height: 800 })
  expect(image.png).toEqual(Buffer.from("shot"))
})

it("sends framed touch input", async () => {
  const input = new EmulatorClient(discovery).openInput()
  input.send([{ x: 100, y: 200, id: 0, pressure: 1 }])
  input.close()
  await waitFor(() => received.length === 1)
  expect(parseFields(received[0])[0][0]).toBe(2)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/grpc.test.ts`
Expected: FAIL because `./grpc` does not exist.

- [ ] **Step 3: Implement `EmulatorClient`**

Lazily open one `http2.connect("http://127.0.0.1:" + port)` per client. Paths use `/android.emulation.control.EmulatorController/`. Headers: `content-type: application/grpc`, `te: trailers`, and `authorization: Bearer <token>`. `streamScreens` writes one framed screenshot request, reads with `GrpcFrameReader`, parses each `Image`, and returns a stop function that closes the stream. `getScreenshot` resolves the first image or rejects on a non-zero `grpc-status` or a 15 s timeout. `openInput` keeps a `streamInputEvent` request open and writes framed `encodeTouchInput` messages; `send` marks the input closed and swallows the write error so the manager can reopen it on the next touch. Close the session on `close()`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/grpc.test.ts`
Expected: PASS.

---

### Task 6: Android PNG frame server

**Files:**
- Create: `src/android/stream.ts`
- Test: `src/android/stream.test.ts`

**Interfaces:**
- Consumes: nothing from Tasks 2–5 except Node HTTP.
- Produces:
  - `type FrameSource = { start(onFrame: (png: Buffer) => void, onError: (error: Error) => void): () => void }`
  - `class AndroidFrameStream`
  - `constructor(source: FrameSource)`
  - `listen(): Promise<void>`
  - `url(epoch: number): string`
  - `dispose(): void`

- [ ] **Step 1: Write the failing server tests**

```ts
it("serves length-prefixed PNGs and gates the token", async () => {
  let emit: ((png: Buffer) => void) | undefined
  const stream = new AndroidFrameStream({
    start: (onFrame) => { emit = onFrame; return () => undefined },
  })
  await stream.listen()
  const url = stream.url(1)
  const response = await fetch(url)
  expect(response.headers.get("access-control-allow-origin")).toBe("*")
  const reader = response.body!.getReader()
  emit!(Buffer.from("png"))
  const chunk = await reader.read()
  const bytes = Buffer.from(chunk.value!)
  expect(bytes.readUInt32BE(0)).toBe(3)
  expect(bytes.subarray(4).toString()).toBe("png")
  reader.cancel()
  expect((await fetch(url.replace(/token=[^&]+/, "token=nope"))).status).toBe(403)
  stream.dispose()
})
```

Add tests that a second client receives the same frame, that a closed client is removed without breaking the first, and that `dispose` calls the source stop and closes the server.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/stream.test.ts`
Expected: FAIL because `./stream` does not exist.

- [ ] **Step 3: Implement `AndroidFrameStream`**

Mirror the token/CORS pattern from `src/stream.ts`, bind `127.0.0.1`, route `/android-stream`, and use a random UUID token. `listen()` starts the source. Keep a `Set` of responses; write `[UInt32BE length][png]`; drop clients on close or write failure. `dispose()` stops the source, ends all responses, and closes the server. `url(epoch)` includes `token` and `e`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/stream.test.ts`
Expected: PASS.

---

### Task 7: AndroidManager over a backend seam

**Files:**
- Modify: `src/android/types.ts`
- Create: `src/android/manager.ts`
- Test: `src/android/manager.test.ts`

**Interfaces:**
- Consumes: `AndroidFrameStream`/`FrameSource`, `TouchStream`, Task 1 settings, Task 3 types.
- Produces:
  - `type AndroidSession = { avd: string; serial: string; display: AndroidDisplay; discovery: AndroidDiscovery }`
  - `type AndroidScreenshot = { png: Buffer; width: number; height: number; pixelWidth: number; pixelHeight: number; scale: number }`
  - `type AndroidPhase = "launching" | "booting" | "connecting" | "ready"`
  - `AndroidInput` from Task 2
  - `type AndroidAttachOptions = { id: string; boot: boolean; signal: AbortSignal; progress?: (phase: AndroidPhase) => void }`
  - `type AndroidStreamLike = { listen(): Promise<void>; url(epoch: number): string; dispose(): void }`
  - `interface AndroidBackend` with `status()`, `list()`, `attach(options)`, `detach(session)`, `shutdown(id?)`, `frames(session, options)`, `screenshot(session, options?)`, `input(session)`, `typeText(session, text)`, `button(session, name)`, `openUrl(session, url)`, `launch(session, packageName)`, `install(session, path)`.
  - `class AndroidManager` with `constructor(options: { backend: AndroidBackend; width?: number; onChange?: () => void; createStream?: (source: FrameSource) => AndroidStreamLike; delay?: (ms: number) => Promise<void> })`, `init()`, `state()`, `setWidth(width)`, `list()`, `attach(input: { id?: string; boot?: boolean })`, `cancelBoot()`, `detach()`, `shutdown(id?)`, `screenshot()`, `touchDown/Move/Up`, `drainTouch()`, `tap`, `swipe`, `type`, `button`, `openUrl`, `launch`, `install`, `dispose()`.
  - `AndroidState = { tools: AndroidToolsStatus; attached?: AndroidAvd; display?: AndroidDisplay; phase?: AndroidPhase; streamUrl?: string; error?: string }`

- [ ] **Step 1: Write the failing manager tests**

Use a fake backend with arrays for calls and a controllable `attach` promise. Use a fake stream:

```ts
const stream = {
  listen: async () => undefined,
  url: (epoch: number) => `http://stream?e=${epoch}`,
  dispose: () => { disposed++ },
}
```

Assert:

```ts
it("attaches, exposes the frame URL, and detaches without killing the emulator", async () => {
  const manager = new AndroidManager({ backend, width: 540 })
  await manager.init()
  const state = await manager.attach({ id: "planner_phone" })
  expect(state.attached?.name).toBe("planner_phone")
  expect(state.display).toEqual({ width: 1080, height: 2400, density: 420 })
  expect(state.streamUrl).toContain("http://stream")
  await manager.detach()
  expect(manager.state().attached).toBeUndefined()
  expect(backend.detached).toHaveLength(1)
  expect(backend.shutdowns).toHaveLength(0)
})

it("cancels a boot by aborting and rejecting with Boot cancelled", async () => {
  const manager = new AndroidManager({ backend: hangingBackend, width: 540 })
  await manager.init()
  const attaching = manager.attach({ id: "planner_phone" })
  manager.cancelBoot()
  await expect(attaching).rejects.toThrow("Boot cancelled")
})

it("maps percent touches to display pixels and lifts on release", async () => {
  const manager = new AndroidManager({ backend, width: 540 })
  await manager.init()
  await manager.attach({ id: "planner_phone" })
  await manager.touchDown(0.5, 0.25, "percent")
  await manager.touchMove(0.75, 0.5, "percent")
  await manager.touchUp(0.75, 0.5, "percent")
  await manager.drainTouch()
  expect(backend.touches).toEqual([
    { x: 540, y: 600, id: 0, pressure: 1 },
    { x: 810, y: 1200, id: 0, pressure: 1 },
    { x: 810, y: 1200, id: 0, pressure: 0 },
  ])
})

it("reopens a dead input and sends a lift before the next contact", async () => {
  // The first input throws on send; the manager must close it, open a new
  // input, and send pressure 0 at the last point.
})
```

Add tests for `setWidth` changing the stream URL, `screenshot()` using the width, `shutdown()` clearing state, app actions delegating, and `cancelBoot` before attach being a no-op.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/manager.test.ts`
Expected: FAIL because `./manager` does not exist.

- [ ] **Step 3: Implement `AndroidManager`**

- `init()` reads `backend.status()` and stores it.
- `attach` resolves the id from the AVD list, rejects unknown ids, reuses an already-attached id, creates an `AbortController`, sets `phase`, and calls `backend.attach`. On success, choose the width-proportional frame source, listen on the frame stream, set `streamUrl`, and set phase `ready`. On abort, throw `new Error("Boot cancelled")`.
- The frame source starts `backend.frames(session, { width, onFrame, onError })` and reconnects with 250 ms, 500 ms, 1 s, 2 s, then 3 s backoff until stopped. The manager keeps the stream server alive while attached.
- `cancelBoot` aborts the controller.
- `detach` closes the input, disposes the stream, calls `backend.detach`, and clears session/display/phase/stream URL.
- `shutdown` calls `backend.shutdown(id)` and clears the matching session.
- `setWidth` normalizes through the caller, restarts the frame server when attached, and changes the URL epoch.
- Touch uses a lazy `TouchStream`. `sendTouch` sends pressure 1 for down/move and 0 for up. On send failure, close and clear the input, open a new one, send a lift at the last point, and rethrow so the stream reports it.
- `tap` is down/up and drains; `swipe` is down, eight interpolated moves over `duration ?? 0.25`, up, and drains. `type`/`button`/`openUrl`/`launch`/`install` delegate to the backend.
- `dispose` aborts, closes input, disposes the stream, and calls `backend.detach` without shutting the emulator down.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/manager.test.ts`
Expected: PASS.

---

### Task 8: Real Android runtime

**Files:**
- Create: `src/android/runtime.ts`
- Test: `src/android/runtime.test.ts`

**Interfaces:**
- Consumes: `AndroidTools`, `findDiscovery`, `runningDiscoveryDirs`, `EmulatorClient`, Task 7 types.
- Produces:
  - `class AndroidRuntime implements AndroidBackend`
  - `constructor(options: { tools: AndroidTools; spawn?: typeof spawn; client?: (discovery: AndroidDiscovery) => EmulatorClient; discoveryDirs?: string[]; sleep?: (ms: number, signal?: AbortSignal) => Promise<void>; now?: () => number; findDiscovery?: typeof findDiscovery })`
  - `launchWithGpuFallback<T>(gpus: readonly string[], attempt: (gpu: string) => Promise<T>): Promise<T>` exported for testing.
  - `findFreePort(start: number, step: number): Promise<number>` exported for testing.

- [ ] **Step 1: Write the failing runtime tests**

Use a fake `AndroidTools` with `listAvds`, `listRunning`, `display`, `shutdown`, app actions; a fake `spawn` that records args and can exit; a fake discovery finder; and a fake client.

```ts
it("refuses a running AVD without gRPC discovery", async () => {
  const runtime = new AndroidRuntime({ tools: runningTools, findDiscovery: async () => undefined })
  await expect(runtime.attach({ id: "planner_phone", boot: true, signal: new AbortController().signal }))
    .rejects.toThrow(/restart this emulator from the pane/i)
  expect(spawned).toHaveLength(0)
})

it("launches with the token flag and falls back through the GPU list", async () => {
  const attempts: string[] = []
  await launchWithGpuFallback(["host", "auto", "swiftshader_indirect"], async (gpu) => {
    attempts.push(gpu)
    if (gpu !== "swiftshader_indirect") throw new Error("gpu failed")
    return "ok"
  })
  expect(attempts).toEqual(["host", "auto", "swiftshader_indirect"])
})

it("passes -grpc-use-token and never bare -grpc", async () => {
  // Spawn a stopped AVD; assert the args include ["-grpc", "<port>", "-grpc-use-token"].
})

it("kills only the process this attempt launched when aborted", async () => {
  // Start attach, abort the signal before discovery, assert kill(pid) and Boot cancelled.
})

it("waits for sys.boot_completed and respects abort", async () => {
  // Fake tools return 0, 0, 1; assert two sleeps then success.
})

it("computes a proportional frame height and delegates the screenshot", async () => {
  // session display 1080x2400; frames width 540 => client.streamScreens height 1200.
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/runtime.test.ts`
Expected: FAIL because `./runtime` does not exist.

- [ ] **Step 3: Implement `AndroidRuntime`**

- `status`/`list` delegate to `AndroidTools`, merging running serials with AVD rows.
- `attach`: validate the AVD id against `listAvds`; find a running serial; if absent and `boot === false`, throw. If absent and booting, choose an even free adb port and a free gRPC port, then try `host`, `auto`, `swiftshader_indirect` with `emulator -avd <id> -no-snapshot -no-boot-anim -no-audio -gpu <gpu> -no-window -port <adb> -grpc <grpc> -grpc-use-token`. Each attempt gets 30 s for discovery; a process exit or timeout advances to the next GPU. The total launch budget is 180 s.
- If the AVD is already running, require discovery and fail with the restart message when absent. Never kill an externally launched emulator.
- After discovery, poll `adb -s <serial> shell getprop sys.boot_completed` every 250 ms for up to 120 s. Check the abort signal before every poll; on abort, kill only the process this attempt launched and throw `Boot cancelled`.
- Read the display, create/reuse an `EmulatorClient`, and return the session.
- `frames` requests `width` and `round(width * display.height / display.width)`.
- `screenshot` uses the width and returns the PNG plus the display scale (`density / 160`).
- `input`, `detach` (client close only), `shutdown` (`adb emu kill`), and app actions delegate.
- `launchWithGpuFallback` stops on the first success and rethrows the last error when all fail. `findFreePort` binds port 0 on 127.0.0.1, reads the assigned port, closes, and aligns to the requested step.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android/runtime.test.ts`
Expected: PASS.

---

### Task 9: Facade, RPC contract, and real wiring

**Files:**
- Modify: `src/rpc.ts`
- Modify: `src/manager.ts`
- Modify: `src/index.ts`
- Test: `src/manager-android.test.ts`, `src/manager.test.ts`

**Interfaces:**
- Consumes: `AndroidManager`, `AndroidRuntime`, Task 1 settings, Task 3 types.
- Produces:
  - `type DeviceKind = "ios" | "android"`
  - `SimulatorDevice = { id: string; kind: DeviceKind; udid?: string; serial?: string; name; runtime; state; booted }`
  - `SimulatorState.kind?: DeviceKind`, `android?: { adb: boolean; emulator: boolean; gRPC: boolean; phase?: string; error?: string }`, `axe?: SimulatorAxe`
  - `SimulatorManagerOptions.android?: AndroidBackend`
  - `SimulatorManager.attach(input?: { kind?: DeviceKind; id?: string; udid?: string; boot?: boolean })`
  - `SimulatorManager.boot(input?: { kind?: DeviceKind; id?: string; udid?: string })`
  - `SimulatorManager.shutdown(input?: { kind?: DeviceKind; id?: string; udid?: string })`
  - `SimulatorManager.cancelBoot(): void`
  - `SimulatorManager.list(kind?: DeviceKind): Promise<SimulatorDevice[]>`
  - `toAndroidDevice(avd: AndroidAvd): SimulatorDevice` (exported for mapping tests)
  - RPC `cancelBoot` (empty input) and expanded attach/boot/shutdown/button inputs.

- [ ] **Step 1: Write the failing facade tests**

```ts
it("maps an attached Android AVD into the shared device shape", async () => {
  const manager = new SimulatorManager({ android: fakeAndroidBackend })
  await manager.init()
  await manager.attach({ kind: "android", id: "planner_phone" })
  const state = manager.state()
  expect(state.kind).toBe("android")
  expect(state.attached).toEqual({
    id: "planner_phone", kind: "android", serial: "emulator-5554",
    name: "planner_phone", runtime: "API 36", state: "Running", booted: true,
  })
  expect(state.display).toEqual({ width: 1080, height: 2400, scale: 2.625, orientation: "portrait" })
  expect(state.axe).toBeUndefined()
  expect(state.liveTouch).toBe(true)
  expect(state.recording).toBe(false)
})

it("filters combined devices by platform", async () => {
  // Inject a fake iOS list through the existing listDevices seam or test the
  // exported toAndroidDevice mapping directly plus the Android filter.
  expect((await manager.list("android")).every((device) => device.kind === "android")).toBe(true)
  expect((await manager.list("ios")).every((device) => device.kind === "ios")).toBe(true)
})

it("delegates Android buttons, touches, screenshots, and width changes", async () => {
  await manager.attach({ kind: "android", id: "planner_phone" })
  await manager.button("back")
  await manager.touchDown(0.5, 0.5, "percent")
  const frame = await manager.captureFrame()
  expect(frame.png).toBe("cG5n")
  await manager.setSettings(undefined, undefined, 720)
  expect(fakeAndroid.widths).toContain(720)
})

it("detaches Android without calling an iOS shutdown", async () => {
  await manager.attach({ kind: "android", id: "planner_phone" })
  await manager.detach()
  expect(manager.state().attached).toBeUndefined()
  expect(fakeAndroid.detached).toBe(1)
})
```

Also assert `cancelBoot()` calls the Android manager without enqueueing, and that `state().settings` includes `androidWidth`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/manager-android.test.ts src/manager.test.ts`
Expected: FAIL because the facade has no Android branches.

- [ ] **Step 3: Implement the contract and facade**

- In `rpc.ts`, add `DeviceKindSchema`, device `id`/`kind`/optional `udid`/`serial`, optional `axe`, `kind`, `android`, `androidWidth`, expanded button names, expanded attach/boot/shutdown inputs, and the `cancelBoot` method.
- In `manager.ts`, add `android?: AndroidBackend` to options. In `init`, create `new AndroidManager({ backend, width: settings.androidWidth, onChange: () => this.notify() })` and `await init()`. Keep iOS initialization as-is.
- Map iOS devices with `id = udid`, `kind = "ios"`, `udid`. Map Android AVDs with `id = name`, `kind = "android"`, `serial`.
- `state()` returns the Android shape when an Android session is attached: no `axe`, `liveTouch: true`, `recording: false`, display scale `density / 160`, `android` status, and the frame URL. Otherwise return the existing iOS shape plus `kind: "ios"` when attached and the Android tool status.
- `list(kind?)` combines iOS and Android and filters.
- `attach` selects the platform from `kind`, then `udid` → iOS, then an AVD-name match → Android, then the active platform, then iOS. Detach the other backend before attaching.
- `boot` delegates to `attach({ boot: true })`; `shutdown` branches by active platform; `cancelBoot` calls the Android manager directly and notifies, bypassing `run()`.
- `setSettings` persists all three fields and calls `android.setWidth` when the width changes.
- Touch and action methods branch to Android when active. `key`, `rotate`, `describe`, and recording throw a clear "not supported on Android emulators" error.
- `captureFrame`, `captureForTool`, and `saveScreenshot` branch to the Android screenshot. Write the PNG to a temp file for `saveScreenshot` and keep the Preview handoff.
- `dispose()` disposes the Android manager after the iOS resources.
- In `index.ts`, construct `AndroidRuntime` with `AndroidTools.create()` and pass it to `SimulatorManager`. Bump `SHARED_VERSION` to 14.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/manager-android.test.ts src/manager.test.ts`
Expected: PASS. Then run `npm test` to confirm the iOS suite is still green.

---

### Task 10: Android canvas and platform-aware pane

**Files:**
- Create: `src/android/frame-reader.ts`, `src/android-view.tsx`
- Test: `src/android/frame-reader.test.ts`
- Modify: `src/panel.tsx`, `src/gui.tsx`, `src/settings-page.tsx`, `src/styles.ts`

**Interfaces:**
- Consumes: Task 9 state shape and RPC.
- Produces:
  - `class PngFrameReader { push(chunk: Uint8Array): Uint8Array[] }`
  - `function AndroidStream(props: { url: string; live: boolean; onLive: (live: boolean) => void })`
  - Panel sections for iOS/Android devices, platform menus/dock, boot cancel, Android SDK notice.
  - Settings page sections `iOS streaming` and `Android streaming`, with entry ids `android-width` and `android-reset`.

- [ ] **Step 1: Write the failing frame-reader test**

```ts
it("reads length-prefixed PNGs across chunks", () => {
  const reader = new PngFrameReader()
  const frame = new Uint8Array(4 + 3)
  new DataView(frame.buffer).setUint32(0, 3)
  frame.set([1, 2, 3], 4)
  expect(reader.push(frame.subarray(0, 2))).toEqual([])
  expect(reader.push(frame.subarray(2))).toEqual([new Uint8Array([1, 2, 3])])
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android/frame-reader.test.ts`
Expected: FAIL because `./android/frame-reader` does not exist.

- [ ] **Step 3: Implement the player and pane**

- `PngFrameReader` uses a `DataView` on the accumulated buffer, caps frames at 32 MiB, and keeps a partial tail.
- `AndroidStream` fetches the URL with `cache: "no-store"`, reads with `PngFrameReader`, and keeps at most one `createImageBitmap` in flight. While decoding, replace the pending PNG with the newest. Paint the bitmap to a canvas sized to the bitmap, close the bitmap, and call `onLive(true)`. On stream error/end, reconnect with 250/500/1000/2000/3000 ms backoff. If no frame arrives for 3 s, call `onLive(false)` so the screenshot fallback can take over; keep the last canvas visible.
- In `panel.tsx`, use `attached()?.id` for the stream key and the device-change reset. Render `AndroidStream` when `state()?.kind === "android"` and the existing `LiveStream` otherwise. Use `state()?.axe?.installed`.
- Device picker: group `devices()` into `iOS Simulators` and `Android Emulators`; each row calls `attach(device.kind, device.id)`. Android rows show `Android · <runtime> · <state>`. Add a "Launch emulator…" action that opens the picker.
- Device menu: iOS keeps Home/Lock/Rotate/Shut down/Add/Refresh; Android gets Home/Back/Recents/Shut down/Launch emulator…/Refresh. Edit menu hides Record on Android. Dock: iOS keeps Home/Rotate/Screenshot/Record/Annotate; Android uses Home/Back/Recents/Screenshot/Annotate. Add Back/Recents glyphs.
- Show the Android SDK/adb notice when `state()?.android` has a missing tool; link to `https://developer.android.com/studio`.
- Boot cancel: when busy on Android, show a Cancel button in the busy overlay and in the empty booting state; it calls `client().cancelBoot({})` and refreshes state.
- `captureScreenshot` and annotate work for both platforms.
- `gui.tsx`: rename the tab, mobile title, command, and menu item to **Simulator**; add settings entries `android-width`/`android-reset`.
- `settings-page.tsx`: title **Simulator**; split the existing rows into **iOS streaming** and add **Android streaming** with width options from `androidWidthOptionsFor`; the iOS reset applies only scale/bitrate, and the Android reset applies only width.
- `styles.ts`: add picker group headings and the cancel button. Keep all `--v2-*` tokens valid (tests enforce this).

- [ ] **Step 4: Run the tests and build**

Run: `npx vitest run src/android/frame-reader.test.ts`
Expected: PASS.

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS. Then reopen the pane and confirm both platforms render in light and dark themes.

---

### Task 11: Agent tools, scoping, docs, and end-to-end check

**Files:**
- Create: `src/android-tool.ts`
- Modify: `src/tool.ts`
- Modify: `src/index.ts`
- Test: `src/android-tool.test.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 9 facade.
- Produces:
  - `simulatorTool(manager)` remains the iOS tool, scoped with `manager.list("ios")` and an active-kind guard.
  - `androidTool(manager)` with actions `status`, `list`, `attach`, `detach`, `boot`, `shutdown`, `screenshot`, `tap`, `swipe`, `type`, `button` (`home`/`back`/`recents`), `open_url`, `launch`, `install`.
  - Both registered in `index.ts`.

- [ ] **Step 1: Write the failing tool tests**

Use a fake manager whose `agent` immediately runs the callback and whose `state`/`list` return Android or iOS data.

```ts
it("iOS status redirects when Android is attached", async () => {
  const result = await simulatorTool(fakeAndroidManager).execute({ action: "status" }, { sessionID: "s1" })
  expect(result.content[0].text).toContain("android_emulator")
})

it("iOS list only asks for iOS devices", async () => {
  await simulatorTool(fakeAndroidManager).execute({ action: "list" }, { sessionID: "s1" })
  expect(fakeAndroidManager.listKinds).toEqual(["ios"])
})

it("iOS actions reject an Android attachment", async () => {
  await expect(simulatorTool(fakeAndroidManager).execute({ action: "tap", x: 1, y: 1 }, { sessionID: "s1" }))
    .rejects.toThrow(/use android_emulator/i)
})

it("Android attach passes the AVD id and kind", async () => {
  await androidTool(fakeManager).execute({ action: "attach", id: "planner_phone" }, { sessionID: "s1" })
  expect(fakeManager.attachCalls).toEqual([{ kind: "android", id: "planner_phone", boot: undefined }])
})

it("Android screenshots return the PNG plus pixel and density sizes", async () => {
  const result = await androidTool(fakeManager).execute({ action: "screenshot" }, { sessionID: "s1" })
  expect(result.content[1]).toMatchObject({ type: "file", mime: "image/png" })
  expect(result.content[0].text).toContain("1080×2400")
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android-tool.test.ts`
Expected: FAIL because `./android-tool` does not exist.

- [ ] **Step 3: Implement the tools and docs**

- `androidTool`: coordinates are display pixels unless `unit: "percent"`. `attach` passes `{ kind: "android", id: value.id, boot: value.boot }`; `boot` is an alias for attach; `shutdown` passes `{ kind: "android", id: value.id }`. `launch` uses `packageName`, `install` uses `path`. The description names the v1 limits: no describe/key/rotate/recording.
- `simulatorTool`: status redirects when `state().kind === "android"`; list calls `manager.list("ios")`; every action except list/status checks the active kind and throws "The Android emulator is attached. Use android_emulator." Attach/boot/shutdown pass `kind: "ios"`. Status uses `state.attached.udid ?? state.attached.id`.
- Register both tools in `index.ts`.
- Update `README.md` with Android SDK setup, the `-grpc-use-token` requirement, one-device behavior, PNG frame limits, and v1 non-goals.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/android-tool.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification and manual end-to-end**

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS.

Manual check with the existing `planner_phone` AVD:
1. Start the emulator from the pane (headless, token-auth) and confirm `Booting Android…` with Cancel.
2. Attach and confirm live PNG frames at 540 px, then switch to 720 and 360.
3. Tap, swipe, type in Settings, and use Home/Back/Recents.
4. Save and annotate a screenshot; confirm Preview opens.
5. Switch to an iOS simulator and confirm the iOS stream, touch, and recording still work.
6. Detach and confirm the emulator keeps running; reattach through discovery.
7. Shut down from the pane and confirm `adb devices` no longer lists it.
8. Cancel a boot and confirm only the pane-launched emulator is stopped.

---

## Self-Review Notes

- Spec coverage: settings, discovery, gRPC, frames, manager, runtime, facade/RPC, pane, tools, security, docs, and tests each map to a task.
- The cancel path bypasses the serialized queue; the runtime owns killing only the process it launched.
- The facade keeps the iOS behavior behind the same public methods and existing tests.
- All `--v2-*` tokens remain valid; the picker/menu theme regression is already covered by `src/styles.test.ts`.
- No commit steps because this checkout is not a git repository; each task ends with a test or typecheck checkpoint.


## Follow-up (2026-11-23): quick boot

- `-no-snapshot` was removed after the plan shipped. The pane now uses the AVD's quick-boot snapshot: first launch is cold, graceful shutdown saves `default_boot`, and later launches restore it. The 180 s budget and GPU fallback still apply.
- `AndroidAttachOptions.avd` lets the manager pass the AVD row it already resolved, so attach does not run `emulator -list-avds` a second time.
