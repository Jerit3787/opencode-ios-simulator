# opencode-ios-simulator

A Claude-style Simulator pane for OpenCode Desktop, for iOS simulators and Android emulators. The device sits beside the session, you can tap and drag it directly, and the agent drives the same device through the `ios_simulator` and `android_emulator` tools.

![iOS Simulator pane and Add simulator dialog in OpenCode Desktop](docs/screenshots/preview.png)

*Preview with illustrative data.*

## What it does

- **Live device pane** in the session's side region, with a platform-grouped device picker, an Add simulator dialog for iOS and Android, attach/detach, navigation buttons, and screen-size readout. On iOS the primary live path is a token-gated loopback WebSocket serving raw RGBA frames into an OpenCode GPU surface (`Images.CreateSurface` + `Images.UpdateRgba`), with taps, drags, and trackpad two-finger/wheel scrolling sent back over the same socket for low-latency touch. If the surface stream is unavailable or fails, the pane falls back to the live HLS stream in the native `ui.video` player. Android and any iOS video failure use the screenshot `frame` RPC (a fast helper JPEG snapshot with `simctl` fallback): frames load off the UI thread through `Images.Load` and replace the displayed image only after decoding, so updates do not flash the placeholder.
- **Shared control**: a click or drag in the pane becomes a real tap or drag on the device, and two-finger trackpad or wheel scrolling over the screen scrolls the device UI in either direction. iOS touches go through Claude's coalesced touch stream; Android touches go through the emulator's `streamInputEvent` gRPC call. Click the screen to focus it and type with the hardware keyboard: printable text is batched into `type` RPCs, named keys map to iOS HID usages or Android keycodes, Cmd/Ctrl edit shortcuts match the Edit menu, and `captureKeys` keeps Tab, Escape, and modifier shortcuts on the simulator while it is focused. The agent uses the same attached device.
- **Agent tools** with attach, list, restart, rename, erase/delete, screenshot, accessibility inspection, tap, swipe, type, hardware buttons, named keys, rotation, appearance/keyboard/clipboard control, sampled touch paths, launch/build, logs/crash reports, flow capture, and an lldb debugger. Destructive erase/delete calls require `confirm: true`; Android AVDs can be restarted, renamed, wiped, or deleted with `restart`, `rename_avd`, `wipe_avd`, and `delete_avd`.
- **In-pane screenshot editor** for both iOS and Android: freehand pen with colours, crop preview and apply, undo/reset, and save the edited PNG without leaving the pane. Strokes and crops are composited by the server's `annotateScreenshot` RPC (PNG decode/encode with `node:zlib`); image clipboard copy is not available in the sandboxed GUI, so the editor saves instead of copying to the clipboard.
- **Mini view and popout preview**: a floating, screenshot-polled preview with a size toggle and an Open pane action. OpenCode has no native popout-window API, so this uses the app's dialog layer rather than a separate OS window.
- **Session-scoped devices**: each OpenCode session owns its attached simulator or emulator, stream, HID/touch state, recorder, and launch state. Two sessions can drive different devices concurrently without detaching each other.
- **iPhone Duo** support: folds, lit-screen screenshots, per-display taps and swipes on both the cover and inner screens, and fold-following recording.
- **Auto-open**: when the agent starts using a device, the pane opens beside that session.
- **Busy state**: the pane shows `Agent is using this device` while a tool call is running, and agent actions are serialized so the two of you don't fight over the same tap.

## Requirements

- macOS with Xcode and an installed iOS simulator runtime for iOS.
- [AXe](https://github.com/cameroncooke/AXe) for iOS real touch input, the accessibility tree, and fast screenshots:

  ```sh
  brew install cameroncooke/axe/axe
  ```

  AXe is a separate GPL-3.0 tool; this plugin invokes it and does not bundle it.
- Android Studio and the Android SDK, with `adb`, `emulator`, `avdmanager`, and `sdkmanager` under `ANDROID_HOME`, `ANDROID_SDK_ROOT`, or `~/Library/Android/sdk`, for Android emulators. The pane lists existing AVDs and can create one from an installed system image in its Add simulator dialog; Android Studio and `android_emulator { action: "create_avd" }` still work. The scrcpy 5.0.1 device server is vendored under `vendor/scrcpy/` (Apache-2.0), so scrcpy does not need to be installed with Homebrew.
- OpenCode Desktop 2.6.4 or a compatible newer version with the Psychoscript GUI plugin API (plugin contract 1.22). The GUI manifest requests `network` (for the loopback frame/control WebSocket) and `server-write` (for simulator RPCs).

Android emulators must expose a token-authenticated gRPC port. The pane launches stopped AVDs with `-grpc-use-token` so the gRPC port is local and token-authenticated. An emulator started outside the pane can be attached only when it has valid gRPC discovery metadata; otherwise the pane tells you to restart it and never kills it automatically.

## Install from OpenPlugins

Install the OpenPlugins Marketplace plugin in OpenCode Desktop:

```sh
opencode plugin add github:openplugins-io/opencode-marketplace
```

Then open **Settings → Marketplace** and install **iOS Simulator** from the seeded `openplugins-io/marketplace` source. You can also install directly with the steps below.

## Install

### From GitHub

Add the plugin to `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "plugins": ["github:openplugins-io/opencode-ios-simulator"]
}
```

OpenCode installs the package and its dependencies on reload. The server entry
is TypeScript (`src/index.ts`); the Desktop GUI is the CommonJS Psychoscript
plugin folder `gui/` (`gui/plugin.toml` + `gui/init.js` and local modules),
loaded directly with no build step or committed bundle. The
native HID and frame-stream helpers build automatically on the first attach
(requires Xcode's Swift toolchain and AXe).

### Local development

```sh
git clone https://github.com/openplugins-io/opencode-ios-simulator.git
cd opencode-ios-simulator
npm install
npm run check
```

Point `plugins` at the checkout's absolute path while developing. The GUI
modules in `gui/` are plain CommonJS JavaScript and load without a build step;
run `npm run typecheck` (server + GUI) and `npm test` after changing them, or
`npm run check` for both. `npm run build:hid` builds the native helpers up
front.

## Using the pane

| Action | What it does |
| --- | --- |
| Click the screen | Tap at that point |
| Drag on the screen | Swipe from start to end |
| Two-finger scroll or wheel | Scroll the device UI (vertical and horizontal) by dragging the touchscreen; lifts after momentum |
| Type on the focused screen | Send hardware-keyboard text, named keys, and Cmd/Ctrl edit shortcuts to the simulator or emulator |
| **Home** / **Lock** | Press the hardware button (iOS) |
| **Home** / **Back** / **Recents** | Android navigation |
| **Rotate** | Rotate the device |
| **Restart** | Power-cycle the attached device |
| **Shut down** | Power off the attached device |
| **Rename…** | Change an iOS simulator’s display name |
| **Erase…** / **Delete…** | Destroy an iOS simulator’s data or remove it entirely, after confirmation |
| **Rename AVD…** | Change an Android AVD’s id and display name |
| **Wipe data…** | Reset every app, file and setting on an Android AVD, after confirmation |
| **Delete AVD…** | Remove an Android AVD and everything on it, after confirmation |
| Device menu | Attach a device, boot a stopped AVD/simulator, or switch platforms |
| **Add simulator** | Create an iOS simulator or Android AVD from an installed runtime/image; it boots in the background and attaches when ready |
| **Annotate** | Open the screenshot editor: pen and colours, crop preview/apply, undo/reset, and save the edited PNG |
| **Mini view** / **Pop out** | Open a floating screenshot preview; toggle its size or jump back to the full pane |
| **On-screen keyboard** | Hidden by default on attach so focusing a field does not resize the app between the AI’s screenshot and its next tap; `set_keyboard show` restores it |
| **Detach** | Stop streaming and release the device without shutting it down |

![The live Simulator pane attached to an iPhone](docs/panel.png)

*The real pane, dark theme.*

The device is a Mac resource, so the pane and every OpenCode location share one attached device. Switching platforms detaches the previous device but leaves it running.

### Speed

Android booting is the slow part. The pane leaves quick-boot snapshots enabled: the first launch is a cold boot, a graceful shutdown saves `default_boot`, and later launches restore it. Measured on `planner_phone`: cold attach ~27 s, snapshot attach ~7 s. The snapshot uses about 1.7 GB on disk.

Detaching leaves the emulator running, so the next attach is sub-second. Only **Shut down** stops it.

The server selects Android video backends (scrcpy H.264 first, then `screenrecord` H.264, then the gRPC PNG stream) and serves the primary iOS display through a low-latency surface WebSocket plus H.264/fMP4 and live HLS fallback endpoints. On iOS the primary `/stream-ws` endpoint spawns the Swift stream helper, ffmpeg decodes the H.264 into raw RGBA at a pane-sized resolution (short side up to 360 px, 30 fps), and each changed frame is sent over a token-gated loopback WebSocket as a binary message for `Images.CreateSurface`/`Images.UpdateRgba`. Duplicate and congested frames are dropped to keep latency low. Pointer touches and synthetic trackpad scroll drags travel back over the same socket as small JSON control frames, so gestures skip the RPC round trip while the surface is live.

If the surface stream is unavailable or fails, the pane renders the live HLS playlist (`ui.video`) or the screenshot `frame` RPC fallback (persistent HID-helper snapshot or `simctl` fallback) with `Images.Load` + `ui.surface`. HLS uses one-second keyframes and adds a silent AAC track because AVPlayer stalls on video-only live HLS. Measured on an iPhone 18 Pro simulator, the surface pane showed a click response ~0.07–0.12 s behind the simulator (total ~0.24 s from mouse-down to visible update), compared with ~1.94 s display lag on HLS. On iOS, the full PNG `screenshot` path still reuses AXe's serve mode (or `simctl`/Rust fallbacks).

Measured on `planner_phone` during a 1.2 s swipe (server video backends):

| Backend | Width | FPS | Average frame |
| --- | --- | --- | --- |
| scrcpy H.264 | 540 px | ~52 | 6 KB |
| screenrecord H.264 | 540 px | ~47 | 7 KB |
| PNG (fallback) | 540 px | ~7 | 158 KB |

scrcpy 5.0.1 is deterministic and vendored, so there is no separate install step. If scrcpy cannot start, `screenrecord` runs automatically and restarts every ~170 seconds; if both fail, the server falls back to the PNG path. The active backend appears as `Video:` in the `android_emulator` status and in the pane state.

## Stream settings

Open **Settings › Simulator** to change iOS and Android stream quality. iOS resolution ranges from 25% to 100% and bitrate from 2 to 12 Mbps; the surface stream downscales its display frames to the pane's short side while the helper encodes at the chosen resolution. Android mirror width is 360, 540, 720, or 1080 px; height follows the emulator display. The shared video bitrate also applies to Android H.264. The values persist across sessions and devices, and changing one restarts the live stream in any open pane. **Reset** in each section returns that platform to its defaults. The pane's **View** menu also links to this page. The Android mirror width also sizes the screenshot frames the 2.6 GUI pane polls.

## The agent tools

The server registers `ios_simulator`, `android_emulator`, and `ios_debugger`. The two simulator tools are platform-scoped: `ios_simulator` lists only iOS rows and redirects you to `android_emulator` when an Android AVD is attached (and vice versa).

`ios_simulator` actions:

| Action | Purpose |
| --- | --- |
| `status` | Attached device, screen size, AXe status |
| `list` | Available simulators and their state |
| `attach` / `boot` | Attach to a device, booting it if needed |
| `detach` / `shutdown` | Release or shut down a device |
| `restart` | Shut down and boot the same device |
| `rename` | Change the simulator's display name (`name`) |
| `erase` / `delete` | Destroy the simulator's data or remove it entirely; both require `confirm: true` |
| `screenshot` | Return a PNG the model can see, plus point and pixel sizes |
| `describe` | Accessibility rows with refs (`mode: "agent"`) or the full tree (`mode: "tree"`) |
| `tap` | Point (`x`, `y`), accessibility `label` / `id` / `ref`, optional hold |
| `swipe` | Start and end points, optional duration |
| `type` / `text` | Type into the focused field |
| `button` | `home`, `lock`, `siri`, `side-button`, `apple-pay` |
| `key` | Send a HID keycode |
| `press_key` | Named keys and edit commands (`return`, arrows, `select_all`, `copy`, `undo`, …), repeated `count` times |
| `read_screen` (flag) | On tap/swipe/type/button/press_key, append the stabilized accessibility tree instead of making a separate describe call |
| `rotate` | Quarter turn left or right |
| `set_appearance` / `appearance` | Switch or read light/dark mode |
| `set_keyboard` | Show or hide the on-screen keyboard |
| `set_clipboard` / `clipboard` | Write or read the simulator clipboard |
| `touch_path` / `touch2_path` | Single- or two-finger sampled drags and pinches |
| `flow_capture` | Save a numbered screenshot step and `flow.md` to a Desktop flow folder |
| `previews_page` | Pack Xcode `RenderPreview` PNG+JSON files into a self-contained `index.html` and return its path |
| `set_posture` / `posture` | Move or read an iPhone Duo hinge (`closed`, `open`, `half_open` + `angle`); moves are swept to avoid a stuck screen |
| `open_url` | Open a URL or deep link |
| `build` / `build_status` | `build` starts headless `xcodebuild` and returns a build id immediately; `build_status` waits up to 20 s and reports progress, errors, and the built `.app` path |
| `launch` / `install` | `launch` with a `.app` path installs and launches in one step; the bundle ID is read from `Info.plist` when omitted; `wait_for_debugger` holds the app for `ios_debugger attach` and terminates it after 90 s with no debugger |
| `logs` / `read` | Read recent app logs (`tail`, `since`, `level`, `filter`) |
| `crash_report` | Newest matching `.ips` crash report and the crashed thread's backtrace |

`android_emulator` actions:

| Action | Purpose |
| --- | --- |
| `status` | Attached AVD, display pixels, adb/emulator status |
| `list` | Available AVDs and their running state |
| `attach` / `boot` | Attach to an AVD, launching it if needed |
| `detach` / `shutdown` | Release or shut down the emulator |
| `restart` | Shut down and boot the same AVD |
| `rename_avd` | Rename an AVD (`id`, `name`) with `avdmanager move avd -r` |
| `wipe_avd` | Reset every app, file and setting on an AVD (`id`, `confirm: true`) |
| `delete_avd` | Remove an AVD and everything on it (`id`, `confirm: true`) |
| `screenshot` | Return a PNG plus display-pixel sizes |
| `describe` / `inspect` | Accessibility rows with refs (`mode: "agent"`) or every node (`mode: "tree"`) |
| `tap` | Display pixels, or a `ref` from the latest describe |
| `swipe` | Display pixels by default; `unit: "percent"` for fractions |
| `type` / `text` | Type into the focused field |
| `button` | `home`, `back`, `recents` |
| `key` | Named keys such as `enter`, `tab`, `escape`, `backspace`, `delete`, arrows, media, and volume, or a raw 1–999 `keycode` |
| `press_key` | Named keys and edit commands (`return`, arrows, `select_all`, `copy`, `undo`, …), repeated `count` times |
| `read_screen` (flag) | On tap/swipe/type/button/press_key, append the stabilized accessibility tree instead of making a separate describe call |
| `rotate` | `left` or `right`; the mirror restarts at the new orientation |
| `set_appearance` / `appearance` | Switch or read light/dark mode |
| `set_keyboard` | Show or hide the IME when a text field has focus |
| `airplane_mode` | Turn the emulator's airplane mode `on` or `off` |
| `touch_path` / `touch2_path` | Sampled single- or two-finger drags in display pixels |
| `set_clipboard` / `clipboard` | Write or read the emulator clipboard |
| `previews_page` | Pack rendered Compose preview PNGs into a self-contained `index.html` |
| `open_url` / `launch` / `install` | Deep links, package names, and APKs |
| `logs` / `read` | Recent logcat (`tail`, `since`, `level`, `filter`), defaulting to the launched app |
| `crash_report` | Newest `FATAL EXCEPTION` block for the launched app |
| `setup` | SDK/gRPC status, installed images, AVDs, and create instructions |
| `list_system_images` | Installed `system-images;…` package ids |
| `list_device_profiles` | `avdmanager` device profile ids and names |
| `create_avd` | Create an AVD from an installed image (`name`, `image`, `device`, optional `sdcard`) |

`ios_debugger` actions:

| Action | Purpose |
| --- | --- |
| `attach` | Start an lldb session on the launched app, or one named by `bundle_id` or `pid` |
| `detach` | Release the app and leave it running |
| `pause` / `continue` | Stop the app now, or resume it |
| `wait_for_stop` | Wait for a crash, signal, exception, or breakpoint (`timeout_ms`, max 30 s) |
| `backtrace` | Backtrace of the stopped thread, a chosen `thread_id`, or `all_threads` |
| `variables` | Locals of a stopped frame (`thread_id`, `frame_index`) |
| `status` | Session state and recent lldb output |
| `breakpoint_set` / `breakpoint_set_conditional` | Break at `file`+`line` or `symbol`; conditional breakpoints run `condition` inside the app |
| `breakpoint_list` / `breakpoint_delete` | List or remove a breakpoint by id |

Coordinates are device points for iOS and display pixels for Android by default. A typical agent loop is:

```text
status -> attach -> build -> build_status (until the .app path arrives) -> launch -> screenshot -> tap -> screenshot -> logs
```

## Simulator controls

The Simulator pane follows the same compact workflow as Claude's iOS Simulator:

- The device picker groups **Booted** and **Available (will boot)** devices,
  shows the runtime beside each name, checks the attached device, and keeps
  Add simulator, Detach, Shut down, and Refresh at the bottom.
- **Add simulator** opens a pane with an iOS/Android switch. iOS lists
  available runtimes and their supported device types (including the Duo
  runtime); Android lists installed system images and device profiles. Choices
  load per selected platform on every open, and installed Android images are
  read from the
  SDK directory instead of the slow `sdkmanager --list_installed`. Adding
  creates the device with `simctl`/`avdmanager` and starts booting it in the
  background, so the dialog returns immediately; the pane attaches it when the
  boot finishes.
- **Device** menu: Appearance (Light/Dark), Keyboard (software/hardware),
  Add photos, videos, or files, Slow animations, and Status bar
  (Live / 9:41 / 9:41 full signal and battery).
- The Device menu's Home, Lock, Volume up, and Volume down items drive the
  same HID buttons as the old frame pills. Rotation works on every iOS
  simulator, not just the iPhone Duo.
- **Edit** menu: Undo, Redo, Cut, Copy, Paste, Delete, Select all, clipboard
  transfer, and a persisted "Use Mac clipboard when pasting" toggle.

Keyboard and slow animations use CoreSimulator's native controls through the
bundled HID helper. If the helper cannot build or the runtime lacks the
selectors, the action reports the error instead of silently doing nothing.

## Development

```sh
npm install
npm run check
npm run build:hid
```

`npm run check` runs `npm run typecheck` (server TypeScript plus `tsc --noEmit
-p gui/tsconfig.json` with `checkJs`) and `npm test`. There is no Vite/Solid
build step: the GUI is plain CommonJS in `gui/`.

The server part lives in `src/index.ts`; the simulator wrappers are `src/simctl.ts` and `src/axe.ts`; the shared RPC contract is `src/rpc.ts` (including `annotateScreenshot`, implemented in `src/annotate.ts`). The GUI plugin lives in `gui/`: `plugin.toml`, `init.js`, `panel.js` (menu bar, device picker popover, live surface, dock), `settings-page.js`, `dialogs.js` with `dialog-add.js`, `dialog-lifecycle.js`, `dialog-preview.js`, `dialog-editor.js`, runtime helpers `state.js`, `stream.js`, `rpc.js`, `errors.js`, `base64.js`, and pure ported modules `panel-stream.js`, `creation.js`, `lifecycle.js`, `focus.js`, `screenshot-editor-model.js`, `settings.js`, plus the dock glyphs in `gui/icons/`. Android support is under `src/android/`: `adb.ts`, `discovery.ts`, `proto.ts`, `grpc.ts`, `stream.ts`, `manager.ts`, `runtime.ts`, `h264.ts`, `scrcpy-protocol.ts`, `scrcpy.ts`, `screenrecord.ts`, and `video-child.ts`, with the tool in `src/android-tool.ts`.

The Rust-native helper migration lives in `native/rust/`. `sim-protocol`, the `opencode-sim-native --protocol-version` handshake, the HID helper, and the Android scrcpy sidecar are implemented. The HID helper has been driven end-to-end through the real TypeScript client on a booted simulator:

```sh
cargo build --manifest-path native/rust/Cargo.toml -p sim-hid
IOS_SIM_HID_BIN="$PWD/native/rust/target/debug/ios-sim-hid" npm test
```

`IOS_SIM_HID_BIN`, `IOS_SIM_STREAM_BIN`, `IOS_SIM_SCRCPY_BIN`, and `IOS_SIM_AX_BIN` opt into the Rust HID, Annex-B stream, scrcpy, and accessibility sidecars; the Swift, Java, and AXe paths remain the defaults until each slice has a full release cycle of live use. The Rust stream is Annex-B only; the fMP4/HLS path stays on the Swift helper. The Rust accessibility backend covers the native tree, ref/label taps, US-ASCII typing, and screenshots; AXe remains the fallback for web content, Duo, non-US layouts, and gestures. To use the single multi-call binary instead of the standalone HID helper, set `IOS_SIM_HID_ARGS=hid`:

```sh
IOS_SIM_HID_BIN="$PWD/native/rust/target/universal/release/opencode-sim-native" \
IOS_SIM_HID_ARGS=hid
IOS_SIM_STREAM_BIN="$PWD/native/rust/target/universal/release/ios-sim-stream"
# or: IOS_SIM_STREAM_BIN=".../opencode-sim-native" IOS_SIM_STREAM_ARGS=stream
IOS_SIM_SCRCPY_BIN="$PWD/native/rust/target/universal/release/opencode-sim-native" \
IOS_SIM_SCRCPY_ARGS="android scrcpy"
IOS_SIM_AX_BIN="$PWD/native/rust/target/universal/release/ios-sim-ax"
# or: IOS_SIM_AX_BIN=".../opencode-sim-native" IOS_SIM_AX_ARGS=accessibility
```

On an iPhone Duo, taps and swipes are delivered to the active panel's own simulator touchscreen, and screenshots follow the lit panel. The primary iOS display uses the raw RGBA `/stream-ws` surface pipeline with HLS as fallback; selected Duo panels and Android fall back to the screenshot RPC (lit panel), so no JavaScript decoding is needed in the 2.6 GUI. ffmpeg is needed for surface decoding, HLS (adding a silent AAC track), and the fMP4 fallback.

The iOS server screen path follows Claude's simulator pane: `native/stream-helper.swift` streams H.264 whole-NAL access units as length-prefixed frames (or fMP4 with configurable keyframes for surface/HLS/fallback), `src/stream.ts` serves them on token-gated loopback endpoints including `/stream-ws`, `/stream.m3u8`, and `/stream-hls` init/segments, and `src/annexb.ts` parses the frames and derives the `avc1.*` codec string from the SPS. The 2.6 GUI renders `/stream-ws` frames into `Images.CreateSurface` with `ui.surface` pointer and `onScroll` handlers, sending taps, drags, and synthetic trackpad scroll drags back over the WebSocket; if the socket fails it plays the HLS URL with native `ui.video`, and Android or video failures use the JPEG `frame` RPC via `Images.Load`/`ui.surface`.

The Android video backends still start scrcpy 5.0.1 with the vendored server and frame metadata, or `adb exec-out screenrecord --output-format=h264`. Both produce Annex-B access units, which are fanned out through the same token-gated localhost HTTP stream; the manager falls back to the gRPC PNG stream if both video backends fail. The 2.6 GUI pane renders the screenshot RPC result on Android instead of decoding those streams in JavaScript. Android input uses the same coalesced `TouchStream` and the emulator's `streamInputEvent` gRPC call. The emulator is launched headless with `-grpc-use-token`; the discovery file's token stays in the server process.

Simulators and emulators are only available on the Mac that runs the OpenCode server. Remote and SSH sessions cannot reach the local devices.
