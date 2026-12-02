# iOS Simulator Stream Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a global Settings page for the iOS Simulator live-stream resolution and bitrate, persist the values, and apply them by restarting the H.264 stream.

**Architecture:** A shared settings model defines defaults, presets, and clamping. The server manager loads settings from OpenCode's server storage, exposes them in RPC state, and includes them in the stream URL. The stream server passes them to the native helper as `--scale` and `--bitrate`. A GUI `SettingsPage` edits them through a new `setSettings` RPC.

**Tech Stack:** TypeScript, Effect Schema, SolidJS GUI plugin API, Node HTTP, Swift/FBSimulatorControl, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-stream-settings-design.md`

## Global Constraints

- `scale` is a fraction from `0.25` to `1`; default `0.5`.
- `bitrate` is bits per second from `1_000_000` to `12_000_000`; default `4_000_000`.
- Persist under the server storage key `stream.settings`; use `ctx.storage.get/set` in `src/index.ts`.
- No FPS control; it stays `60`.
- No per-device settings.
- Add `scale` and `bitrate` query parameters to both stream endpoints.
- Changing settings bumps `streamEpoch` so the pane remounts its player and the old helper exits.
- Bump `SHARED_VERSION` from `11` to `12`.
- This checkout is not a git repository; skip commit steps and use each task's verification checkpoint.

## Review Focus

1. Missing or corrupt stored JSON reads as defaults instead of crashing. Pinned by `normalizeStreamSettings` tests in Task 1.
2. Non-numeric or out-of-range RPC/query values clamp or fall back. Pinned by normalization and `streamSettingsFromQuery` tests in Tasks 1–2.
3. A persistence write failure still applies the setting and shows an error. Pinned by the manager test in Task 3.
4. The Settings page opened before the RPC answers shows an error instead of an unhandled rejection. Pinned by the page's error handling and the manual check in Task 4.
5. Changing resolution while the pane is live produces a new URL and restarts the helper. Pinned by the URL test in Task 2 and the end-to-end check in Task 5.

## File Structure

- Create `src/settings.ts` — shared settings type, defaults, presets, normalization.
- Create `src/settings.test.ts` — normalization and preset tests.
- Create `src/stream.test.ts` — URL and query parsing tests.
- Create `src/manager.test.ts` — settings application/persistence tests.
- Create `src/settings-page.tsx` — global Settings page.
- Modify `src/stream.ts` — settings-aware URLs and helper arguments.
- Modify `native/stream-helper.swift` — `--bitrate`.
- Modify `src/rpc.ts` — settings schema and `setSettings` method.
- Modify `src/manager.ts` — settings state, load/save, setSettings, stream URLs.
- Modify `src/index.ts` — server storage wiring and RPC handler.
- Modify `src/gui.tsx` — `SettingsPage` and command registration.
- Modify `src/panel.tsx` — View menu link.
- Modify `src/styles.ts` — settings page note/error styles.
- Modify `README.md` — document the settings page.

---

### Task 1: Shared settings model

**Files:**
- Create: `src/settings.ts`
- Test: `src/settings.test.ts`

**Interfaces:**
- Produces:
  - `type StreamSettings = { scale: number; bitrate: number }`
  - `DEFAULT_STREAM_SETTINGS: StreamSettings`
  - `MIN_SCALE = 0.25`, `MAX_SCALE = 1`
  - `MIN_BITRATE = 1_000_000`, `MAX_BITRATE = 12_000_000`
  - `SCALE_PRESETS: readonly number[]`
  - `BITRATE_PRESETS: readonly number[]`
  - `normalizeStreamSettings(value: unknown): StreamSettings`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import {
  BITRATE_PRESETS,
  DEFAULT_STREAM_SETTINGS,
  SCALE_PRESETS,
  normalizeStreamSettings,
} from "./settings"

describe("normalizeStreamSettings", () => {
  it("uses defaults for missing values", () => {
    expect(normalizeStreamSettings(undefined)).toEqual(DEFAULT_STREAM_SETTINGS)
    expect(normalizeStreamSettings({})).toEqual(DEFAULT_STREAM_SETTINGS)
    expect(normalizeStreamSettings("nope")).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("keeps valid values", () => {
    expect(normalizeStreamSettings({ scale: 0.75, bitrate: 6_000_000 })).toEqual({
      scale: 0.75,
      bitrate: 6_000_000,
    })
  })

  it("clamps out-of-range values", () => {
    expect(normalizeStreamSettings({ scale: 0.1, bitrate: 99_000_000 })).toEqual({
      scale: 0.25,
      bitrate: 12_000_000,
    })
    expect(normalizeStreamSettings({ scale: 2, bitrate: 1 })).toEqual({
      scale: 1,
      bitrate: 1_000_000,
    })
  })

  it("ignores non-finite values", () => {
    expect(
      normalizeStreamSettings({ scale: Number.NaN, bitrate: Number.POSITIVE_INFINITY }),
    ).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("rounds bitrate to whole bits", () => {
    expect(normalizeStreamSettings({ bitrate: 4_000_000.6 }).bitrate).toBe(4_000_001)
  })
})

describe("presets", () => {
  it("include the defaults", () => {
    expect(SCALE_PRESETS).toContain(DEFAULT_STREAM_SETTINGS.scale)
    expect(BITRATE_PRESETS).toContain(DEFAULT_STREAM_SETTINGS.bitrate)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/settings.test.ts`
Expected: FAIL because `./settings` does not exist.

- [ ] **Step 3: Implement `src/settings.ts`**

Export the constants with these exact values:

```ts
export const DEFAULT_STREAM_SETTINGS = { scale: 0.5, bitrate: 4_000_000 }
export const MIN_SCALE = 0.25
export const MAX_SCALE = 1
export const MIN_BITRATE = 1_000_000
export const MAX_BITRATE = 12_000_000
export const SCALE_PRESETS = [0.25, 0.35, 0.5, 0.75, 1] as const
export const BITRATE_PRESETS = [2_000_000, 4_000_000, 6_000_000, 8_000_000, 12_000_000] as const
```

`normalizeStreamSettings(value: unknown)` reads `scale` and `bitrate` from a non-null object, uses the default for any non-finite number, clamps each to its range, and rounds bitrate with `Math.round`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/settings.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Verification checkpoint**

Run: `npm run typecheck`
Expected: PASS.

---

### Task 2: Settings-aware stream URLs and helper arguments

**Files:**
- Modify: `src/stream.ts:35-107`
- Modify: `native/stream-helper.swift:20-65`
- Test: `src/stream.test.ts`

**Interfaces:**
- Consumes: `StreamSettings`, `DEFAULT_STREAM_SETTINGS`, `normalizeStreamSettings` from Task 1.
- Produces:
  - `streamSettingsFromQuery(params: URLSearchParams): StreamSettings`
  - `SimulatorStream.url(udid: string, epoch: number, settings: StreamSettings): string`
  - `SimulatorStream.fallbackUrl(udid: string, epoch: number, settings: StreamSettings): string`
  - Helper accepts `--bitrate <bits per second>`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import { DEFAULT_STREAM_SETTINGS } from "./settings"
import { SimulatorStream, streamSettingsFromQuery } from "./stream"

describe("streamSettingsFromQuery", () => {
  it("uses defaults when parameters are missing", () => {
    expect(streamSettingsFromQuery(new URLSearchParams())).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("reads valid parameters", () => {
    expect(streamSettingsFromQuery(new URLSearchParams("scale=0.75&bitrate=6000000"))).toEqual({
      scale: 0.75,
      bitrate: 6_000_000,
    })
  })

  it("clamps or defaults bad parameters", () => {
    expect(streamSettingsFromQuery(new URLSearchParams("scale=99&bitrate=nope"))).toEqual({
      scale: 1,
      bitrate: 4_000_000,
    })
  })
})

describe("SimulatorStream URLs", () => {
  it("carries settings on the H.264 URL", () => {
    const stream = new SimulatorStream()
    const url = new URL(stream.url("UDID", 42, { scale: 0.75, bitrate: 6_000_000 }))
    expect(url.pathname).toBe("/stream.h264")
    expect(url.searchParams.get("scale")).toBe("0.75")
    expect(url.searchParams.get("bitrate")).toBe("6000000")
  })

  it("carries settings on the fallback URL", () => {
    const stream = new SimulatorStream()
    const url = new URL(stream.fallbackUrl("UDID", 7, { scale: 0.25, bitrate: 2_000_000 }))
    expect(url.pathname).toBe("/stream.mp4")
    expect(url.searchParams.get("scale")).toBe("0.25")
    expect(url.searchParams.get("bitrate")).toBe("2000000")
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/stream.test.ts`
Expected: FAIL because `streamSettingsFromQuery` is missing and the URL methods take two arguments.

- [ ] **Step 3: Implement the stream changes**

In `src/stream.ts`:

```ts
export function streamSettingsFromQuery(params: URLSearchParams): StreamSettings {
  const scale = params.get("scale")
  const bitrate = params.get("bitrate")
  return normalizeStreamSettings({
    ...(scale === null ? {} : { scale: Number(scale) }),
    ...(bitrate === null ? {} : { bitrate: Number(bitrate) }),
  })
}
```

Add `settings` to `url` and `fallbackUrl`, and append `scale` and `bitrate` to the query in the private `address` helper. In `handle`, parse `streamSettingsFromQuery(url.searchParams)` and spawn the helper with:

```ts
["--udid", udid, "--fps", "60", "--scale", String(settings.scale), "--bitrate", String(settings.bitrate), "--format", source.format]
```

Keep the token, UDID, and CORS behavior unchanged.

- [ ] **Step 4: Add `--bitrate` to the native helper**

In `native/stream-helper.swift`:

```swift
let bitrate = min(max(Double(argument("--bitrate", in: args) ?? "4000000") ?? 4_000_000, 1_000_000), 12_000_000)
```

Use `FBVideoStreamRateControl.bitrate(NSNumber(value: bitrate))`. Add `[--bitrate 4000000]` to the usage string.

- [ ] **Step 5: Run the stream tests and build the helper**

Run: `npx vitest run src/stream.test.ts`
Expected: PASS, 5 tests.

Run: `npm run build:hid`
Expected: both helpers build.

- [ ] **Step 6: Probe the helper with both flags**

```sh
./bin/ios-sim-stream --udid 66EFD9B3-E6DC-4171-8C7B-742D18B29BE6 --fps 30 --scale 0.25 --bitrate 2000000 --format annexb > /tmp/ios-sim-stream.bin 2> /tmp/ios-sim-stream.log &
PID=$!
sleep 3
kill "$PID" 2>/dev/null || true
rg "streaming started" /tmp/ios-sim-stream.log
wc -c /tmp/ios-sim-stream.bin
```

Expected: `streaming started` appears and the binary file is larger than 0 bytes.

---

### Task 3: Manager, RPC, and persistence

**Files:**
- Modify: `src/rpc.ts:25-60, 140-160`
- Modify: `src/manager.ts:112-205, 345-415`
- Modify: `src/index.ts:6-30, 38-80`
- Test: `src/manager.test.ts`

**Interfaces:**
- Consumes: settings helpers from Task 1; stream URL signatures from Task 2.
- Produces:
  - `StreamSettingsSchema` in `src/rpc.ts`
  - `StateSchema.settings: { scale: number; bitrate: number }`
  - `SimulatorRpc.setSettings` with `{ scale, bitrate }` input and state output
  - `type SimulatorManagerOptions = { loadSettings?: () => Promise<unknown>; saveSettings?: (settings: StreamSettings) => Promise<void> }`
  - `SimulatorManager.setSettings(scale: number, bitrate: number): Promise<SimulatorState>`
  - Server storage key `stream.settings`

- [ ] **Step 1: Write the failing manager tests**

```ts
import { describe, expect, it } from "vitest"
import { DEFAULT_STREAM_SETTINGS, type StreamSettings } from "./settings"
import { SimulatorManager } from "./manager"

describe("SimulatorManager settings", () => {
  it("starts with defaults", () => {
    const manager = new SimulatorManager()
    expect(manager.state().settings).toEqual(DEFAULT_STREAM_SETTINGS)
  })

  it("normalizes, applies, and persists", async () => {
    const saved: StreamSettings[] = []
    const manager = new SimulatorManager({
      saveSettings: async (value) => {
        saved.push(value)
      },
    })
    const state = await manager.setSettings(0.75, 6_000_000)
    expect(state.settings).toEqual({ scale: 0.75, bitrate: 6_000_000 })
    expect(saved).toEqual([{ scale: 0.75, bitrate: 6_000_000 }])
  })

  it("clamps incoming values", async () => {
    const manager = new SimulatorManager()
    const state = await manager.setSettings(99, 1)
    expect(state.settings).toEqual({ scale: 1, bitrate: 1_000_000 })
  })

  it("applies the setting when persistence fails", async () => {
    const manager = new SimulatorManager({
      saveSettings: async () => {
        throw new Error("disk full")
      },
    })
    const state = await manager.setSettings(0.25, 2_000_000)
    expect(state.settings).toEqual({ scale: 0.25, bitrate: 2_000_000 })
    expect(state.error).toContain("disk full")
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/manager.test.ts`
Expected: FAIL because the constructor options and `state().settings` do not exist.

- [ ] **Step 3: Implement manager settings**

In `src/manager.ts`:

- Import `DEFAULT_STREAM_SETTINGS`, `normalizeStreamSettings`, and `type StreamSettings` from `./settings`.
- Add `private settings: StreamSettings = DEFAULT_STREAM_SETTINGS`.
- Add a constructor taking `SimulatorManagerOptions` and store it.
- In `init()`, before `mkdir`, load and normalize:

```ts
if (this.options.loadSettings) {
  try {
    this.settings = normalizeStreamSettings(await this.options.loadSettings())
  } catch {
    this.settings = DEFAULT_STREAM_SETTINGS
  }
}
```

- In `state()`, add `settings: { scale: this.settings.scale, bitrate: this.settings.bitrate }`.
- Pass `this.settings` to `this.stream.url(...)` and `this.stream.fallbackUrl(...)`.
- Add:

```ts
async setSettings(scale: number, bitrate: number): Promise<SimulatorState> {
  const next = normalizeStreamSettings({ scale, bitrate })
  this.settings = next
  this.streamEpoch = Date.now()
  this.error = undefined
  try {
    await this.options.saveSettings?.(next)
  } catch (error) {
    this.error = message(error)
  }
  this.notify()
  return this.state()
}
```

- [ ] **Step 4: Run the manager tests**

Run: `npx vitest run src/manager.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Add the RPC contract**

In `src/rpc.ts`:

```ts
export const StreamSettingsSchema = Schema.Struct({
  scale: Schema.Number,
  bitrate: Schema.Number,
})
```

Add `settings: StreamSettingsSchema` to `StateSchema`. Add a method:

```ts
setSettings: {
  input: Schema.toStandardSchemaV1(StreamSettingsSchema),
  output: Schema.toStandardSchemaV1(StateSchema),
},
```

- [ ] **Step 6: Wire storage and the RPC handler**

In `src/index.ts`:

```ts
const SETTINGS_KEY = "stream.settings"
const SHARED_VERSION = 12
```

Create the manager with:

```ts
const manager = new SimulatorManager({
  loadSettings: () => ctx.storage.get(SETTINGS_KEY),
  saveSettings: (settings) =>
    ctx.storage.set(SETTINGS_KEY, {
      scale: settings.scale,
      bitrate: settings.bitrate,
    }),
})
```

Add the handler:

```ts
setSettings: async (input) => manager.setSettings(input.scale, input.bitrate),
```

- [ ] **Step 7: Verification checkpoint**

Run: `npm run typecheck && npm test`
Expected: all tests pass, including the new manager and stream tests.

---

### Task 4: Global Settings page and pane link

**Files:**
- Create: `src/settings-page.tsx`
- Modify: `src/gui.tsx:1-30, 45-85`
- Modify: `src/panel.tsx:780-810`
- Modify: `src/styles.ts` (append styles)
- Modify: `README.md`

**Interfaces:**
- Consumes: `SimulatorRpc` and `setSettings` from Task 3; `DEFAULT_STREAM_SETTINGS`, `SCALE_PRESETS`, `BITRATE_PRESETS` from Task 1.
- Produces: `SimulatorSettingsPage` component and a `SettingsPage` with id `ios-simulator`.

- [ ] **Step 1: Create the settings page**

`src/settings-page.tsx` exports `function SimulatorSettingsPage()`. It uses `usePlugin()`, `ctx.client.rpc(SimulatorRpc)`, and local signals for `settings` (initialized to `DEFAULT_STREAM_SETTINGS`), `saving`, and `error`.

Build the two option lists once:

```tsx
const scaleOptions = SCALE_PRESETS.map((value) => ({
  value: String(value),
  label: `${Math.round(value * 100)}%`,
}))
const bitrateOptions = BITRATE_PRESETS.map((value) => ({
  value: String(value),
  label: `${value / 1_000_000} Mbps`,
}))
```

`onMount` loads `client().state({})` into `settings` and subscribes to `changed` events, updating `settings` from `event.data.state.settings`. `onCleanup` unsubscribes.

`apply(next: StreamSettings)` keeps the previous value, sets the new value optimistically, sets `saving`, clears `error`, awaits `client().setSettings(next)`, adopts the returned `state.settings`, and on failure restores the previous value and sets `error` from `String(cause)`.

Render:

```tsx
<ctx.ui.SettingsLayout
  title="iOS Simulator"
  description="Live screen quality for the simulator pane."
>
  <ctx.ui.SettingsSection
    title="Streaming"
    footer={
      <div>
        <div class="oc-sim-settings-note">
          Changing a value restarts the live stream.
        </div>
        <Show when={error()}>
          {(message) => <div class="oc-sim-settings-error">{message()}</div>}
        </Show>
      </div>
    }
  >
    <ctx.ui.SettingsRow
      id="stream-resolution"
      title="Resolution"
      description="Higher values are sharper but use more bandwidth and GPU."
    >
      <ctx.ui.Select
        label="Resolution"
        options={scaleOptions}
        value={String(settings().scale)}
        onChange={(value) => void apply({ ...settings(), scale: Number(value) })}
        disabled={saving()}
      />
    </ctx.ui.SettingsRow>
    <ctx.ui.SettingsRow
      id="stream-bitrate"
      title="Bitrate"
      description="Higher values preserve detail in motion; lower values use less bandwidth."
    >
      <ctx.ui.Select
        label="Bitrate"
        options={bitrateOptions}
        value={String(settings().bitrate)}
        onChange={(value) => void apply({ ...settings(), bitrate: Number(value) })}
        disabled={saving()}
      />
    </ctx.ui.SettingsRow>
    <ctx.ui.SettingsRow
      id="stream-reset"
      title="Reset to defaults"
      description="Return to 50% resolution and 4 Mbps."
    >
      <ctx.ui.Button
        variant="neutral"
        size="small"
        disabled={saving()}
        onClick={() => void apply(DEFAULT_STREAM_SETTINGS)}
      >
        Reset
      </ctx.ui.Button>
    </ctx.ui.SettingsRow>
  </ctx.ui.SettingsSection>
</ctx.ui.SettingsLayout>
```

- [ ] **Step 2: Register the page and command in `src/gui.tsx`**

Import `SettingsPage` and `SimulatorSettingsPage`. Add:

```tsx
ctx.add(SettingsPage, {
  id: "ios-simulator",
  get title() {
    return "iOS Simulator"
  },
  icon: "monitor",
  entries: [
    { id: "stream-resolution", title: "Stream resolution", description: "Sharpness of the live simulator stream" },
    { id: "stream-bitrate", title: "Stream bitrate", description: "Bandwidth used by the live simulator stream" },
  ],
  render: () => <SimulatorSettingsPage />,
})

ctx.add(Command, {
  id: "settings",
  title: "iOS Simulator Settings",
  description: "Change the live simulator stream resolution and bitrate",
  group: "View",
  keywords: "ios simulator stream resolution bitrate quality",
  run: () => ctx.layout.settings("ios-simulator"),
})
```

- [ ] **Step 3: Add the View menu link in `src/panel.tsx`**

Inside the View menu, after the zoom items:

```tsx
<div class="oc-sim-menu-divider" />
<button
  type="button"
  class="oc-sim-menu-item"
  onClick={() => runMenu(() => ctx.layout.settings("ios-simulator"))}
>
  Stream settings…
</button>
```

- [ ] **Step 4: Add the settings note/error styles**

Append to `src/styles.ts`:

```css
.oc-sim-settings-note {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  line-height: 1.45;
}

.oc-sim-settings-error {
  margin-top: 4px;
  color: #e5484d;
  font-size: 11px;
}
```

- [ ] **Step 5: Document the settings page in `README.md`**

Add a **Stream settings** section under *Using the pane* saying Settings › iOS Simulator controls resolution and bitrate, values persist, and changes restart the live stream.

- [ ] **Step 6: Verification checkpoint**

Run: `npm run typecheck && npm run build`
Expected: PASS, and `dist/gui-experimental.cjs` is rebuilt.

Manual check: open **Settings › iOS Simulator**. Both selects show the current values, Reset is present, and the note is visible.

---

### Task 5: End-to-end verification

**Files:** none.

- [ ] **Step 1: Run the full automated suite**

```sh
npm run typecheck
npm test
npm run build:hid
npm run build
```

Expected: typecheck passes; all tests pass; both native helpers build; the GUI bundle builds.

- [ ] **Step 2: Verify the helper receives the flags**

Run the Step 6 probe from Task 2 with `--scale 0.25 --bitrate 2000000`.
Expected: `streaming started`, non-zero output.

- [ ] **Step 3: Verify the live pane changes resolution**

Open the simulator pane and attach. Then open **Settings › iOS Simulator**, set **Resolution** to **25%**, and return to the pane.
Expected: the pane restarts its stream and the canvas becomes approximately `302 × 656` pixels (previously `604 × 1312`). The image is softer and the stream keeps running.

- [ ] **Step 4: Verify persistence**

Close and reopen Settings. Set Resolution to 75% and Bitrate to 6 Mbps. Reopen Settings and confirm both values are still selected. Reload the OpenCode window and confirm they are still selected.

- [ ] **Step 5: Verify the View menu link**

Open the pane's **View** menu and click **Stream settings…**.
Expected: the global Settings page opens on the **iOS Simulator** page.
