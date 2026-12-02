# Android rotation — design

Status: approved 2026-11-23

## Intent

The agent and the pane can rotate iOS Duo devices, but not Android emulators.
Rotation is needed to test landscape layouts and to drive apps that only expose
controls in landscape.

## Goals

- Add an `android_emulator` action `rotate` with `direction: "left" | "right"`.
- Enable the existing pane rotate button for Android.
- Update the display size, video source, stream URL, touch mapping, and state
  orientation so the pane shows a correctly shaped landscape screen.
- Rotate reliably even when the launcher or app requests portrait.

## Non-goals

- Auto-rotate sensor simulation or per-app orientation policies.
- Rotating physical Android devices.
- Changing iOS rotation.
- Resetting the orientation automatically on detach.

## Approaches

1. **`wm fixed-to-user-rotation enabled` + `wm user-rotation lock N`
   (chosen).** Measured on `planner_phone`: `adb emu rotate` returned OK but did
   not rotate while the launcher requested portrait; the `wm` pair produced a
   real 2400×1080 screenshot. Trade-off: it overrides app orientation locks
   while active.
2. **`adb emu rotate`.** Simpler, but unreliable with portrait-locked apps and
   it did nothing in the measured case. Rejected.
3. **gRPC display configuration.** Controls logical displays, not device
   rotation. Rejected.

## Design

- `src/android/rotation.ts`:
  - `AndroidRotation = 0 | 1 | 2 | 3`.
  - `parseAndroidRotation("lock 1")` → 1, with 0 as the safe default.
  - `nextAndroidRotation(current, direction)`.
  - `orientAndroidDisplay(display, rotation)` swaps width/height for 1 and 3.
- `AndroidTools.rotation(serial)` reads `wm user-rotation`;
  `setRotation(serial, rotation)` enables fixed-to-user-rotation and locks the
  requested index.
- `AndroidBackend.rotate(session, direction)` returns the new oriented display.
- `AndroidRuntime.rotate` reads the current index, applies left/right, waits for
  the display to settle, and returns the oriented `wm size`.
- `AndroidManager.rotate` updates the session display, restarts the video source
  (new stream epoch/URL), and notifies.
- `SimulatorManager.rotate` routes to Android when attached; the pane rotate
  button is enabled for Android; `android_emulator` gains the action.
- Android state orientation is derived from width > height instead of being
  hardcoded to portrait.
- No shared RPC schema change; `SHARED_VERSION` stays 15.

## Trade-off

Forcing rotation overrides app orientation locks while active. That is required
to rotate the launcher and portrait-locked apps; the device stays in the chosen
orientation until rotated back.
