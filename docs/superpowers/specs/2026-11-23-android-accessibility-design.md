# Android accessibility describe and ref taps — design

Status: approved 2026-11-23

## Intent

The agent can drive Android with screenshots and coordinates, but cannot ask
for a structured UI tree or tap a named element. Forms, long lists, and small
targets are unreliable that way. iOS already has `describe` plus ref taps; this
brings the same loop to Android.

## Goals

- Add `android_emulator` action `describe` with `mode: "agent" | "tree"`.
- `agent` returns compact rows with refs, text/content-desc, class, resource-id,
  clickable/focused flags, and pixel bounds.
- `tree` returns every node.
- Add `ref` to `tap`; the ref taps the center of its stored bounds.
- Keep coordinate taps unchanged.

## Non-goals

- Label/id taps on Android in this increment; refs only.
- Pane accessibility UI.
- iOS changes.
- Stable refs across describes.

## Approaches

1. **`uiautomator dump` + XML parse (chosen).** Built in, no new dependency,
   exposes text, descriptions, ids, flags, and bounds. Measured ~2 s for a
   13 KB dump on `planner_phone`.
2. **`dumpsys accessibility` / `dumpsys window`.** Less structured, no reliable
   text+bounds pairs. Rejected.
3. **Appium/Espresso.** Adds a server and dependency for no v1 gain. Rejected.

## Design

- `src/android/accessibility.ts`:
  - `parseUiDump(xml)` reads `<node>` attributes, decodes entities, and parses
    `[left,top][right,bottom]` bounds.
  - `selectUiRows(nodes, agent)` keeps text/content-desc/focused nodes plus
    clickable nodes with ids for agent mode; tree keeps all nodes.
  - `refRows(nodes, snapshot)` assigns `e1…eN` in document order.
  - `tapPoint(bounds)` returns the center.
- `AndroidTools.dumpUi(serial)` runs `uiautomator dump
  /sdcard/window_dump.xml`, `exec-out cat`, and best-effort `rm`, with one
  retry when the dump fails.
- `AndroidBackend.dumpUi(session)` delegates through the runtime.
- `AndroidManager.describe(agent)` parses the dump, assigns refs, stores the
  latest ref map, and returns JSON capped at 80 KB.
- `AndroidManager.tapTarget(ref)` looks up the latest map and calls the existing
  tap path at the bounds center; an unknown ref says to run describe again.
- Detach, reattach, shutdown, and dispose clear the ref map.
- `SimulatorManager.describe/tapTarget` route to Android when attached.
- `android_emulator` gains `describe`, `mode`, and `ref`; its description no
  longer lists accessibility describe as unsupported.
- No RPC/schema change; `SHARED_VERSION` stays 15.

## Trade-off

Describe costs about two seconds and can fail while the UI is animating (one
retry). Refs are valid only for the latest describe; a UI change needs a fresh
describe. The tree is capped at 80 KB.
