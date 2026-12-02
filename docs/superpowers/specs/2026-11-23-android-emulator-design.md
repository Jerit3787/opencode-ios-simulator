# Android emulator support design

## Intent

Add an Android emulator to the same **Simulator** pane as the iOS simulator, so the user and agent can mirror, tap, swipe, and screenshot an Android emulator without a separate window or tool. Android is a second backend behind the existing pane, not a replacement for the iOS path.

## Why now

The iOS pane is working and the user asked for Android emulator parity. A spike proved the emulator's built-in gRPC API can deliver frames and accept touch input with no extra dependency. This is the smallest useful Android milestone; scrcpy and physical-device support can follow later.

## Spike findings

- The emulator exposes `android.emulation.control.EmulatorController` over HTTP/2 gRPC.
- `streamScreenshot` with `ImageFormat.format=PNG` returns `Image` messages; pixels are in field 4 and are already upright (no vertical flip).
- `streamInputEvent` accepts `InputEvent.touch_event` with repeated `Touch` values (`x`, `y`, `identifier`, `pressure`). A swipe scrolled the Settings app; a tap highlighted a dialog row.
- A headless AVD (`planner_phone`, 1080×2400) booted with `-grpc <port> -grpc-use-token`. The gRPC server bound `127.0.0.1` with token auth; the running discovery file held `grpc.port`, `grpc.token`, `port.serial`, and `avd.name`.
- PNG frames were about 94–330 KB each at 360–540 px width. On this software-configured AVD, a transition produced roughly 15 fps PNG with `-gpu host`; raw RGBA produced roughly 8 fps. Expectations should be “usable emulator mirror”, not iOS-level 60 fps.

## Goals

- Same pane, same session, one attached device at a time.
- List, boot, attach, detach, and shut down Android emulators alongside iOS simulators.
- Live PNG mirror at a configurable width (default 540; presets 360/540/720/1080).
- Direct touch down/move/up with the existing coalesced touch stream.
- Agent tool actions: status, list, attach, boot, detach, shutdown, screenshot, tap, swipe, type, home/back/recents, open URL, launch app, install APK.
- Persist Android width in the existing stream settings.
- Keep the iOS path behavior and its tests green.

## Non-goals

- Physical Android devices (emulator only).
- scrcpy, H.264, or a native surface for Android.
- Android recording, rotation, keyboard/HID keys, and accessibility `describe`/ref taps in v1.
- Screenshot save/annotate via the existing Preview handoff is included; there is no in-pane annotation editor either way.
- Multiple simultaneous Android emulators.
- Creating AVDs from the pane; it lists and boots existing AVDs.
- 60 fps parity with the iOS pane.
- Renaming the plugin id, RPC id, or existing `ios_simulator` tool.

## Anti-goals

- A second Android-only pane that splits the user's attention.
- Restarting or killing an emulator the user launched outside the pane without consent.
- An unauthenticated gRPC port, or exposing the emulator token to the renderer.
- A blocking boot that freezes the pane; boot must be cancellable and show progress.

## Constraints

- macOS is the current host; Android SDK tools live under `ANDROID_HOME` or `~/Library/Android/sdk`.
- The emulator must be launched with `-grpc-use-token` for a local, token-authenticated gRPC port. The `-grpc` flag alone is open and must not be used.
- The existing RPC id remains `ios-simulator`; state and attach inputs gain a platform discriminator.
- The plugin already has one HTTP stream server for iOS; Android gets its own token-gated localhost stream server.
- The GUI plugin cannot mount a native view; Android frames are PNGs decoded with `createImageBitmap` and painted to a canvas.
- The pane must keep the last frame while a stream restarts.

## Approaches

1. **Same pane + emulator gRPC → PNG canvas** (chosen). No extra dependency, proven by spike, unified UX. Video is change-driven and may be 15–30 fps.
2. **Same pane + scrcpy H.264 → existing WebCodecs player**. Smoother, but requires installing or bundling scrcpy and implementing its control protocol. Rejected for v1; can be added behind the same Android backend later.
3. **Separate Android plugin**. Isolates risk and ships sooner, but splits the UI and duplicates the pane. Rejected because the user chose “as well” in the same pane.

## Architecture

### Shared pane, platform backend

Keep `SimulatorManager` as the public facade (RPC and tools still call it). Add an `AndroidManager` for the Android lifecycle and I/O. The facade gains an active `kind: "ios" | "android"` and delegates:

- `list()` returns combined devices with `kind`.
- `attach({ kind, id, boot })` switches backend. `id` is the iOS UDID or the Android AVD name; `boot` defaults to true.
- `state()` returns the active device, display, stream URL, platform status, and shared settings.
- `tap/swipe/type/button/...` branch by kind; iOS paths stay as they are.
- `captureFrame()`/screenshot branches by kind.
- Agent actions still go through the facade's serialized `run()` queue; human touches bypass it as they do on iOS.

`AndroidManager` owns:

- AVD/running-device discovery.
- Emulator launch, boot wait, and shutdown.
- The gRPC screenshot and input sessions.
- The Android HTTP frame stream.
- Native display size for touch mapping.

### New modules

- `src/android/adb.ts` — locate adb/emulator, list AVDs, list running emulators, boot/shutdown, install, launch, open URL, type, native display.
- `src/android/discovery.ts` — parse the newest running-emulator `.ini` and validate `port.serial`, `avd.name`, `grpc.port`, `grpc.token`.
- `src/android/grpc.ts` — minimal gRPC-over-HTTP/2 client for `streamScreenshot`, `getScreenshot`, and `streamInputEvent`; protobuf varint/field helpers; PNG image parsing; touch encoding.
- `src/android/stream.ts` — token-gated `127.0.0.1` HTTP server that fans length-prefixed PNG frames from one gRPC screenshot stream to any pane clients.
- `src/android/manager.ts` — Android state, attach/detach, input stream, screenshot, tool actions.
- `src/android-view.tsx` — canvas player for the PNG stream; coalesces decodes and paints the newest frame.
- `src/android.test.ts` — protobuf, discovery, and image/touch tests.

### Data flow

Video: emulator gRPC `streamScreenshot(PNG, width, height)` → Node `AndroidStream` → `http://127.0.0.1:<port>/android?token=…` (length-prefixed PNGs) → renderer `createImageBitmap` → canvas.

Input: pane pointer events → existing `TouchStream` (serialized tail, coalesced moves) → `AndroidManager` → gRPC `streamInputEvent` → emulator.

Agent: `android_emulator` tool → facade `run()` queue → `AndroidManager` → adb/gRPC.

## Device lifecycle

1. **List:** `emulator -list-avds` gives names. `adb devices` gives running `emulator-<port>` serials. Running devices are matched to AVDs via `adb emu avd name`. A stopped AVD row uses its name as `id`, has no `serial`, and is not booted.
2. **Attach/launch:** `attach({ kind: "android", id: <avd>, boot: true })` is the single entry point. A stopped AVD is launched; a running AVD is attached. The tool’s `boot` action is an alias for attach. The pane’s “Launch emulator…” and the device picker both call the same attach. There is no separate `launchEmulator` RPC.
3. **Launch:** choose a free adb port and a free gRPC port. Spawn:
   `emulator -avd <name> -no-boot-anim -no-audio -gpu host -no-window -port <adb> -grpc <grpc> -grpc-use-token`
   Quick-boot snapshots are left enabled: the first boot is cold, and a graceful shutdown saves `default_boot` for later launches. Measured on `planner_phone`: cold attach ~27 s, snapshot attach ~7 s.
4. **GPU fallback:** if the process exits before gRPC discovery, or no gRPC discovery appears within 30 s, kill only the process this attempt spawned and retry with `-gpu auto`, then `swiftshader_indirect`. The boot timeout is 120 s after discovery; the total launch budget is 180 s.
5. **Cancel:** boot runs with an `AbortController`. A new `cancelBoot` RPC aborts immediately, bypasses the facade’s `run()` queue, kills the emulator only if this attempt launched it, clears the busy state, and returns state. The queued attach rejects with “Boot cancelled”. Retry calls attach again; if the process is still booting, it attaches to it.
6. **Boot wait:** poll `adb -s emulator-<port> shell getprop sys.boot_completed` until `1`, up to 120 s. Show `Booting Android…` with the AVD name and a Cancel action.
7. **Attach:** read the newest `avd/running/*.ini` whose `port.serial` matches, validate the token file, connect the gRPC client, read `wm size`/`wm density`, start the frame server. If the AVD is already running without gRPC, fail with: “Restart this emulator from the pane to enable mirroring.” Do not kill it automatically.
8. **Detach:** close frame/input streams and HTTP clients; leave the emulator running.
9. **Shutdown:** `adb -s <serial> emu kill`; clear state. The pane’s Shut down and the agent’s `shutdown` both use it.
10. **Dispose/reload/quit:** leave pane-launched emulators running. A later attach reconnects through the running discovery file. Only Shut down or cancel-boot kills an emulator.

## gRPC client

Small, dependency-free client over `node:http2`:

- Path prefix `/android.emulation.control.EmulatorController/`.
- Request headers: `content-type: application/grpc`, `te: trailers`, `authorization: Bearer <grpc.token>` when the discovery file provides one.
- Frame format: 1-byte compression flag, 4-byte big-endian length, protobuf payload.
- `streamScreenshot` request: field 1 = format (PNG = 0), field 3 = width, field 4 = height.
- `Image` response: field 1 nested format (width field 3, height field 4, rotation field 2/1), field 4 pixels (PNG bytes).
- `streamInputEvent` request: field 2 = `TouchEvent`; `TouchEvent` field 1 = repeated `Touch` (x=1, y=2, identifier=3, pressure=4). Pressure 1 for contact, 0 for lift.
- `getScreenshot` is the unary equivalent for agent screenshots and pane fallback.

Validate the discovery file: owner is the current user, mode has no group/other bits, size is small, `grpc.port` is 1–65535, and `port.serial` matches the requested emulator.

## Video path

- Request PNG at `androidWidth` (default 540) and proportional height, computed from the native display; e.g., 1080×2400 → 540×1200.
- `AndroidStream` starts one screenshot stream per attached device and broadcasts each PNG as a length-prefixed message to all HTTP clients. Clients that disconnect are dropped; the gRPC stream continues while the emulator is attached.
- The renderer player keeps at most one decode in flight. If a newer PNG arrives while decoding, drop the old one, decode the newest, paint, and close the bitmap. The canvas stays visible while a new stream starts.
- No MP4, no `<video>`, no H.264 for Android v1.
- If the stream is not live yet, the pane uses the existing screenshot fallback (`manager.captureFrame()` → `getScreenshot`) every 200 ms.

## Input path

- Reuse `TouchStream` with an Android dispatcher. Coordinates are native display pixels; the pane sends percent and `AndroidManager` converts with the native display.
- Keep one `streamInputEvent` session open per attached device. On write failure, reopen it and re-send the last known contact lift.
- Single-finger gestures in v1; the protocol supports multi-touch later.
- Agent tap/swipe use the same serialized path; hold is not supported on Android v1.

## State and RPC

Extend the contract:

- `DeviceSchema` gains `id` (stable address: iOS UDID, Android AVD name), `kind: "ios" | "android"`, and optional `udid` (iOS) and `serial` (Android). `attached` uses the same shape. iOS `id` and `udid` are the same value.
- `StateSchema` gains `kind` (active), optional `android: { adb: boolean; emulator: boolean; gRPC: boolean; error?: string }`, and makes `axe` optional.
- `DisplaySchema` is reused: Android native pixels with `scale = density / 160`, orientation `portrait`.
- `StreamSettingsSchema` gains `androidWidth: number` (360–1080, default 540). The existing `scale`/`bitrate` remain iOS fields. The iOS tests that assert an exact `{ scale, bitrate }` object are updated for the new field; iOS behavior itself stays green.
- `attach` input: `{ kind?: "ios" | "android"; id?: string; udid?: string; boot?: boolean }`. `udid` is an iOS compatibility alias for `id`.
- `boot` input: `{ kind?: "ios" | "android"; id?: string; udid?: string }`; it calls attach.
- `shutdown` input: `{ kind?: "ios" | "android"; id?: string; udid?: string }`.
- New `cancelBoot` RPC with empty input, bypassing the action queue.
- `streamUrl` is the Android PNG endpoint for an attached Android device; `streamFallbackUrl` stays iOS-only.
- Bump `SHARED_VERSION`.

## Agent tools

Keep `ios_simulator` iOS-scoped: its `list` filters to iOS rows, its `status` reports “Android emulator attached; use android_emulator” when Android is active, and actions against an Android device are rejected. Add `android_emulator` with actions:

`status`, `list`, `attach`, `detach`, `boot`, `shutdown`, `screenshot`, `tap`, `swipe`, `type`, `button` (`home`/`back`/`recents`), `open_url`, `launch`, `install`.

Both tools call the same facade; each filters devices and guards actions by `kind`. Coordinates are display pixels unless `unit: "percent"`. Screenshots return a PNG plus pixel/point sizes. `describe`, `key`, `rotate`, and recording are not part of v1; the tool description says so. `launch` accepts an Android package name; `install` accepts an APK path.

## Pane UI

- Rename the tab, mobile title, command, and menu item to **Simulator**; keep the plugin/RPC ids.
- Device picker: section headings **iOS Simulators** and **Android Emulators**. The Android section lists AVDs with booted/running state; “Launch emulator…” boots a chosen AVD.
- Device row shows platform and runtime, e.g. `Android · planner_phone (API 36)`.
- iOS keeps Edit/Device/View menus, dock, zoom, and AXe notice.
- Android:
  - Device menu: Home, Back, Recents, Shut down, Launch emulator…, Refresh.
  - Edit menu: Save screenshot, Annotate; no Record.
  - View menu: zoom and Simulator Settings.
  - Dock: Home, Back, Recents, Screenshot, Annotate.
  - No AXe notice; show an Android SDK/adb notice when tools are missing.
- The existing screenshot fallback `<img>` is used until the PNG stream is live.
- Settings page title becomes **Simulator**, with sections **iOS streaming** (existing resolution/bitrate/reset) and **Android streaming** (max width/reset).
- The settings entry ids and page id stay stable; add `android-width`.

## Security

- Launch with `-grpc-use-token`, which binds gRPC to localhost and requires a Bearer token. Never use bare `-grpc`.
- Read the token from the running discovery file; keep it in the server process. Never send it to the renderer.
- Validate discovery file ownership/mode and serial/AVD name before reading.
- The Android HTTP stream binds `127.0.0.1`, uses a random token, and sets CORS like the iOS stream.
- Spawn adb/emulator with argument arrays; validate AVD names against the `emulator -list-avds` output. No shell interpolation of user input.
- Do not kill externally launched emulators unless the user chooses Shut down.

## Error handling

- Missing adb/emulator: Android notice with the SDK path and a link to Android Studio setup.
- Running AVD without gRPC: clear message to restart it from the pane; do not kill it automatically.
- Boot timeout: 120 s after gRPC discovery, with Cancel/Retry. Cancel aborts immediately; Retry attaches if the emulator is still booting, otherwise launches again.
- gRPC/token failure: show the error; keep the pane usable; offer Retry.
- Frame stream death: reconnect with backoff; keep the last frame; fall back to screenshots if no frame arrives for 3 s.
- Input stream death: reopen on the next touch; lift any stale contact first.
- Dispose, reload, and quit close streams but leave the emulator running; a later attach reconnects through discovery. Only Shut down and cancel-boot kill a pane-launched emulator.

## Testing

- Unit tests: protobuf varint/fields, PNG `Image` parsing, touch encoding, discovery parsing/validation, AVD/running-device parsing, `androidWidth` normalization/options, frame reader.
- Manager tests: combined list with `id`/`kind`, platform state, Android settings persistence, attach error when gRPC is missing, cancel-boot semantics (with fake adapters).
- Tool scoping tests: `ios_simulator` filters Android rows and rejects Android actions; `android_emulator` filters iOS rows.
- HTTP stream tests: token gating, frame framing, client disconnect.
- Manual integration with `planner_phone`: boot, attach, pane live, tap, swipe, screenshots, launch Settings, type, home/back/recents, detach, shutdown.
- Existing iOS behavior stays green; tests that assert the exact settings object are updated for `androidWidth`.

## Performance

- Default 540 px wide PNG; presets 360/540/720/1080.
- Change-driven frames; no constant 60 fps promise. The pane decodes the newest frame and drops backlog.
- Input is independent of video; a slow frame must not delay touch.
- The emulator is launched with `-gpu host` first; fall back to `auto`/`swiftshader_indirect` if it fails.

## Milestones

1. Android core: discovery, gRPC client, PNG frame reader, input encoder, tests.
2. Android manager: AVD listing, launch/boot/shutdown, frame stream, input stream, screenshots.
3. Facade/state/RPC: platform discriminator, attach inputs, settings, `SHARED_VERSION`.
4. Pane: device picker, platform-aware menus/dock, PNG canvas player, screenshot fallback.
5. Agent tool: `android_emulator` and app actions.
6. Settings/docs and end-to-end spike on `planner_phone`.

## Calls left to the builder

- Exact retry/backoff timings for the frame and input streams.
- The precise AVD runtime label from `config.ini`/`adb`.
- Whether to show a per-platform icon in the device row beyond text.
- How to lay out the Settings page on narrow panes.
- Where to place the boot Cancel action in the pane while the device picker is closed.

## Builder-check decisions

- Boot is cancellable through a `cancelBoot` RPC that bypasses the serialized action queue; cancel kills only the process that attempt launched.
- `attach` is the single entry for stopped and running AVDs; `boot` is an alias, and there is no separate launch RPC.
- `androidWidth` joins the existing settings object; exact-object tests are updated, iOS behavior stays green.
- `ios_simulator` and `android_emulator` are both platform-scoped.
- Pane-launched emulators survive plugin reload/quit and reattach through discovery.
- GPU fallback triggers on a process exit or no gRPC discovery within 30 s; total launch budget is 180 s.
- Device identity is `id` plus `kind`, with `udid`/`serial` optional aliases.

## Verification of this design

The spike already proved the two risky parts: authenticated gRPC PNG frames and gRPC touch input. The remaining risk is the shared pane refactor, covered by keeping the iOS code path intact and testing the facade with fakes.
