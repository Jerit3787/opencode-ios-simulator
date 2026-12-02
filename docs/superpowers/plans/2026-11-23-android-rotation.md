# Android Rotation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rotate Android emulators from the agent tool and pane, with a correctly sized video stream.

**Architecture:** Pure rotation math, then adb `wm` commands, then runtime/manager display refresh and video restart, then the facade/tool/pane. Android stays on adb; iOS rotation is untouched.

**Tech Stack:** TypeScript, Vitest, adb.

**Spec:** `docs/superpowers/specs/2026-11-23-android-rotation-design.md`

## Global Constraints

- Rotation indices: 0, 1, 2, 3 (0°/90°/180°/270°).
- Commands: `wm fixed-to-user-rotation enabled`, `wm user-rotation lock <index>`.
- Oriented display swaps width/height for indices 1 and 3.
- No new dependencies, no RPC schema change, `SHARED_VERSION` stays 15.
- No git repository: record progress in `.superpowers/sdd/2026-11-23-android-video/progress.md`, no commits.

## Review Focus

- A left rotate from 0 wraps to 3; a right rotate from 3 wraps to 0.
- A portrait-locked launcher still rotates.
- The pane aspect ratio, touch mapping, and video source all use the oriented size.
- A failed video restart surfaces an error instead of silently keeping a stale portrait stream.
- iOS rotation remains unchanged.

---

### Task 1: Pure rotation math and adb commands

**Files:**
- Create: `src/android/rotation.ts`
- Test: `src/android/rotation.test.ts`
- Modify: `src/android/adb.ts`
- Test: `src/android/adb.test.ts`

**Interfaces:**
- Produces: `AndroidRotation`, `parseAndroidRotation(output)`, `nextAndroidRotation(current, direction)`, `orientAndroidDisplay(display, rotation)`, `AndroidTools.rotation(serial)`, `AndroidTools.setRotation(serial, rotation)`.

- [ ] **Step 1: Write the failing tests**

`rotation.test.ts`:
```ts
expect(parseAndroidRotation("lock 1")).toBe(1)
expect(parseAndroidRotation("free 0")).toBe(0)
expect(parseAndroidRotation("garbage")).toBe(0)
expect(nextAndroidRotation(0, "right")).toBe(1)
expect(nextAndroidRotation(3, "right")).toBe(0)
expect(nextAndroidRotation(0, "left")).toBe(3)
expect(orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 1))
  .toEqual({ width: 2400, height: 1080, density: 420 })
expect(orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 2))
  .toEqual({ width: 1080, height: 2400, density: 420 })
```

`adb.test.ts`: `rotation` parses `lock 1`; `setRotation(serial, 1)` runs the two `wm` commands in order.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/rotation.test.ts src/android/adb.test.ts`
Expected: FAIL because the module/methods are missing.

- [ ] **Step 3: Implement**

Add the pure helpers. Add `AndroidTools.rotation` and `setRotation` using `this.run`/`this.require`.

- [ ] **Step 4: Run the tests to verify they pass**

Run the same command. Expected: PASS.

---

### Task 2: Runtime, backend, manager, facade

**Files:**
- Modify: `src/android/types.ts`
- Modify: `src/android/runtime.ts`
- Modify: `src/android/manager.ts`
- Modify: `src/manager.ts`
- Test: `src/android/runtime.test.ts`, `src/android/manager.test.ts`, `src/manager-android.test.ts`

**Interfaces:**
- Produces: `AndroidBackend.rotate(session, direction): Promise<AndroidDisplay>`, `AndroidRuntime.rotate`, `AndroidManager.rotate`, Android routing in `SimulatorManager.rotate`.
- Consumes: Task 1 helpers.

- [ ] **Step 1: Write the failing tests**

- Runtime: with `rotation: async () => 0`, `setRotation` recording, `display: async () => ({1080,2400,420})`, and `sleep: async () => undefined`, `runtime.rotate(session, "right")` returns `{2400,1080,420}` and records rotation 1. A left rotate from 0 records 3.
- Manager: fake backend `rotate` returns `{2400,1080,420}`; `manager.rotate("right")` updates `state().display` and starts a second video source.
- Facade: with Android attached, `manager.rotate("left")` calls the Android backend.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/runtime.test.ts src/android/manager.test.ts src/manager-android.test.ts`
Expected: FAIL because `rotate` is missing.

- [ ] **Step 3: Implement**

Add `RuntimeTools.rotation/setRotation`, `AndroidBackend.rotate`, `AndroidRuntime.rotate` (read, apply, `await this.sleep(350)`, read display, orient), `AndroidManager.rotate` (update `session.display`, `restartFrames`), and route `SimulatorManager.rotate` to Android. Update fake backends with `rotate`.

- [ ] **Step 4: Run the tests to verify they pass**

Run the same command. Expected: PASS.

---

### Task 3: Tool, pane, docs, real verification

**Files:**
- Modify: `src/android-tool.ts`, `src/android-tool.test.ts`
- Modify: `src/panel.tsx`, `src/panel-stream.ts`, `src/panel-stream.test.ts`
- Modify: `src/manager.ts` (orientation)
- Modify: `README.md`, ledger

**Interfaces:**
- Consumes: Task 2 `SimulatorManager.rotate`.
- Produces: `android_emulator` action `rotate`, pane rotate enabled for Android, `supportsRotation(kind, name)`.

- [ ] **Step 1: Write the failing tests**

- Tool: `{ action: "rotate", direction: "left" }` calls `manager.rotate("left")` and reports the new size; the description no longer lists rotation as unsupported.
- Panel helper: `supportsRotation("android", "planner_phone")` is true; `supportsRotation("ios", "iPhone 17")` is false; `supportsRotation("ios", "iPhone Duo")` is true.
- State orientation: an Android display wider than tall reports `"landscape"` (manager test).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android-tool.test.ts src/panel-stream.test.ts src/manager-android.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Add the action/schema/dispatch and description. Add `supportsRotation` and use it for `canRotate`. Derive Android state orientation from width/height. Update README and the tool description.

- [ ] **Step 4: Run the tests to verify they pass**

Run the same command. Expected: PASS.

- [ ] **Step 5: Full checks**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 6: Real verification**

Boot `planner_phone` headless. Rotate right, confirm `screencap` is 2400×1080; rotate left, confirm 1080×2400. Record evidence and shut the emulator down.
