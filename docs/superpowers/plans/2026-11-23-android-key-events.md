# Android Key Events Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `android_emulator` press named keys and raw Android keycodes through adb.

**Architecture:** One pure key map, then thin delegation through adb → runtime → manager → facade, then the tool action. Android stays on the existing adb `input keyevent` path; iOS keeps its HID path.

**Tech Stack:** TypeScript, Vitest, adb.

**Spec:** `docs/superpowers/specs/2026-11-23-android-key-events-design.md`

## Global Constraints

- No new dependencies.
- Named keys: enter, tab, escape, backspace, delete, space, up, down, left, right, home, back, recents, menu, search, volume_up, volume_down, mute, power, camera, media_play_pause, media_next, media_previous, media_stop, page_up, page_down, move_home, move_end.
- Raw keycode range: 1–999 inclusive.
- Exactly one of `key` or `keycode` is required.
- No pane keyboard, key down/up, long-press, or modifier combos.
- No git repository: record progress in `.superpowers/sdd/2026-11-23-android-video/progress.md`, no commits.

## Review Focus

- Unknown or missing keys fail before adb runs, with a clear message.
- Raw keycodes outside 1–999 and non-integers are rejected.
- An attached Android device gets the key; the iOS path is unchanged.
- The tool description no longer claims key events are unsupported.
- A real Enter/Backspace/arrow press reaches the emulator.

---

### Task 1: Pure key map and validation

**Files:**
- Create: `src/android/keys.ts`
- Test: `src/android/keys.test.ts`

**Interfaces:**
- Produces: `ANDROID_KEYCODES`, `AndroidKeyName`, `isAndroidKeyName(value)`, `parseAndroidKey({ key?, keycode? }): number`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import {
  ANDROID_KEYCODES,
  isAndroidKeyName,
  parseAndroidKey,
} from "./keys"

describe("ANDROID_KEYCODES", () => {
  it("maps the documented names", () => {
    expect(ANDROID_KEYCODES.enter).toBe(66)
    expect(ANDROID_KEYCODES.tab).toBe(61)
    expect(ANDROID_KEYCODES.backspace).toBe(67)
    expect(ANDROID_KEYCODES.delete).toBe(112)
    expect(ANDROID_KEYCODES.up).toBe(19)
    expect(ANDROID_KEYCODES.right).toBe(22)
    expect(ANDROID_KEYCODES.media_play_pause).toBe(85)
  })
})

describe("parseAndroidKey", () => {
  it("accepts a named key", () => {
    expect(parseAndroidKey({ key: "enter" })).toBe(66)
  })

  it("accepts a raw keycode", () => {
    expect(parseAndroidKey({ keycode: 66 })).toBe(66)
  })

  it("normalizes case and whitespace", () => {
    expect(parseAndroidKey({ key: " Enter " })).toBe(66)
  })

  it("requires exactly one input", () => {
    expect(() => parseAndroidKey({})).toThrow("exactly one")
    expect(() => parseAndroidKey({ key: "enter", keycode: 66 })).toThrow(
      "exactly one",
    )
  })

  it("rejects unknown names", () => {
    expect(isAndroidKeyName("nope")).toBe(false)
    expect(() => parseAndroidKey({ key: "nope" })).toThrow("Unknown Android key")
  })

  it("rejects out-of-range and fractional keycodes", () => {
    expect(() => parseAndroidKey({ keycode: 0 })).toThrow("1 and 999")
    expect(() => parseAndroidKey({ keycode: 1000 })).toThrow("1 and 999")
    expect(() => parseAndroidKey({ keycode: 66.5 })).toThrow("1 and 999")
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android/keys.test.ts`
Expected: FAIL because `./keys` does not exist.

- [ ] **Step 3: Implement `src/android/keys.ts`**

Map each named key to its Android keycode (values above), export `AndroidKeyName`, and implement `parseAndroidKey` with trim/lowercase normalization and the 1–999 integer check.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/android/keys.test.ts`
Expected: PASS.

---

### Task 2: adb, runtime, backend, manager, facade

**Files:**
- Modify: `src/android/adb.ts`
- Modify: `src/android/types.ts`
- Modify: `src/android/runtime.ts`
- Modify: `src/android/manager.ts`
- Modify: `src/manager.ts`
- Test: `src/android/adb.test.ts`, `src/android/runtime.test.ts`, `src/android/manager.test.ts`, `src/manager-android.test.ts`

**Interfaces:**
- Consumes: `parseAndroidKey` is only used by the tool, not these layers.
- Produces:
  - `AndroidTools.key(serial: string, keycode: number): Promise<void>`
  - `AndroidBackend.key(session, keycode: number): Promise<void>`
  - `AndroidRuntime.key(session, keycode: number): Promise<void>`
  - `AndroidManager.key(keycode: number): Promise<void>`
  - `SimulatorManager.key(keycode: number)` routes to Android when attached.

- [ ] **Step 1: Write the failing tests**

Add to `adb.test.ts`: `key("emulator-5554", 66)` runs `["-s","emulator-5554","shell","input","keyevent","66"]`.
Add to `runtime.test.ts`: `runtime.key(session, 66)` calls `tools.key("emulator-5554", 66)`.
Add to `manager.test.ts`: `manager.key(66)` calls `backend.key(session, 66)`.
Add to `manager-android.test.ts`: with Android attached, `manager.key(66)` records keycode 66.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/adb.test.ts src/android/runtime.test.ts src/android/manager.test.ts src/manager-android.test.ts`
Expected: FAIL because `key` is missing.

- [ ] **Step 3: Implement the delegation**

`adb.key` runs `input keyevent <code>`. Add `key` to `RuntimeTools` and `AndroidBackend`. `AndroidRuntime.key` delegates to `tools.key`; `AndroidManager.key` requires a session and delegates to `backend.key`. In `SimulatorManager.key`, if `androidAttached`, call `this.android!.key(keycode)` and return; otherwise keep the existing iOS HID path. Update every fake backend in tests to include `key`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: the same four files.
Expected: PASS.

---

### Task 3: Tool action, docs, real verification

**Files:**
- Modify: `src/android-tool.ts`
- Modify: `src/android-tool.test.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-23-android-key-events-design.md` if a detail changed
- Modify: `.superpowers/sdd/2026-11-23-android-video/progress.md`

**Interfaces:**
- Consumes: `parseAndroidKey`, `SimulatorManager.key`.
- Produces: `android_emulator` action `key` with `key`/`keycode`.

- [ ] **Step 1: Write the failing tool tests**

Add to `android-tool.test.ts`:
- `{ action: "key", key: "enter" }` dispatches `manager.key(66)`.
- `{ action: "key", keycode: 66 }` dispatches 66.
- `{ action: "key" }` throws "exactly one".
- The tool description no longer contains "key events".

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android-tool.test.ts`
Expected: FAIL because `key` is not an action.

- [ ] **Step 3: Implement the tool action**

Add `key` to `actions`, `key?: string` and `keycode?: number` to `Input`, and JSON-schema properties (`key` enum from `ANDROID_KEYCODES`, `keycode` integer 1–999). In the switch, call `requireAndroid`, `parseAndroidKey`, `manager.key(code)`, and return `Pressed <name|keycode>.` Update the description to remove "key events" from the unsupported list.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/android-tool.test.ts`
Expected: PASS.

- [ ] **Step 5: Update README and run the full checks**

Mention the `key` action in the Android tool list. Run:
`npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 6: Verify on the real emulator**

With `planner_phone` attached, press Enter, Backspace, and Right through the new action; take a screenshot before/after to confirm focus or text changed. Record the evidence in the ledger.
