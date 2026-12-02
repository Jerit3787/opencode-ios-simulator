# Simulator Controls and Compact UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Claude-style compact device picker and Device/Edit menus, with working simulator controls.

**Architecture:** Pure picker grouping and menu helpers, then RPC/backend controls (simctl, AXe, native CoreSimulator), then the pane UI. Host-only keyboard/animations use the existing native helper.

**Tech Stack:** TypeScript, Vitest, simctl, AXe, Swift/CoreSimulator, Solid.

**Spec:** `docs/superpowers/specs/2026-11-24-simulator-controls-design.md`

## Global Constraints

- Preserve existing screenshot/annotate/record actions and Android behavior.
- No new npm dependencies.
- `SHARED_VERSION` 16 for the new RPC/settings fields.
- Compact picker sections: Booted / Available (will boot); Android Running / Stopped.
- Edit shortcuts use AXe Command modifier 227; Shift 225.
- No git repository: record progress in `.superpowers/sdd/2026-11-23-android-video/progress.md`.

## Review Focus

- Switching devices from the compact picker still starts the right stream.
- A stale attach picker never overlaps a menu.
- Appearance/status bar labels reflect the device, not a cached default.
- Paste with Mac clipboard enabled sends text before Cmd+V.
- Keyboard/animations report a clear error when the native helper is unavailable.

---

### Task 1: Compact picker

**Files:**
- Modify: `src/panel-stream.ts`, `src/panel-stream.test.ts`
- Modify: `src/panel.tsx`, `src/styles.ts`, `src/styles.test.ts`

**Interfaces:**
- Produces: `groupDevices(devices, kind)` returning `{ booted, available }`, and `pickerButton` compact rows.

- [ ] **Step 1: Write the failing grouping test**

```ts
expect(groupDevices([
  { kind: "ios", booted: true, name: "iPhone 17" },
  { kind: "ios", booted: false, name: "iPad Air" },
  { kind: "android", booted: false, name: "planner_phone" },
], "ios")).toEqual({
  booted: [expect.objectContaining({ name: "iPhone 17" })],
  available: [expect.objectContaining({ name: "iPad Air" })],
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/panel-stream.test.ts`

- [ ] **Step 3: Implement `groupDevices` and rewrite the picker**

Sections `Booted` / `Available (will boot)` and Android `Running` / `Stopped`; rows show name + runtime + check; footer Add/Detach/Shut down/Refresh.

- [ ] **Step 4: Run tests, typecheck, build**

Run: `npx vitest run src/panel-stream.test.ts src/styles.test.ts && npm run typecheck && npm run build`

---

### Task 2: Compact menu shell

**Files:**
- Modify: `src/panel.tsx`, `src/styles.ts`, `src/styles.test.ts`, `src/panel-stream.ts`, `src/panel-stream.test.ts`

**Interfaces:**
- Produces: compact menu rows with `.oc-sim-menu-value`, `.oc-sim-menu-shortcut`, submenu state helpers.

- [ ] **Step 1: Write failing popover/submenu tests**

Test that opening/clicking a submenu keeps the parent menu open and that closing a menu clears the submenu.

- [ ] **Step 2: Implement the shell**

Add Appearance/Keyboard/Status bar rows with chevrons and a nested submenu panel; add shortcut hints to Edit rows. Keep existing actions.

- [ ] **Step 3: Run tests, typecheck, build**

Run: `npx vitest run src/panel-stream.test.ts src/styles.test.ts && npm run typecheck && npm run build`

---

### Task 3: Device controls RPC

**Files:**
- Modify: `src/simctl.ts`, `src/manager.ts`, `src/rpc.ts`, `src/index.ts`, `src/settings.ts`
- Test: `src/simctl.test.ts`, `src/manager.test.ts`, `src/settings.test.ts`

**Interfaces:**
- Produces: `deviceOptions`, `setAppearance`, `setStatusBar`, `addMedia`, `keyCombo`, `clipboard`, `paste`, `macClipboard`.

- [ ] **Step 1: Write failing tests**

- `simctl` appearance/status bar/media command construction.
- Status-bar output mapping to live/9:41/9:41-full/custom.
- `setSettings` persists `macClipboard`.
- Clipboard get/send and paste order (send then Cmd+V).

- [ ] **Step 2: Implement backend + RPC**

Appearance `simctl ui`; status bar `simctl status_bar`; media `simctl addmedia`; clipboard `pbcopy/pbpaste`; key combo via AXe; paste syncs then sends Cmd+V. Add RPC schemas/handlers and bump `SHARED_VERSION` to 16.

- [ ] **Step 3: Run tests, typecheck, build**

Run: `npm test && npm run typecheck && npm run build`

---

### Task 4: Native keyboard and slow animations

**Files:**
- Modify: `native/hid-helper.swift`, `src/hid.ts`, `src/manager.ts`, `src/rpc.ts`, `src/index.ts`
- Test: `src/hid.test.ts` (new, protocol fake), `src/manager.test.ts`

**Interfaces:**
- Produces: `HidHelper.keyboard(enabled)`, `HidHelper.slowAnimations(enabled)`, `HidHelper.slowAnimationsEnabled()`; RPC `setHardwareKeyboard`, `setSlowAnimations`; `deviceOptions.slowAnimations`.

- [ ] **Step 1: Write failing tests**

A fake HID child records `keyboard`/`slowAnimations` ops; manager returns `slowAnimations` in device options and surfaces helper errors.

- [ ] **Step 2: Implement native ops**

Import CoreSimulator; call `setHardwareKeyboardEnabled(_:keyboardType:error:)` and `setCADebugOption("slow-animations", enabled:)`; add `getCADebugOption`. Rebuild `bin/ios-sim-hid`.

- [ ] **Step 3: Run tests, typecheck, build, rebuild helper**

Run: `npm test && npm run typecheck && npm run build && npm run build:hid`

---

### Task 5: Wire compact menus to controls

**Files:**
- Modify: `src/panel.tsx`, `src/android-tool.ts` only if shared settings change.
- Test: `src/panel-stream.test.ts`, `src/styles.test.ts`

- [ ] **Step 1: Wire Appearance/Keyboard/Media/Animations/Status bar and Edit actions**

Fetch `deviceOptions` when the Device menu opens; update labels after each action. Edit calls `keyCombo`/`paste`; Media calls `ctx.desktop.pick` then `addMedia`.

- [ ] **Step 2: Full checks**

Run: `npm test && npm run typecheck && npm run build`

- [ ] **Step 3: Real verification**

Attach the booted iPhone 17; switch appearance, set the 9:41 status bar, toggle the software keyboard and slow animations, add a photo, and verify copy/paste/clipboard. Record evidence.
