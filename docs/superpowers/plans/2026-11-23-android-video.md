# Android H.264 Video Mirroring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Android pane a scrcpy H.264 mirror with an automatic screenrecord H.264 fallback and the existing PNG stream as the final fallback.

**Architecture:** A Node-backed video source module starts scrcpy (vendored server + adb forward + 4.0 packet reader) or `adb exec-out screenrecord`, normalizes both to Annex-B access units, and feeds the existing token-gated loopback stream. The manager selects backends and publishes `android.video`; the pane decodes H.264 with WebCodecs and falls back to the existing PNG canvas if decoding is unavailable or repeatedly fails.

**Tech Stack:** TypeScript, Node `child_process`/`net`/`stream`, adb, scrcpy-server 4.0, WebCodecs (`H264CanvasPlayer`), SolidJS pane, Effect RPC schemas.

**Spec:** `docs/superpowers/specs/2026-11-23-android-video-design.md`

## Global Constraints

- macOS and Android emulators only; keep the gRPC input stream and PNG screenshots unchanged.
- Pin scrcpy **4.0** and vendor `scrcpy-server-v4.0` at `vendor/scrcpy/scrcpy-server-v4.0`; SHA-256 `84924bd564a1eb6089c872c7521f968058977f91f5ff02514a8c74aff3210f3a`; 732226 bytes; Apache-2.0.
- No new npm dependencies and no `brew install scrcpy` requirement.
- Do not enable scrcpy audio, control, or clipboard; video only.
- Keep the loopback token gate, CORS behavior, and `127.0.0.1` binding.
- `androidWidth` keeps 360/540/720/1080; `bitrate` keeps 2–12 Mbps and is shared by iOS and Android H.264.
- This checkout has no git repository. Do not run `git` or create commits. After each task, append its command/result to `.superpowers/sdd/2026-11-23-android-video/progress.md`.
- Preserve iOS behavior and all 150 existing tests unless a test is explicitly updated for an interface change.

## Review Focus

These are the failure modes most likely to reach a person; each has a pinning test in the task that owns the code.

1. **scrcpy is missing or fails to start** — the pane must move to screenrecord, then PNG, without freezing or showing an empty H.264 canvas. Task 7.
2. **WebCodecs is unavailable or the decoder errors three times** — the pane must ask the server for PNG, not sit on a blank/frozen frame. Tasks 8 and 9.
3. **A pane reconnect or width/bitrate change** — the new client must get SPS/PPS and an IDR, and the last painted frame must not turn into a permanent black canvas. Tasks 4, 7, and 9.
4. **Multi-slice screenrecord frames and truncated scrcpy packets** — the stream must not decode half-frames or hang on a partial header. Tasks 2 and 3.
5. **Detach or shutdown during video startup** — no orphan scrcpy child, adb forward, or screenrecord process may survive. Tasks 4, 5, and 7.

---

### Task 1: Vendor scrcpy 4.0 and define the video kind

**Files:**
- Create: `vendor/scrcpy/scrcpy-server-v4.0`
- Create: `vendor/scrcpy/LICENSE`
- Create: `vendor/scrcpy/README.md`
- Create: `src/android/video-assets.ts`
- Create: `src/android/video-assets.test.ts`
- Modify: `package.json` (`files`)
- Modify: `src/android/types.ts`

**Interfaces:**
- Produces:
  - `SCRCPY_VERSION: "4.0"`
  - `SCRCPY_SERVER_SHA256: "84924bd564a1eb6089c872c7521f968058977f91f5ff02514a8c74aff3210f3a"`
  - `scrcpyServerPath(): string` — absolute path to the vendored server.
  - `AndroidVideoKind = "scrcpy" | "screenrecord" | "png"`.

- [ ] **Step 1: Download the pinned server and license**

```bash
mkdir -p vendor/scrcpy
curl -fL https://github.com/Genymobile/scrcpy/releases/download/v4.0/scrcpy-server-v4.0 \
  -o vendor/scrcpy/scrcpy-server-v4.0
curl -fL https://raw.githubusercontent.com/Genymobile/scrcpy/v4.0/LICENSE \
  -o vendor/scrcpy/LICENSE
shasum -a 256 vendor/scrcpy/scrcpy-server-v4.0
```

Expected hash: `84924bd564a1eb6089c872c7521f968058977f91f5ff02514a8c74aff3210f3a`.

- [ ] **Step 2: Write the failing asset test**

`src/android/video-assets.test.ts`:

```ts
import { createHash } from "node:crypto"
import { readFile, stat } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import {
  SCRCPY_SERVER_SHA256,
  SCRCPY_VERSION,
  scrcpyServerPath,
} from "./video-assets"

describe("scrcpy assets", () => {
  it("vendors the pinned 4.0 server", async () => {
    expect(SCRCPY_VERSION).toBe("4.0")
    const bytes = await readFile(scrcpyServerPath())
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      SCRCPY_SERVER_SHA256,
    )
    expect((await stat(scrcpyServerPath())).size).toBe(732226)
  })

  it("ships the vendor folder in the package", async () => {
    const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
      files: string[]
    }
    expect(manifest.files).toContain("vendor")
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/android/video-assets.test.ts`
Expected: FAIL because `./video-assets` does not exist.

- [ ] **Step 4: Implement `video-assets.ts` and the type**

```ts
import { fileURLToPath } from "node:url"

export const SCRCPY_VERSION = "4.0"
export const SCRCPY_SERVER_SHA256 =
  "84924bd564a1eb6089c872c7521f968058977f91f5ff02514a8c74aff3210f3a"

export function scrcpyServerPath(): string {
  return fileURLToPath(
    new URL("../../vendor/scrcpy/scrcpy-server-v4.0", import.meta.url),
  )
}
```

Add `"vendor"` to the `files` array in `package.json`. Add to `src/android/types.ts`:

```ts
export type AndroidVideoKind = "scrcpy" | "screenrecord" | "png"
```

`vendor/scrcpy/README.md` records the release URL, version 4.0, SHA-256, size, and Apache-2.0 license.

- [ ] **Step 5: Run the test and typecheck**

Run: `npx vitest run src/android/video-assets.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Record in the ledger**

Append the command, hash, and result to `.superpowers/sdd/2026-11-23-android-video/progress.md`.

---

### Task 2: Annex-B splitter and access-unit grouper

**Files:**
- Create: `src/android/h264.ts`
- Create: `src/android/h264.test.ts`

**Interfaces:**
- Produces:
  - `AnnexBSplitter.push(chunk: Buffer): Buffer[]` — each returned Buffer is one NAL including its start code.
  - `AnnexBSplitter.flush(): Buffer[]`
  - `H264AccessUnits.push(chunk: Buffer): Buffer[]` — each returned Buffer is one complete access unit with start codes.
  - `H264AccessUnits.flush(): Buffer[]`

- [ ] **Step 1: Write the failing splitter tests**

`src/android/h264.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { AnnexBSplitter, H264AccessUnits } from "./h264"

const start = Buffer.from([0, 0, 0, 1])
const nal = (header: number, payload: number[]) =>
  Buffer.concat([start, Buffer.from([header, ...payload])])

describe("AnnexBSplitter", () => {
  it("splits NALs across chunk boundaries", () => {
    const splitter = new AnnexBSplitter()
    const first = nal(0x67, [1, 2])
    const second = nal(0x68, [3])
    const bytes = Buffer.concat([first, second])
    expect(splitter.push(bytes.subarray(0, 5))).toEqual([])
    expect(splitter.push(bytes.subarray(5))).toEqual([first, second])
  })

  it("flushes a trailing NAL", () => {
    const splitter = new AnnexBSplitter()
    const one = nal(0x67, [1])
    expect(splitter.push(one)).toEqual([one])
    expect(splitter.flush()).toEqual([])
  })
})

describe("H264AccessUnits", () => {
  it("keeps SPS/PPS with the next slice until flushed", () => {
    const units = new H264AccessUnits()
    const sps = nal(0x67, [1])
    const pps = nal(0x68, [1])
    const idr = nal(0x65, [1])
    expect(units.push(Buffer.concat([sps, pps]))).toEqual([])
    expect(units.push(idr)).toEqual([])
    expect(units.flush()).toEqual([Buffer.concat([sps, pps, idr])])
  })

  it("joins multi-slice frames", () => {
    const units = new H264AccessUnits()
    const first = nal(0x41, [0x80]) // first_mb_in_slice = 0
    const second = nal(0x41, [0x40]) // first_mb_in_slice = 1
    expect(units.push(first)).toEqual([])
    expect(units.push(second)).toEqual([])
    expect(units.flush()).toEqual([Buffer.concat([first, second])])
  })

  it("starts a new unit when first_mb_in_slice is zero", () => {
    const units = new H264AccessUnits()
    const first = nal(0x41, [0x80])
    const second = nal(0x41, [0x80])
    expect(units.push(first)).toEqual([])
    expect(units.push(second)).toEqual([first])
    expect(units.flush()).toEqual([second])
  })

  it("flushes a pending unit", () => {
    const units = new H264AccessUnits()
    const idr = nal(0x65, [1])
    expect(units.push(idr)).toEqual([])
    expect(units.flush()).toEqual([idr])
    expect(units.flush()).toEqual([])
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/h264.test.ts`
Expected: FAIL because `./h264` does not exist.

- [ ] **Step 3: Implement the splitter and grouper**

The splitter buffers a tail, finds 3- and 4-byte start codes, and emits each NAL through the next start code. The grouper uses `AnnexBSplitter`, inspects NAL type `header & 0x1f`, and for types 1/5 reads the first unsigned Exp-Golomb value (`first_mb_in_slice`) after the NAL header. Non-VCL NALs are buffered with the current unit; a VCL with value 0 closes the previous unit and starts a new one; a VCL with a non-zero value appends to the current unit. `push` returns only units completed by a new first slice; `flush` emits the pending unit. The screenrecord source calls `flush` on a short timer so a static first frame still appears.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/h264.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 3: scrcpy 4.0 packet reader

**Files:**
- Create: `src/android/scrcpy-protocol.ts`
- Create: `src/android/scrcpy-protocol.test.ts`

**Interfaces:**
- Produces:
  - `SCRCPY_H264_CODEC_ID = 0x68323634`
  - `type ScrcpyPacket = { kind: "session"; width: number; height: number } | { kind: "media"; config: boolean; key: boolean; pts: bigint; payload: Buffer }`
  - `ScrcpyPacketReader.push(chunk: Buffer): ScrcpyPacket[]`
  - `parseScrcpyCodec(chunk: Buffer): "h264" | undefined`

- [ ] **Step 1: Write the failing tests**

`src/android/scrcpy-protocol.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import {
  SCRCPY_H264_CODEC_ID,
  ScrcpyPacketReader,
  parseScrcpyCodec,
} from "./scrcpy-protocol"

function media(config: boolean, key: boolean, pts: bigint, payload: Buffer) {
  const header = Buffer.alloc(12)
  let flags = pts
  if (config) flags |= 1n << 62n
  if (key) flags |= 1n << 61n
  header.writeBigUInt64BE(flags, 0)
  header.writeUInt32BE(payload.length, 8)
  return Buffer.concat([header, payload])
}

function session(width: number, height: number) {
  const header = Buffer.alloc(12)
  header[0] = 0x80
  header.writeUInt32BE(width, 4)
  header.writeUInt32BE(height, 8)
  return header
}

describe("scrcpy protocol", () => {
  it("reads the h264 codec id", () => {
    const bytes = Buffer.alloc(4)
    bytes.writeUInt32BE(SCRCPY_H264_CODEC_ID)
    expect(parseScrcpyCodec(bytes)).toBe("h264")
    expect(parseScrcpyCodec(Buffer.from("nope"))).toBeUndefined()
  })

  it("reads session and media packets", () => {
    const reader = new ScrcpyPacketReader()
    const combined = Buffer.concat([
      session(1080, 2400),
      media(true, false, 0n, Buffer.from("config")),
      media(false, true, 42n, Buffer.from("frame")),
    ])
    expect(reader.push(combined)).toEqual([
      { kind: "session", width: 1080, height: 2400 },
      {
        kind: "media",
        config: true,
        key: false,
        pts: 0n,
        payload: Buffer.from("config"),
      },
      {
        kind: "media",
        config: false,
        key: true,
        pts: 42n,
        payload: Buffer.from("frame"),
      },
    ])
  })

  it("waits for a complete header and payload", () => {
    const reader = new ScrcpyPacketReader()
    const packet = media(false, false, 7n, Buffer.from("abc"))
    expect(reader.push(packet.subarray(0, 6))).toEqual([])
    expect(reader.push(packet.subarray(6, 13))).toEqual([])
    expect(reader.push(packet.subarray(13))).toEqual([
      {
        kind: "media",
        config: false,
        key: false,
        pts: 7n,
        payload: Buffer.from("abc"),
      },
    ])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android/scrcpy-protocol.test.ts`
Expected: FAIL because `./scrcpy-protocol` does not exist.

- [ ] **Step 3: Implement the reader**

Use a Buffer tail. If the first byte has `0x80`, parse a session packet when 12 bytes are available (`width` at 4, `height` at 8). Otherwise parse a media packet: `flags = readBigUInt64BE(0)`, `config = (flags & (1n << 62n)) !== 0n`, `key = (flags & (1n << 61n)) !== 0n`, `pts = flags & ((1n << 61n) - 1n)`, size at 8. Wait until the full payload is present. Protect against oversized packets with a 32 MiB cap.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/scrcpy-protocol.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 4: scrcpy source lifecycle

**Files:**
- Create: `src/android/video-child.ts`
- Create: `src/android/scrcpy.ts`
- Create: `src/android/scrcpy.test.ts`
- Modify: `src/android/types.ts`

**Interfaces:**
- Produces:
  - `VideoChild` and `VideoSpawn` in `video-child.ts`; `spawnVideo` uses `stdio: ["ignore", "pipe", "pipe"]`.
  - `scrcpyServerArgs(input: { version: string; scid: string; maxSize: number; bitrate: number }): string[]`
  - `startScrcpy(options: ScrcpyOptions): Promise<AndroidVideoSource>`
  - `ScrcpyOptions = AndroidVideoOptions & { adbPath; serial; display; serverPath; run: CommandRunner; spawn?: VideoSpawn; connect?: (port: number) => Promise<Duplex>; findPort?: () => Promise<number>; watchdogMs?: number }`
  - `AndroidVideoSource = { kind: "scrcpy" | "screenrecord"; stop(): void }` (add to `types.ts`).
  - `AndroidVideoOptions = { width: number; bitrate: number; onFrame: (data: Buffer) => void; onError: (error: Error) => void }` (add to `types.ts`).

- [ ] **Step 1: Write the failing args and source tests**

`src/android/scrcpy.test.ts` should cover:
- `scrcpyServerArgs({ version: "4.0", scid: "1a2b", maxSize: 1200, bitrate: 4_000_000 })` equals:
  ```ts
  [
    "scid=1a2b",
    "log_level=error",
    "audio=false",
    "control=false",
    "cleanup=true",
    "tunnel_forward=true",
    "send_device_meta=false",
    "send_dummy_byte=false",
    "max_size=1200",
    "video_bit_rate=4000000",
    "max_fps=60",
  ]
  ```
- `startScrcpy` runs `push` then `forward` with `localabstract:scrcpy_<scid>`, spawns `app_process` with the 4.0 version and args, reads a fake socket that emits codec id + config + key frame, and emits the config/key payloads through `onFrame`.
- `stop()` kills the child and runs `adb forward --remove tcp:<port>` exactly once.
- A socket close after a frame relaunches once (second `spawn`), and a second close reports `onError`.
- A truncated media packet does not emit a frame until the rest arrives.

Use injected `run`, `spawn`, `connect`, and `findPort`; do not use a real adb or emulator in this test.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/scrcpy.test.ts`
Expected: FAIL because `./scrcpy` does not exist.

- [ ] **Step 3: Implement `video-child.ts` and `scrcpy.ts`**

Lifecycle in `startScrcpy`:

1. `scid` is a random 31-bit hex string; `port` comes from `findPort` (default `findFreePort(27183, 1)`).
2. Run `adb -s <serial> push <serverPath> /data/local/tmp/scrcpy-server.jar`.
3. Run `adb -s <serial> forward tcp:<port> localabstract:scrcpy_<scid>`.
4. Spawn `adb -s <serial> shell CLASSPATH=/data/local/tmp/scrcpy-server.jar app_process / com.genymobile.scrcpy.Server 4.0 <scrcpyServerArgs>`.
5. Connect to `127.0.0.1:<port>` with retry for up to 8 seconds. Read the first 4 bytes and require `h264`.
6. Feed socket chunks to `ScrcpyPacketReader`; emit each media `payload` through `onFrame`.
7. Close/error after a live frame: relaunch the whole server once. A second loss calls `onError`.
8. A watchdog (`watchdogMs`, default 5000) starts after the first frame and resets on every frame. Timeout counts as a loss.
9. Drain the child's stderr/stdout so a chatty server cannot fill a pipe and stall.
10. `stop()` is idempotent: destroy socket, kill child, remove forward; planned stops never restart. If the forward was never created, do not remove it.

`maxSize` is `Math.max(width, Math.round(width * display.height / display.width))`.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/scrcpy.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 5: screenrecord fallback source

**Files:**
- Create: `src/android/screenrecord.ts`
- Create: `src/android/screenrecord.test.ts`

**Interfaces:**
- Produces:
  - `screenrecordArgs(input: { serial: string; width: number; height: number; bitrate: number; timeLimit: number }): string[]`
  - `startScreenrecord(options: ScreenrecordOptions): AndroidVideoSource`
  - `ScreenrecordOptions = AndroidVideoOptions & { adbPath; serial; display; spawn?: VideoSpawn; restartDelayMs?: number; timeLimitSeconds?: number; now?: () => number }`

- [ ] **Step 1: Write the failing tests**

`src/android/screenrecord.test.ts` should cover:
- Args equal `["-s", serial, "exec-out", "screenrecord", "--output-format=h264", "--size", "540x1200", "--bit-rate", "4000000", "--time-limit", "170", "-"]`.
- A fake child stdout carrying SPS/PPS/IDR emits one access unit.
- Child exit restarts after `restartDelayMs`; stop prevents a restart.
- Three consecutive exits with no frames call `onError`; a frame live for 10 seconds resets the count (inject `now`).
- Multi-slice frames emit one unit (delegates to `H264AccessUnits`).
- A single IDR with no following slice is emitted after the 20 ms flush timer (fake timers).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/screenrecord.test.ts`
Expected: FAIL because `./screenrecord` does not exist.

- [ ] **Step 3: Implement the source**

Spawn once immediately; pipe stdout into `H264AccessUnits`, emit completed units, drain stderr, and schedule a 20 ms flush timer after any push that did not produce a unit. On exit: if stopped, do nothing; if the session produced frames for at least 10 seconds, reset the counter; otherwise increment it. When the counter reaches 3, call `onError`; otherwise restart after `restartDelayMs` (default 500). `stop()` clears the flush timer, kills the child, and marks stopped.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/screenrecord.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 6: Runtime video delegation and `runAdb`

**Files:**
- Modify: `src/android/adb.ts`
- Modify: `src/android/adb.test.ts`
- Modify: `src/android/types.ts`
- Modify: `src/android/runtime.ts`
- Modify: `src/android/runtime.test.ts`

**Interfaces:**
- Produces:
  - `AndroidTools.runAdb(args: string[], options?: { timeoutMs?: number }): Promise<CommandResult>`
  - `RuntimeTools.runAdb(args, options?): Promise<CommandResult>`
  - `AndroidBackend.startVideo(session, kind: "scrcpy" | "screenrecord", options: AndroidVideoOptions): Promise<AndroidVideoSource>`
  - `AndroidRuntime.startVideo(...)` with injected `scrcpy`/`screenrecord` factories and `scrcpyServerPath`.
  - `AndroidVideoOptions` and `AndroidVideoSource` in `types.ts`.

- [ ] **Step 1: Write the failing tests**

- `adb.test.ts`: `runAdb(["-s", "emulator-5554", "forward", "tcp:1234", "localabstract:scrcpy_1"])` calls the runner with the adb path and those args.
- `runtime.test.ts`: injecting `scrcpy` captures `{ serial, width, height, bitrate, display }` and returns a source; `startVideo("scrcpy")` resolves it. The same for `screenrecord`, with height proportional to the display.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/adb.test.ts src/android/runtime.test.ts`
Expected: FAIL because `runAdb` and `startVideo` do not exist.

- [ ] **Step 3: Implement the delegation**

`runAdb` forwards to the existing private runner. Add runtime options:
```ts
scrcpy?: (options: ScrcpyOptions) => Promise<AndroidVideoSource>
screenrecord?: (options: ScreenrecordOptions) => AndroidVideoSource
scrcpyServerPath?: string
spawnVideo?: VideoSpawn
```
Defaults import `startScrcpy`, `startScreenrecord`, `scrcpyServerPath`, and `spawnVideo`. `startVideo` computes `height = Math.max(1, Math.round(width * display.height / display.width))` and passes the adb path, serial, display, width, height, bitrate, callbacks, server path, and `runAdb`.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/adb.test.ts src/android/runtime.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 7: Async frame source and manager fallback state machine

**Files:**
- Modify: `src/android/stream.ts`
- Modify: `src/android/stream.test.ts`
- Modify: `src/android/manager.ts`
- Modify: `src/android/manager.test.ts`
- Modify: `src/android/types.ts`

**Interfaces:**
- Consumes: `AndroidBackend.startVideo`, `AndroidBackend.frames` (PNG).
- Produces:
  - `FrameSource.start(onFrame, onError): Promise<() => void>`
  - `AndroidManagerOptions.bitrate?: number`
  - `AndroidManagerOptions.firstFrameTimeoutMs?: number`
  - `AndroidManager.state().video?: AndroidVideoKind`
  - `AndroidManager.setVideo(kind: "png"): Promise<AndroidState>`
  - `AndroidManager.setVideoSettings(width: number, bitrate: number): Promise<AndroidState>`

- [ ] **Step 1: Write the failing tests**

`stream.test.ts`: an async source start is awaited; a rejected start rejects `listen()` and closes the server. `AndroidFrameStream` gains an optional `onClientReconnect` callback: the first client after `listen` does not call it, but a later client after the previous client closed does.

`manager.test.ts`:
- Attach starts scrcpy, sets `video: "scrcpy"`, and publishes a URL.
- scrcpy start rejection → screenrecord; both reject → PNG (`frames`).
- First-frame timeout (`firstFrameTimeoutMs: 10`, fake timers) with no frames falls back to screenrecord.
- A video `onError` after live falls back to the next backend.
- `setVideo("png")` disposes the current stream and starts PNG.
- `setVideoSettings(720, 8_000_000)` restarts live video with the new width/bitrate; a bitrate-only change while PNG does not restart.
- `state().video` is `"png"` after a PNG fallback.
- Detach while `startVideo` is still pending stops the source and leaves no session, URL, or video kind.
- A second pane client after the first closes calls `onClientReconnect`; the manager restarts the current H.264 source so the new client gets SPS/PPS and an IDR.

Update existing fake `FrameSource` starts to `async` and add `startVideo` to `fakeBackend`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/stream.test.ts src/android/manager.test.ts`
Expected: FAIL on async source typing and missing manager behavior.

- [ ] **Step 3: Implement the async stream and manager**

`AndroidFrameStream.listen` awaits `source.start(...)`; on rejection it closes the server and rejects. Add `options.onClientReconnect` to the constructor and call it when a client connects after a previous client has closed. The manager's default `createStream` passes a callback that restarts the current video source; the first client after listen does not restart.

The manager's `attach` resets `videoOverride`, failed-backend state, and first-frame timers; `detach`, `shutdown`, and `releaseSession` clear the same state.

The manager tries `["scrcpy", "screenrecord", "png"]` in order (or only PNG when `videoOverride === "png"`), skipping kinds already failed. A stream is published only after `listen()` resolves; `state().video` is the chosen kind. For H.264, arm a first-frame timer (default 8000 ms); if it fires, dispose the stream, mark the kind failed, and start the next kind. H.264 `onError` after live follows the same path. PNG keeps the existing retry loop.

`setVideo("png")` sets the override and restarts frames. `setVideoSettings` updates width/bitrate and restarts when width changes, or when bitrate changes and the current kind is H.264. `setWidth` remains a wrapper. Clear timers/overrides on detach, shutdown, release, and dispose.

- [ ] **Step 4: Run the tests and typecheck**

Run: `npx vitest run src/android/stream.test.ts src/android/manager.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 8: Facade, RPC, and settings wiring

**Files:**
- Modify: `src/rpc.ts`
- Modify: `src/manager.ts`
- Modify: `src/manager-android.test.ts`
- Modify: `src/index.ts`
- Modify: `src/settings-page.tsx`
- Modify: `src/gui.tsx`
- Modify: `src/android-tool.ts`
- Modify: `src/android-tool.test.ts`

**Interfaces:**
- Consumes: `AndroidManager.setVideo`, `setVideoSettings`, `state().video`.
- Produces:
  - `AndroidStatusSchema` optional `video: AndroidVideoKind`.
  - `StateSchema.android.video` reaches the pane.
  - RPC `setVideo({ kind: "png" }): State`.
  - `SimulatorManager.setVideo(kind: "png"): Promise<SimulatorState>`.
  - `SimulatorManager.setSettings` calls `android.setVideoSettings(width, bitrate)` when either changed.
  - Android settings row `android-bitrate`.

- [ ] **Step 1: Write the failing facade/tool tests**

`manager-android.test.ts`:
- `manager.setSettings(undefined, 8_000_000)` with an attached Android fake calls `setVideoSettings`/`startVideo` with 8 Mbps.
- `manager.setVideo("png")` switches the attached fake to PNG and the facade state has `android.video === "png"`.

`android-tool.test.ts`: status includes `Video: scrcpy` when the fake state has `android.video: "scrcpy"`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/manager-android.test.ts src/android-tool.test.ts`
Expected: FAIL because the facade methods/status field are missing.

- [ ] **Step 3: Implement RPC and UI wiring**

- Add `AndroidVideoKindSchema` and `video: Schema.optional(...)` to `AndroidStatusSchema`; map `state.video` in `androidStatus`.
- Add `setVideo` RPC input `{ kind: Schema.Literal("png") }`, output `StateSchema`.
- Construct `AndroidManager` with `bitrate: this.settings.bitrate` in `SimulatorManager.init`.
- Add `SimulatorManager.setVideo`; delegate to `this.android?.setVideo(kind)`.
- Update `setSettings` to call `android.setVideoSettings(next.androidWidth, next.bitrate)` when either changed.
- Register `setVideo` in `src/index.ts`.
- Map `AndroidManager.state().video` into the facade's `androidStatus` object (`video: state.video`), so `StateSchema.android.video` reaches the pane.
- Add the Android section "Video bitrate" row using `bitrateOptions()` and `apply({ bitrate })`; add `android-bitrate` to `gui.tsx` settings entries. Update the Android footer and width description to say H.264 with PNG fallback, not PNG-only.
- Append `Video: ${state.android.video ?? "unknown"}` to the Android tool status.

- [ ] **Step 4: Run the tests, typecheck, and build**

Run: `npx vitest run src/manager-android.test.ts src/android-tool.test.ts && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 9: Pane H.264 renderer and decoder fallback

**Files:**
- Create: `src/android-video-view.tsx`
- Modify: `src/panel.tsx`
- Modify: `src/panel-stream.ts`
- Modify: `src/panel-stream.test.ts`

**Interfaces:**
- Produces:
  - `usesAndroidVideo(video: AndroidVideoKind | undefined): boolean`
  - `shouldFallbackAndroidVideo(errors: number): boolean`
  - `AndroidVideoStream(props: { url: string; live: boolean; onLive: (live: boolean) => void; onPainted: () => void; onUnavailable: () => void; onFailed: () => void })`

- [ ] **Step 1: Write the failing helper tests**

`panel-stream.test.ts`:

```ts
it("selects the H.264 renderer for both video backends", () => {
  expect(usesAndroidVideo("scrcpy")).toBe(true)
  expect(usesAndroidVideo("screenrecord")).toBe(true)
  expect(usesAndroidVideo("png")).toBe(false)
  expect(usesAndroidVideo(undefined)).toBe(false)
})

it("falls back after three decoder errors", () => {
  expect(shouldFallbackAndroidVideo(2)).toBe(false)
  expect(shouldFallbackAndroidVideo(3)).toBe(true)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/panel-stream.test.ts`
Expected: FAIL on missing exports.

- [ ] **Step 3: Implement the renderer and panel selection**

`AndroidVideoStream` uses `webCodecsAvailable()`; when false, it calls `onUnavailable` on mount and renders the canvas for layout. It creates `H264CanvasPlayer`, calls `onPainted`/`onLive` on `onPaint`/`onLive`, and on `onError`: stop, increment a local error count, call `onFailed` at 3, otherwise recreate and restart the URL after 300 ms. `createEffect` restarts the player in place on URL changes; cleanup stops it.

In `panel.tsx`:
- `const androidVideo = () => state()?.android?.video ?? "png"`.
- `fallbackToPng()` calls `client().setVideo({ kind: "png" })`, applies the returned state, and reports errors with `errorText`.
- Android: when `usesAndroidVideo(androidVideo())`, render `AndroidVideoStream`; otherwise the existing `AndroidStream`.
- Reset `androidPainted` when the renderer family changes between H.264 and PNG (not for scrcpy↔screenrecord); the H.264 component reports `onPainted`. Reset the per-URL decoder-error count when the player restarts.
- Keep the existing placeholder gating and busy/input behavior.

- [ ] **Step 4: Run the tests, typecheck, and build**

Run: `npx vitest run src/panel-stream.test.ts && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 5: Record in the ledger**

---

### Task 10: Documentation and real-device verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-23-android-video-design.md` (status/implementation note)
- Create temporarily: `.verify/android-video-e2e.ts` (remove after)
- Update: `.superpowers/sdd/2026-11-23-android-video/progress.md`

**Interfaces:**
- Consumes all prior tasks.

- [ ] **Step 1: Update README**

Explain scrcpy primary (vendored 4.0, Apache-2.0), screenrecord fallback (170 s restart), PNG final fallback, shared bitrate, mirror width, and the measured target. Remove the old statement that H.264 is unavailable.

- [ ] **Step 2: Run the full suite**

Run: `npm test && npm run typecheck && npm run build`
Expected: all tests pass; typecheck and build pass.

- [ ] **Step 3: Run the real scrcpy check**

Boot `planner_phone` with quick boot, attach through `AndroidManager`, and read `state.streamUrl` for one second. Verify the first bytes contain Annex-B NAL types 7, 8, and 5, and that a swipe produces more frames than the PNG baseline. Tap and screenshot must still work through gRPC.

- [ ] **Step 4: Run the fallback checks**

Construct `AndroidRuntime` with `scrcpyServerPath: "/nonexistent"`; attach and expect `android.video === "screenrecord"`. Then inject a screenrecord factory that throws; attach and expect `"png"`. Detach and verify no `scrcpy-server` process, no `adb forward`, and no `screenrecord` process remain.

- [ ] **Step 5: Clean up and record**

Remove `.verify` and temporary files; append the exact commands, frame counts, fps, and results to the ledger. Leave the emulator shut down or running exactly as the user prefers; do not shut down a device that was already running before the test.

---

## Self-Review Notes

- Spec coverage: asset/license, scrcpy lifecycle, screenrecord, fallback order, async stream, manager state, RPC/UI, decoder fallback, tests, docs are each owned by a task.
- Type consistency: `AndroidVideoKind`, `AndroidVideoOptions`, `AndroidVideoSource`, `FrameSource.start` Promise, `setVideo`, and `setVideoSettings` are defined once and consumed by name in later tasks.
- Review Focus: tests are named in Tasks 2, 3, 4, 5, 7, 8, and 9; the real-device check covers the rest.

## Follow-up (2026-11-23): implementation findings

- scrcpy pads its abstract socket as `scrcpy_%08x`; the launch uses an eight-digit hex scid.
- The forward connection can open before the server is listening, so `startScrcpy` retries connect + codec until the 8 s deadline.
- The scrcpy no-frame watchdog is disabled by default because a static `planner_phone` screen emitted no repeat frames for 14.5 s. Socket close and process exit still drive the one relaunch and fallback.
- Added `signal?: AbortSignal` to `AndroidVideoOptions` for detach cancellation and `restartSource?()` to `AndroidStreamLike` for pane reconnects.
- Added `onFirstFrame` so scrcpy config packets do not satisfy the first-frame gate.
