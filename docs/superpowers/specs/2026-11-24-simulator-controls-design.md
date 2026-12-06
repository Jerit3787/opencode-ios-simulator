# Simulator controls and compact device UI — design

Status: approved 2026-11-24

## Intent

The pane should feel like Claude's iOS Simulator tab: a compact device picker
and menus for the controls people use while testing. Today the picker is a
large card, the Device menu lacks Appearance/Keyboard/Media/Animations/Status
bar, and the Edit menu has no text editing or clipboard actions.

## Goals

- Compact picker grouped by `Booted` / `Available (will boot)` (Android:
  `Running` / `Stopped`), with name, runtime, current-device check, and footer
  actions Add simulator, Detach, Shut down, Refresh.
- Compact Device menu:
  - Appearance (Light/Dark)
  - Keyboard (show software keyboard / use hardware keyboard)
  - Add photos, videos, or files…
  - Slow animations
  - Status bar (Live / 9:41 / 9:41 full signal and battery)
  - Home, Lock, Rotate, Shut down
  - Add simulator, Refresh devices
- Compact Edit menu:
  - Undo, Redo, Cut, Copy, Paste, Delete, Select all with shortcut hints
  - Use Mac clipboard when pasting (persisted)
  - Get clipboard / Send clipboard
- All controls best-effort: unavailable ones report a clear error.

## Non-goals

- Android appearance/status-bar/media controls in this pass.
- Replacing the existing screenshot/annotation/recording actions.
- Third-party simulator dependencies.

## Approaches

1. **CoreSimulator native helper + simctl + AXe (chosen).**
   - Appearance and status bar: `simctl ui` / `simctl status_bar`.
   - Media: `simctl addmedia` with `ctx.desktop.pick`.
   - Edit shortcuts: AXe `key-combo` (Command/Shift modifiers).
   - Clipboard: `simctl pbcopy` / `pbpaste` and the Mac pasteboard.
   - Keyboard and slow animations: CoreSimulator `SimDevice`
     `setHardwareKeyboardEnabled:keyboardType:` and
     `setCADebugOption:@"slow-animations"`, matching the mechanisms in
     Claude's `SimulatorFrameworkBridge-iOS`. The existing `ios-sim-hid`
     helper already resolves the simulator through FBSimulatorControl, so it
     can expose these operations.
2. **Simulator.app AppleScript.** Rejected: focus stealing, Automation
   permission prompts, and unavailable when the simulator is headless.
3. **serve-sim / Appium.** Rejected: a new dependency and server.

## Design

- Picker: pure `groupDevices(devices, kind)` for sections; compact rows with
  runtime and check; footer actions reuse existing attach/detach/shutdown.
- Menus: shared compact row styles, right-aligned shortcut/value text, and a
  nested submenu for Appearance, Keyboard, and Status bar.
- RPC additions: `deviceOptions`, `setAppearance`, `setStatusBar`,
  `setSlowAnimations`, `setHardwareKeyboard`, `addMedia`, `keyCombo`, `paste`,
  `clipboard`.
- Settings: add persisted `macClipboard: boolean` (default true). Paste sends
  the Mac clipboard to the simulator first when enabled, then presses Cmd+V.
- Native helper: add `keyboard`, `slowAnimations`, and `slowAnimationsState`
  operations. `setHardwareKeyboardEnabled(false)` shows the software keyboard;
  `true` reconnects hardware. `setCADebugOption("slow-animations", ...)`
  toggles animation slowdown. Failures surface as menu errors.
- `SHARED_VERSION` bumps to 16 for the new RPC/settings shape.

## Trade-offs

- The picker is taller than a single list but still compact and grouped like
  Claude. The menus are custom-drawn, not native macOS menus, so shortcuts are
  labels (the actions still work).
- Keyboard and slow animations depend on the native helper; when it cannot
  build or the runtime lacks the selectors, the row reports that instead of
  pretending it worked.


## Addendum: rotation and chrome buttons (2026-11-24)

- Rotation is enabled for every booted iOS simulator, not just the iPhone Duo.
  The HID helper sends CoreSimulator's absolute device-orientation event
  (`FBSimulatorHIDEvent.deviceOrientation`); the manager keeps a per-device
  quarter-turn count, starts it from the display orientation at attach, and
  updates the frame shape immediately so an app that locks its interface
  cannot leave the pane showing a stale portrait frame.
- The device frame exposes clickable power and volume up/down pills. Power is
  the lock button. Volume is a Consumer-page `IndigoButtonEvent` (page 0x0C,
  usages 0xE9/0xEA) sent over the modern dtuhid XPC service; the legacy Indigo
  path silently drops these on iOS 27.
- Source images use `object-fit: contain` so a portrait-locked app shown in a
  landscape device frame is letterboxed rather than stretched.


## Addendum: agent launch, build, and logs (2026-11-24)

- The `ios_simulator` tool now mirrors Claude's device workflow more closely:
  `launch` with an absolute `.app` path installs and launches in one action,
  reading `CFBundleIdentifier` from `Info.plist` when none is supplied, and
  auto-attaches/boots a simulator when none is attached.
- `build` runs headless `xcodebuild` for a project or workspace and returns
  the built simulator `.app` path (plus bundle ID). It is synchronous for now;
  Claude's build-id/`build_status` split can be added if a long build needs to
  be polled.
- `logs` reads recent app output with `simctl spawn log show --style json`,
  filtered by PID/executable, tail, minimum level, start time, and substring.
- Still out of scope: lldb debug sessions, crash-report extraction, flow
  capture, Xcode previews, and foldable posture.


## Addendum: Android device management (2026-11-24)

- `android_emulator` now supports `setup`, `list_system_images`,
  `list_device_profiles`, and `create_avd`, matching the useful part of
  Claude's Android `setup`/`devices` tools.
- AVD creation uses the SDK's `avdmanager`, requires an already-installed
  system image (it never downloads one silently), refuses duplicate names,
  and reports the exact `sdkmanager` command when an image is missing.
- The new AVD appears in the normal AVD list and is left stopped so the
  pane can boot it with its gRPC token flags.
- Boot/launch calls are wait-until-ready: iOS polls `simctl` until the
  device is `Booted`, and launch verifies the app PID stays alive.

## Addendum: Claude control-surface parity (2026-11-24)

- `ios_simulator` now matches Claude's control actions that were still
  missing: `inspect` (alias of `describe`), `press_key` with Claude's named
  key set and Command shortcuts, `set_appearance`/`appearance`,
  `set_keyboard`, `set_clipboard`/`clipboard`, `touch_path`/`touch2_path`,
  `flow_capture`, `set_posture`/`posture`, and `read`/`crash_report`.
- Key presses use the native HID helper's composite key-down/key-up events;
  Command/Shift shortcuts send modifier key-down and key-up events around
  the key. This avoids the DTUHID barrier timeout that `shortKeyPress`
  produced on current runtimes.
- Touch paths are sampled at their `dt_ms` delays and use the HID's
  single-contact or two-finger touch events. Samples are limited to 256 and
  30 seconds.
- `crash_report` scans `~/Library/Logs/DiagnosticReports/*.ips` for the
  launched bundle, matches reports since the capture started, and prints the
  exception plus the crashed thread's backtrace. Reports from an earlier run
  are labelled as such.
- `flow_capture` writes numbered PNGs and a `flow.md` into
  `~/Desktop/<flow> Flow/`; titles and flow names are sanitized before they
  become paths.
- `set_posture`/`posture` use the FBSimulatorControl hinge API. On a
  non-foldable simulator they return a clear "no hinge" error instead of the
  framework's raw failure.
- Android gained matching `press_key`, `set_appearance`/`appearance`,
  `set_keyboard`, `airplane_mode`, and `touch_path` actions. Android edit
  commands use `input keycombination`; appearance uses `cmd uimode night`;
  airplane mode uses `cmd connectivity airplane-mode`.
- A persistent lldb `debug` tool remains future work: Apple's lldb needs a
  pty for interactive control, and the one-shot batch path cannot keep
  breakpoints or a stopped session across tool calls.

## Addendum: lldb debugger (2026-11-24)

- Added `ios_debugger` with `attach`, `detach`, `continue`, `pause`,
  `wait_for_stop`, `backtrace`, `variables`, `status`, and the four
  breakpoint actions.
- The debugger owns a persistent lldb session per tool session. A Python
  bridge runs lldb on a pty and synchronizes on lldb's command prompt, not
  on a scripting sentinel; breakpoint resolution and symbol loading happen
  on other threads and can otherwise overtake the sentinel.
- The bridge disables `target.preload-symbols` so attach stays responsive.
  Pause uses `process interrupt`, which leaves lldb in a state that can
  `process continue` again; sending SIGINT to lldb did not.
- Attach resolves a launched app's pid, a `bundle_id` through `simctl
  launch`, or an explicit `pid`. It verifies the process path lives under
  `CoreSimulator/Devices` so the tool cannot attach to arbitrary host apps.
- `detach` stops the app when needed, detaches lldb, closes the bridge, and
  leaves the app running. The tool's `dispose` detaches every active
  session when the plugin unloads.

## Addendum: async builds and Xcode previews (2026-11-24)

- `build` now matches Claude: it starts `xcodebuild` in a background
  `BuildManager`, returns a build id immediately, and does not block on the
  app path. `build_status` waits up to 20 s for progress, compile errors, and
  the `.app` path.
- `BuildManager` captures stdout/stderr, extracts only real compiler
  diagnostics (`file:line: error:` or a leading `error:`), and resolves the
  built app with `xcodebuild -showBuildSettings` on success. A short status
  wait returns `running`; a later call returns the final state.
- `previews_page` scans a renders folder for PNGs and their same-name JSON,
  reads the `RenderPreview` metadata, and writes a self-contained
  `index.html` with data-URI images. `text` selects the first preview
  (`<File>.swift:<index>`). An empty folder returns rendering instructions
  instead of writing a page.
- The page accepts only `.swift` source metadata (matching SwiftUI
  previews), caps total embedded image bytes, ignores symlinks, and escapes
  all metadata before inserting it into HTML.
- Android exposes the same `previews_page` action for rendered Compose
  preview PNGs. It uses the same folder packer and ignores Xcode-only JSON;
  PNGs are shown under their file names.

## Addendum: Android two-finger paths and clipboard (2026-11-24)

- `android_emulator` now exposes `touch2_path`. It sends both contacts through
  the emulator's `streamInputEvent` gRPC stream with pointer ids 0 and 1 and
  pressure 0 on the final sample, so both contacts lift cleanly.
- Android clipboard read/write uses the emulator controller's gRPC
  `getClipboard` and `setClipboard` calls, not `cmd clipboard` (which has no
  shell implementation on the current image). Text is UTF-8 and capped at
  4096 characters by the tool.
- `android_emulator` gained `set_clipboard` and `clipboard` actions; the iOS
  versions continue to use `simctl pbcopy`/`pbpaste`.

## Addendum: held launches and read_screen (2026-11-24)

- `launch` now accepts `wait_for_debugger`. It runs
  `simctl launch --wait-for-debugger`, verifies the held pid, and arms a
  90-second watchdog. `ios_debugger attach` clears the watchdog after lldb
  attaches; a launch with no debugger is terminated and reports why.
- The watchdog timeout is configurable through
  `SimulatorManagerOptions.debuggerWaitMs` for tests; the default is 90 s.
- `read_screen` is available on tap/swipe/type/button/press_key for both
  platforms. It polls the agent accessibility tree until two reads agree
  (up to 5 s), retries transient AXe observation failures, and appends the
  tree without failing the input action if the tree stays unreadable.
- An actual iPhone Duo posture test is blocked on this Mac: the installed
  iOS 27.0 runtime reports the iPhone Duo device type as incompatible, and
  no other iOS runtime is installed. Downloading a compatible runtime is a
  user decision.

## Addendum: Android logs, inspect, and launch (2026-11-27)

- `android_emulator` gained `logs`, `read`, and `crash_report`. They read
  logcat in `threadtime` format, resolve the app pid with `pidof` when a
  `bundle_id` is supplied, and filter by `tail` (1–1000), `since`
  (exclusive ISO timestamp), `level` (`debug`…`fault`, default `info`), and a
  case-insensitive `filter` on tag or message.
- Android crash reports are the newest `AndroidRuntime: FATAL EXCEPTION`
  block for the app, with the process header and up to 200 stack lines.
  A crashed process has no pid, so when `bundle_id` is supplied and `pidof`
  returns nothing, the block is matched by its `Process: <package>` line
  instead of failing. Native crashes are not covered yet.
- `inspect` is accepted as an alias for `describe` on Android, matching the
  iOS tool and Claude's naming. `text` is accepted as an alias for `type` on
  both platforms, matching Claude's current schema.
- Android `launch` resolves the launcher component with
  `cmd package resolve-activity --brief` and starts it with
  `am start -W`, falling back to `monkey` only when resolution fails. The
  current system image returns a nonzero exit from `monkey` even when the app
  starts, so `am start` is the reliable path.
- After an Android `launch`, the launched package is remembered so `logs` and
  `crash_report` default to that app instead of all logcat.

## Addendum: iPhone Duo input, screenshots, and safe folds (2026-11-27)

- The Duo's active panel comes from
  `xcrun devicectl device info displays --json-output -`, not AXe. AXe's
  display inventory times out on the iOS 27.2 Duo runtime even though its
  accessibility tree works.
- `tap`, `swipe`, and `touch_path` now route through a per-display
  touchscreen helper adapted from skarol/duoctl (MIT). The helper runs inside
  the simulator with `xcrun simctl spawn`, clones the active display's HID
  touchscreen, and receives coordinates in the panel's normalized native
  axes. The manager converts interface points using `pointScale` and
  `currentOrientation`.
- The helper must be spawned from a path without spaces: `simctl spawn`
  hangs when the executable path contains a space, so the manager copies it
  to `~/.cache/opencode-ios-simulator/duo-touch-helper`.
- `posture`/`set_posture` read the hinge through CoreMotion's
  `CMAngleManager` and move it with an animated `hinge-sweep` (at least
  0.4 s). Instant 0°↔180° jumps can leave the runtime unable to switch
  screens.
- Screenshots use the active display's ID. The old `primary`/`primary-1`
  aliases match the Duo's outer/inner panels, but the ID is authoritative.
- Recording uses `axe record-video --follow-active-display`, producing one
  fixed-size movie that follows the fold.
- The live pane now reads the lit Duo panel's actual IOSurface through
  `native/duo-screen-helper`. The helper walks the simulator's IO ports,
  matches the target panel by native pixel size, reads `framebufferSurface`,
  rotates and scales it with CoreImage, and encodes H.264 directly with a
  hardware VideoToolbox session. It emits length-prefixed whole access units,
  which the pane's existing framed reader and Annex-B parser consume
  unchanged; no ffmpeg process is involved. Pacing is anchored to an absolute
  60 fps cadence with a short sleep loop and spin; steady-state cadence
  measured 60.1 fps over 9.96 s on both panels. A 6 s client capture including
  helper startup delivered 349/348/349 access units (about 58 fps average)
  for closed, half-open, and open at 698x1016 and 1426x1002, with codecs
  `avc1.640020`/`avc1.64002a`. Other
  devices keep the 60 fps native stream. `simctl`-screenshot streaming remains
  as a fallback when the native helper or screen geometry is unavailable.
- Live-pane verification after `opencode reload`: the renderer held an
  established connection to `/stream.h264`, the service ran
  `duo-screen-helper ... --fps 60 --h264`, and the pane repainted immediately
  when the simulator appearance changed. The running plugin's stream URL
  delivered 60.2 fps closed and 60.1 fps half-open/open over 6 s.

- The fMP4 fallback used by renderers without WebCodecs carries the same
  display geometry and streams fragmented MP4 from the same native surface
  feed's JPEGs (`frag_keyframe+empty_moov+default_base_moof`), so it also
  follows the lit Duo panel. It remains at about 12 fps.

## Addendum: Add simulator pane (2026-11-27)

- The pane's "Add simulator…" action opens an in-pane modal with an
  iOS/Android switch. It stays inside the side panel; OpenCode's Panel API has
  no full-window region.
- iOS choices come from `xcrun simctl list runtimes -j`: available iOS
  runtimes and each runtime's `supportedDeviceTypes`. Both the generic runtime
  and the Duo-specific runtime are listed.
- Android choices come from the installed system images and
  `avdmanager list device` profiles. Installed images are read from
  `<sdk>/system-images/<api>/<tag>/<abi>` when the SDK root is known, because
  `sdkmanager --list_installed` takes long enough to exceed the RPC transport
  timeout; `sdkmanager` remains the fallback. Missing choices show the
  `sdkmanager` command instead of a broken form.
- The dialog requests choices for the selected platform only; switching tabs
  loads the other platform, and a stale response from a previous tab is
  ignored. Android options are loaded fresh when the dialog opens, so an
  image installed while it was closed appears after reopening.
- Add validates the choice with only the selected platform's options, creates
  it with `simctl create` or the existing `avdmanager create avd` path, and
  returns as soon as the device exists. Booting and attaching continue in the
  background because a cold boot exceeds the RPC transport timeout; the pane
  follows progress through the manager's `changed` events. Creation itself is
  not queued behind an attached-device action; boot/attach is. iOS listing
  failures are returned as `iosError` and do not block Android creation.
- Android system images are shown with readable labels (for example
  `Android 37.0 · Play Store · arm64-v8a`); the full package id remains the
  option value and tooltip.
- While the dialog is open it consumes Escape and Tab in the window capture
  phase, so closing it does not trigger OpenCode's global `session.interrupt`
  keybind. Escape outside the dialog still interrupts by design.
- On attach the pane hides the on-screen keyboard by default: iOS enables
  the simulator hardware keyboard, and Android sets
  `show_ime_with_hard_keyboard=0`. This keeps the app layout stable while the
  AI plans a tap, because a focused text field would otherwise show the IME
  and resize the screen. `set_keyboard show` restores it.
- No runtime, image, or package is downloaded from the dialog.

## Addendum: device lifecycle parity (2026-12-06)

- Claude Desktop exposes restart, rename, erase, and delete in its simulator
  host. `ios_simulator` gains `restart`, `rename`, `erase`, and `delete` to
  match that lifecycle surface; `android_emulator` gains `restart` and
  `delete_avd`.
- iOS uses `simctl rename`, `simctl erase`, and `simctl delete`. Android uses
  `avdmanager delete avd`. Restart is shutdown followed by attach/boot.
- `erase` and `delete` are destructive. The agent tools require
  `confirm: true`; the manager methods remain unconditional so the pane can
  put its own confirmation in front of them.
- An attached device is shut down and detached before erase/delete. Erase
  leaves the device shut down; delete removes it. A running but unattached
  Android emulator is shut down before deletion.
- Rename trims and requires a non-empty name. It updates the attached device's
  name in state without reattaching.
- The Device menu exposes Restart, Rename…, Erase…, Delete… (iOS) and
  Delete AVD… (Android). A shared in-pane dialog handles the rename field and
  the destructive confirmations, and consumes Escape/Tab in the capture phase
  like Add simulator. RPC additions are restart, rename, erase, deleteDevice,
  and deleteAvd; `SHARED_VERSION` is 34.
- Tests cover the exact simctl/avdmanager command lines, tool confirmation,
  manager delegation, Android backend deletion, and the dialog copy/actions.

## Addendum: in-pane screenshot editor (2026-12-06)

- Annotate opens a canvas editor over a fresh `screenshot` capture, for both iOS
  and Android. It does not shell out to Preview.
- Tools are a freehand pen with six colours, and a crop drag. Crop is applied
  destructively to the current composite and resets the stroke stack; Reset
  restores the original capture; Undo removes the last stroke or clears a
  pending crop.
- The canvas stores annotations in image pixels, not CSS pixels, so the same
  result is produced at any pane zoom. Pointer mapping, reverse crop drags,
  clamping, minimum crop size, and pen scaling live in
  `screenshot-editor-model.ts` and are unit-tested without a DOM.
- Copy uses the browser image clipboard (`ClipboardItem`), with a clear inline
  error when the host does not expose it. Save encodes the edited PNG and calls
  `saveScreenshot` with a `png` payload.
- `saveScreenshot` now accepts an optional base64 PNG. The manager validates the
  PNG signature and writes it with the same Desktop/temp naming as a normal
  capture; a test-only `saveDirectory` override makes the write testable.
- The editor consumes Escape/Tab in the capture phase like the other dialogs,
  and blocks closing while a save is in flight. `SHARED_VERSION` is 34.

## Addendum: Android AVD rename and wipe (2026-12-06)

- Android SDK tools already provide both operations: `avdmanager move avd -n
  old -r new` renames an AVD in place, and `emulator -avd name -wipe-data
  -quit-after-boot 120` resets user data and exits after boot.
- `android_emulator` gains `rename_avd` (`id` + `name`) and `wipe_avd`
  (`id`, `confirm: true`). `wipe_avd` is destructive and requires confirmation.
- The Android manager shuts a running AVD down before either operation. Rename
  rejects an existing target name. Wipe runs headless, with no snapshot load or
  save, and a 180 s command timeout.
- RPC additions are `renameAvd` and `wipeAvd`. The Device menu gains Rename
  AVD… and Wipe data… beside Delete AVD…, using the existing lifecycle dialog
  with two new modes. `SHARED_VERSION` is 35.
- Tests cover the exact avdmanager/emulator argument lines, manager shutdown and
  delegation, tool confirmation, RPC wiring, and dialog copy. Real verification
  uses a throwaway AVD for rename/wipe/delete so `planner_phone_17` is
  untouched.

## Addendum: mini view and popout (2026-12-06)

- The OpenCode window plugin API exposes side panels and the app dialog layer,
  but no native popout BrowserWindow. The parity controls therefore use
  `ctx.dialogs.open`: a floating preview above the app, not a separate OS
  window.
- `Mini view` opens a 240px-wide preview; `Pop out` opens the same content at
  520px. Both have a mode toggle, size readout, `Open pane`, and `Close`.
- The preview polls `state` and `screenshot` through the existing RPC every
  800 ms, so it works for iOS and Android without a second stream decoder. It
  is a preview, not a second control surface; `Open pane` selects the real
  simulator panel for taps and typing.
- The preview stops polling and clears its timer in `onCleanup` when the dialog
  closes. It shows a loading line, a no-device/error state, and the attached
  device name.
- The View menu gains Mini view and Pop out. Tests render both modes and cover
  the loading, image, error, and action-label states.

## Addendum: session-scoped simulators (2026-12-06)

- The server no longer owns one global attachment. `SimulatorSessionRegistry`
  lazily creates a `SimulatorManager` per OpenCode session, so each session/pane
  has its own attached device, H.264 server, AxeServe, HID helper, touch stream,
  Android runtime, recorder, launch state, and build manager.
- Every RPC input carries a required `sessionID`. `src/session-rpc.ts` injects
  it into pane RPC calls without changing the call sites; the panel and preview
  use the session ID they were rendered with.
- `changed` events carry `sessionID`; the pane filters events for its own
  session. `activity` events already carried the session ID.
- `simulatorTool`, `androidTool`, and `debuggerTool` accept a manager resolver
  and resolve by the tool context's `sessionID`, so concurrent sessions route
  taps, screenshots, and debugging to different managers.
- Settings stay global: a `settings` manager loads the stored values, and the
  `setSettings` handler applies the resulting settings to every live manager.
  New managers load the same persisted settings on creation.
- `SHARED_VERSION` is 36. Tests cover two sessions with different attached
  devices, agent-tool routing by session, concurrent registry creation,
  session-tagged events, peer settings propagation, and disposal. The full
  suite is 468 tests across 47 files.
