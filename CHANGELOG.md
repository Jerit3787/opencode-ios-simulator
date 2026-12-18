# Changelog

## 0.3.0 (2026-12-19)

- The simulator screen now accepts hardware-keyboard input. Focus the pane
  and type: printable text is batched into `type` RPCs, named keys (Enter,
  Backspace, Delete, arrows, Home/End, Page Up/Down, Escape, Tab) map to iOS
  HID usages or Android keycodes, and Cmd/Ctrl shortcuts for select all, copy,
  cut, paste, undo, and redo match the Edit menu. Shift is preserved for
  Shift+Tab and Shift+Arrow keys.
- Enabled `captureKeys` on the live `ui.surface` so Tab, Escape, and modifier
  shortcuts reach the simulator while the screen has focus; Cmd+Q and Alt+F4
  still pass through to the host. Focused surfaces are focusable and keep
  typing ordered after pending text bursts.
- Upgraded `@opencode/plugin` to 2.6.4 / GUI contract 1.22 across the package
  and GUI manifest, with the GUI tsconfig opting out of the new strict setting
  until the existing CommonJS code is typed.

## 0.2.1 (2026-12-18)

- Fixed trackpad/wheel scrolling glitching when a fast swipe slowed down:
  horizontal scrolls no longer lift and re-anchor mid-drag, which made iOS
  paging snap back partway through and start a second drag, and instead rest
  the virtual finger at the edge like a real swipe. Vertical drags start and
  re-anchor near the opposite safe side so each drag spans most of the screen
  while staying clear of edge system gestures and fixed nav/tab bars.

## 0.2.0 (2026-12-18)

- Restored low display latency for the iOS pane with a raw RGBA surface
  stream. `state()` now exposes `streamSurfaceUrl`; the token-gated loopback
  `/stream-ws` WebSocket decodes the Swift helper's H.264 via ffmpeg into
  pane-sized RGBA frames (short side up to 360 px, 30 fps) and uploads them
  with `Images.CreateSurface`/`Images.UpdateRgba`. Duplicate and congested
  frames are dropped, and taps, drags, and trackpad/wheel scroll drags return
  over the same socket as JSON touch controls instead of an RPC round trip.
  Measured pane display lag fell from ~1.94 s with HLS to ~0.07–0.12 s, with
  ~0.24 s total click-to-visible response.
- Added trackpad two-finger and wheel scrolling over the live simulator
  surface: `ui.surface` `onScroll` deltas become continuous synthetic touch
  drags in both axes, lift after ~120 ms without events (so momentum works),
  and re-anchor when a long drag reaches an edge.
- `gui/plugin.toml` now declares the `network` capability alongside
  `server-write` so the GUI can open the loopback surface WebSocket; if the
  host or socket is unavailable the pane still falls back to HLS then frames.
- The iOS pane can stream live video through OpenCode's native `ui.video`
  player using the HLS endpoint from `src/stream.ts` as a fallback when the
  low-latency surface stream is unavailable. The Swift stream helper gained
  `--keyframe` (one-second keyframes for HLS), ffmpeg remuxes each live stream
  with a silent AAC track (AVPlayer stalls on video-only live HLS), and
  `state()` exposes `streamHlsUrl` alongside the existing H.264/fMP4 and
  surface URLs. When HLS is active, taps, swipes, and live touch are routed
  through a `ui.box` drag wrapper around the video. When the surface stream and
  HLS are unavailable or fail, the screenshot `frame` RPC fallback preloads
  each decoded image and swaps it in only after it finishes loading, removing
  the placeholder flash/flicker between frames.
- Migrated the Desktop GUI to OpenCode 2.6.0's Psychoscript GUI plugin
  format: `gui/plugin.toml` (id `ios-simulator`, contract `1.15`,
  `capabilities = ["server-write", "network"]`) and CommonJS `gui/*.js` modules using
  `@opencode/plugin` `defineWindow` and `@opencode/ui`. Removed the prebuilt
  `dist/gui-experimental.cjs`, Vite/Solid build config and dependencies, old
  TSX GUI components and their DOM tests; `@opencode/plugin` is bumped to
  `2.6.0` and `exports["./gui-experimental"]` now points at
  `./gui/plugin.toml`.
- The live pane mirrors the attached device with native `ui.video` where
  available (iOS HLS) and the screenshot RPC fallback rendered with
  `Images.Load` + `ui.surface` (the 2.6 GUI sandbox has no canvas/WebCodecs).
  Taps, swipes, live touch down/move/up, device picker popover, Edit/Device/View
  menus via `Menu.OpenAsync`, notices, busy overlay with Android boot Cancel,
  dock, zoom, and phone/tablet bezel sizing are preserved with native `ui.*`
  nodes and semantic tokens.
- Add simulator, device lifecycle, mini/popout preview, and screenshot editor
  are now native dialogs opened through `Dialog.Open`. Screenshot annotation
  (pen colours, crop preview/apply, undo/reset, save) is composited by a new
  server `annotateScreenshot` RPC using `node:zlib` PNG decode/encode. Image
  clipboard copy from the old editor is not available in the sandboxed GUI;
  edited screenshots are saved with `saveScreenshot` instead.
- Settings page, `Simulator Settings` / `Open Simulator` commands (including
  `mod+alt+i`), the `session.panel` Simulator menu item, and activity
  auto-open are preserved using `Server.RpcAsync`/`Server.OnEvent`,
  `Layout.OpenPanel`/`OpenSettings`, and `Workspace.PickFileAsync`; settings
  still use the server's `"settings"` session and persist through `ctx.storage`.
- `npm run check` now runs server + GUI typecheck (`typecheck:gui`) and tests;
  the old Vite `build` and `watch` scripts were removed (the GUI loads directly
  from `gui/` with no build step).
- `ios_simulator` gained `restart`, `rename`, `erase`, and `delete` device
  lifecycle actions. Erase and delete require `confirm: true`; attached
  devices are shut down and detached first.
- `android_emulator` gained `restart` and `delete_avd`. Deleting a running AVD
  shuts it down first and requires `confirm: true`.
- The Device menu gained Restart, Rename…, Erase…, Delete…, and Delete AVD…,
  with in-pane rename and destructive-confirmation dialogs. The dialogs consume
  Escape/Tab so closing them does not interrupt the agent.
- Annotate now opens an in-pane screenshot editor for iOS and Android: pen with
  six colours, crop, undo/reset, clipboard copy, and edited-PNG save.
- Android AVDs can now be renamed with `rename_avd` and wiped with `wipe_avd`
  (confirmation required). The Device menu gained Rename AVD… and Wipe data…;
  both operations shut down a running AVD first.
- The View menu gained Mini view and Pop out. They open a floating
  screenshot-polled preview with a mini/popout toggle and Open pane action.
  OpenCode has no native popout-window API, so this uses the dialog layer.
- Simulator state is now session-scoped. Each OpenCode session owns its own
  attached device, stream, HID/touch state, recorder, and launch state; RPC and
  agent tools carry the session ID, and the pane filters its own events.
- Fixed accessibility ref taps. Agent describe now stores AXe's snapshot ID,
  and successful ref and label taps adopt the replacement capture. Previously
  the snapshot was never recorded, so every ref tap failed with “Run the
  describe action before tapping a ref.”
- Started the Rust-native helper migration. `native/rust/` now has a tested
  `sim-protocol` crate and an `opencode-sim-native --protocol-version`
  handshake. The Swift helpers remain the default until each Rust slice passes
  its live gate; `IOS_SIM_HID_BIN` can point the HID client at a Rust build.
- Added the Rust scrcpy sidecar (`sim-android-scrcpy`): it owns the device
  server lifecycle and H.264 demux, with 44 unit and 9 integration tests.
  `IOS_SIM_SCRCPY_BIN` opts into it; the Java scrcpy path stays the default and
  the fallback.
- The Rust `ios-sim-hid` replacement now works end-to-end through the real HID
  client: touch, swipe, buttons, volume, keys, orientation, keyboard, and slow
  animations all passed on a throwaway simulator. It is opt-in with
  `IOS_SIM_HID_BIN`; the Swift helper remains the default.
- Added the Rust accessibility helper (`ios-sim-ax`): 64 tests, AXe-matching
  243/243 Home and 136/136 General trees, ref/label taps, US-ASCII typing,
  screenshots, and a 16/16 JSONL serve check. `IOS_SIM_AX_BIN` opts the
  TypeScript manager into it; AXe remains the default and fallback. The
  multi-call binary exposes it as `opencode-sim-native accessibility`
  (`IOS_SIM_AX_ARGS=accessibility`).
- Fixed a long tap stall in the Rust accessibility helper: replacement-capture
  settling is now capped at 15 seconds instead of retrying for minutes when an
  app launch never produces a stable tree.
- Added the Rust H.264 stream (`ios-sim-stream`): CoreSimulator IOSurface
  capture + VideoToolbox Annex-B output, live-verified at 604×1312 / 58.9 fps
  with zero drops and no AXe link. `IOS_SIM_STREAM_BIN` opts in; fMP4 and Duo
  selected-display streaming stay on the Swift helper. The multi-call binary
  exposes it as `opencode-sim-native stream` (`IOS_SIM_STREAM_ARGS=stream`).
- Fixed slow animations. The installed CoreSimulator runtime ignores the
  helper's string-based `setCADebugOption:` call, so the toggle was a silent
  no-op. It now writes the guest UIKit default and posts its Darwin
  notification, then reads the value back.

- Updated the vendored scrcpy device server to 5.0.1 (Apache-2.0). The video
  packet protocol and the server option names are unchanged from 4.0; the new
  JAR is 733,930 bytes with SHA-256 `764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536`.
  The Android client and the Rust sidecar pin the new version. Live-verified
  on `planner_phone_17`: 49 H.264 frames at 242×540, clean EOF cleanup, and no
  orphaned adb forward.
- Fixed the Psychoscript GUI watchdog timeout: large PNG screenshots now load
  through host `Images.Load` off the UI thread (with `Images.FromEncoded` only
  as a fallback), and live touch RPCs are serialized so the HID helper never
  receives a move before its down.
- Fixed live pane lag: frame polling now uses the persistent HID helper's
  `FBSimulatorControl` JPEG snapshot (~25 ms) with a `simctl` JPEG fallback,
  downscales through `Images.Load({ maxSize: 1200 })`, deduplicates unchanged
  frames with a token, and backs off on errors instead of hammering a shut-down
  simulator with full-resolution PNG captures.
- Live touch now survives simulator shutdowns and reboots. Stale HID helper
  connections (`connectionClosed`) are discarded and the operation is retried
  once with a fresh helper; a failed contact deactivates instead of cascading
  “no active touch” errors, and a successful frame clears stale GUI errors.

## 0.1.0 (2026-12-02)

Initial public release.

- Claude-style live Simulator pane in OpenCode Desktop for iOS simulators and
  Android emulators.
- Shared tap/drag control, a platform-grouped device picker, an Add simulator
  dialog, attach/detach, and device boot.
- iOS H.264/WebCodecs streaming; Android scrcpy, screenrecord, and gRPC PNG
  fallbacks.
- iPhone Duo posture, per-display input, lit-screen screenshots, and
  fold-following recording.
- Agent tools for screenshots, accessibility, taps, typing, keys, rotation,
  appearance, keyboard/clipboard control, builds, logs, crashes, flow capture,
  and lldb debugging.
- Hardware keyboard hidden by default so the on-screen keyboard cannot resize
  the app between the AI's screenshot and its next tap.
