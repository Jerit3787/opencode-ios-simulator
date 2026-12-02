# Android key events — design

Status: approved 2026-11-23

## Intent

The `android_emulator` tool can type text and press Home/Back/Recents, but the
agent cannot press Enter, Tab, Escape, Backspace, Delete, arrows, or media and
volume keys. Agents need those keys to submit forms, dismiss dialogs, move
focus, and navigate lists without coordinate taps.

## Goals

- Add an `android_emulator` action `key` with a small, documented set of named
  keys and a raw Android keycode escape hatch.
- Keep Android input on one path: adb `input keyevent`, already used by the
  Home/Back/Recents buttons.
- Validate keys before touching the device so a bad name fails clearly.

## Non-goals

- Pane keyboard capture or physical keyboard forwarding.
- Key down/up, long-press, or modifier combinations (Shift+Tab, Ctrl+A).
- Changing the existing `type`, `button`, `tap`, or `swipe` actions.
- iOS behavior.

## Approaches

1. **adb `input keyevent <code>` (chosen).** Extends the existing button path,
   works whenever adb works, and needs no new dependency. A press is atomic
   down+up, so no combos.
2. **Emulator gRPC `sendKey`.** Supports down/up and W3C key names, but needs
   new protobuf messages and an RPC path, and the gRPC port can be unavailable
   while adb is fine. Rejected for this increment.
3. **scrcpy control channel.** scrcpy is deliberately video-only here; adding
   control would create a second input protocol. Rejected.

## Design

- `src/android/keys.ts` owns the mapping:
  - `enter`, `tab`, `escape`, `backspace`, `delete`, `space`, `up`, `down`,
    `left`, `right`, `home`, `back`, `recents`, `menu`, `search`,
    `volume_up`, `volume_down`, `mute`, `power`, `camera`,
    `media_play_pause`, `media_next`, `media_previous`, `media_stop`,
    `page_up`, `page_down`, `move_home`, `move_end`.
  - `keycode` accepts a raw integer from 1 to 999.
  - Exactly one of `key`/`keycode` is required.
- `AndroidTools.key(serial, keycode)` runs
  `adb -s <serial> shell input keyevent <keycode>`.
- `AndroidBackend.key(session, keycode)` and `AndroidRuntime.key` delegate.
- `AndroidManager.key(keycode)` delegates to the backend.
- `SimulatorManager.key` routes to Android when an Android emulator is
  attached; iOS keeps its existing HID path.
- `android_emulator` gains `key` and `keycode` fields and an action `key`.
  Its description no longer lists key events as unsupported.
- No shared RPC/state change, so `SHARED_VERSION` stays 15.

## Tests

- Name-to-code map, raw code bounds, and exactly-one validation.
- adb command construction.
- Runtime delegation.
- Manager delegation.
- Tool dispatch and error text.

## Left to the builder

Exact key-name set above, error wording, and whether to reuse the iOS keycode
action shape. Use TDD; update README and the Android tool description.
