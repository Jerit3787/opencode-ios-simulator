# Android Accessibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `android_emulator` describe the UI tree and tap elements by ref.

**Architecture:** A pure XML parser/filter, then adb `uiautomator dump`, then runtime/manager/facade, then the tool action. Refs are snapshot-scoped in the manager.

**Tech Stack:** TypeScript, Vitest, adb, uiautomator.

**Spec:** `docs/superpowers/specs/2026-11-23-android-accessibility-design.md`

## Global Constraints

- Agent rows: text/content-desc/focused nodes plus clickable nodes with ids; tree: all nodes.
- Refs: `e1…eN`, latest describe only; unknown refs instruct a fresh describe.
- `tap` keeps x/y and adds `ref`.
- No new dependencies, no RPC change, `SHARED_VERSION` stays 15.
- No git repository: record progress in `.superpowers/sdd/2026-11-23-android-video/progress.md`, no commits.

## Review Focus

- Nested Settings rows: tapping a text child's center hits the clickable parent.
- Escaped XML entities and multiline text decode correctly.
- Ref taps use display pixels and work after rotation.
- A stale/unknown ref fails clearly instead of tapping the wrong place.
- A failed dump retries once, then reports a useful error.

---

### Task 1: Pure parser, filtering, refs, tap point

**Files:**
- Create: `src/android/accessibility.ts`
- Test: `src/android/accessibility.test.ts`

**Interfaces:**
- Produces: `AndroidUiNode`, `AndroidUiRef`, `parseUiDump(xml)`, `selectUiRows(nodes, agent)`, `refRows(nodes, snapshot)`, `tapPoint(bounds)`.

- [ ] **Step 1: Write the failing tests**

Use a compact XML fixture with:
- nested containers and a text child inside a clickable parent;
- `text="Network &amp; internet"`;
- `content-desc="Profile picture, double tap to open Google Account"`;
- `focused="true"` with empty text;
- a node with a bad/missing bounds string that must be skipped;
- bounds `[189,770][625,841]`.

Assert:
- text and entities decode;
- agent rows include the text child, the content-desc node, and the focused field;
- tree includes container nodes;
- refs are `e1`, `e2`, …
- `tapPoint({left: 189, top: 770, right: 625, bottom: 841})` is `{x: 407, y: 805.5}`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android/accessibility.test.ts`
Expected: FAIL because the module is missing.

- [ ] **Step 3: Implement the parser**

Regex the `<node …>` tags, parse attributes, decode `&amp; &quot; &lt; &gt; &#10; &#39;` and numeric entities, parse bounds, skip invalid nodes. Implement the agent filter, sequential refs, and center point.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/android/accessibility.test.ts`
Expected: PASS.

---

### Task 2: adb dump, runtime, backend, manager, facade

**Files:**
- Modify: `src/android/adb.ts`, `src/android/types.ts`, `src/android/runtime.ts`, `src/android/manager.ts`, `src/manager.ts`
- Test: `src/android/adb.test.ts`, `src/android/runtime.test.ts`, `src/android/manager.test.ts`, `src/manager-android.test.ts`

**Interfaces:**
- Produces: `AndroidTools.dumpUi(serial)`, `AndroidBackend.dumpUi(session)`, `AndroidRuntime.dumpUi`, `AndroidManager.describe(agent)`, `AndroidManager.tapTarget(ref)`, Android routing in `SimulatorManager.describe/tapTarget`.

- [ ] **Step 1: Write the failing tests**

- adb: `dumpUi` runs `shell uiautomator dump /sdcard/window_dump.xml`, `exec-out cat /sdcard/window_dump.xml`, and `shell rm -f`.
- runtime: `dumpUi` delegates to `tools.dumpUi`.
- manager: fake backend `dumpUi` returns the fixture; `manager.describe(true)` returns JSON containing `e1` and the Settings text; `manager.tapTarget("e1")` sends a touch at the expected center; an unknown ref rejects with "describe again"; `manager.describe(false)` includes container nodes.
- facade: with Android attached, `manager.describe(true)` and `manager.tapTarget({ ref: "e1" })` route to Android.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/android/adb.test.ts src/android/runtime.test.ts src/android/manager.test.ts src/manager-android.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Add `dumpUi` to adb/runtime/backend. In `AndroidManager`, hold the latest ref map, parse the dump in `describe`, cap output at 80 KB, clear the map on detach/release/shutdown/dispose, and implement `tapTarget` via `tap(x, y, "points")`. Route the facade methods to Android.

- [ ] **Step 4: Run the tests to verify they pass**

Run the same command. Expected: PASS.

---

### Task 3: Tool, docs, real verification

**Files:**
- Modify: `src/android-tool.ts`, `src/android-tool.test.ts`
- Modify: `README.md`, ledger

**Interfaces:**
- Consumes: `SimulatorManager.describe/tapTarget`.
- Produces: `android_emulator` action `describe`, `mode`, `ref` tap.

- [ ] **Step 1: Write the failing tool tests**

- `{ action: "describe" }` calls `manager.describe(true)` and returns its text.
- `{ action: "describe", mode: "tree" }` calls `manager.describe(false)`.
- `{ action: "tap", ref: "e4" }` calls `manager.tapTarget({ ref: "e4" })`.
- `{ action: "tap" }` with no x/y/ref throws.
- The description no longer lists accessibility describe as unsupported.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/android-tool.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Add `describe` to actions, `mode` and `ref` to the schema/input, dispatch both actions, and update the tool description.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/android-tool.test.ts`
Expected: PASS.

- [ ] **Step 5: Full checks**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 6: Real verification**

Boot `planner_phone` headless, open Settings, attach the manager, describe agent mode, tap the "Search settings" ref, and describe again to confirm a search field/focused text field. Record evidence, reset and shut down.
