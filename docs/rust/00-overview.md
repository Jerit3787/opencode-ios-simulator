# 00 — Rust-native simulator stack: unified implementation plan

- **Status:** proposed
- **Date:** 2026-12-06
- **Inputs:** `01-hid-video.md`, `02-accessibility.md`, `03-packaging-android.md`
- **Goal:** replace AXe and the Swift helpers with a Rust-native stack while the
  TypeScript plugin, tool schemas, and pane behaviour stay compatible.

## End state

1. One universal macOS multi-call binary, `bin/opencode-sim-native`, with
   subcommands `hid`, `stream`, `duo-screen`, `accessibility`, `android scrcpy`,
   `selftest`, and `--protocol-version`.
2. One separately targeted binary, `bin/duo-touch-helper`, because it must run
   inside the iOS Simulator (`aarch64-apple-ios-sim`), not on macOS.
3. The existing `bin/ios-sim-hid`, `bin/ios-sim-stream`,
   `bin/duo-screen-helper`, and `bin/duo-touch-helper` remain during migration
   and are removed only after their Rust replacements pass the same live checks.
4. TypeScript keeps the current tool and RPC surface. A native resolver picks
   the Rust path per feature and falls back to the legacy binary or AXe.
5. No AXe link in any Rust artifact. `otool -L` must show only system
   frameworks and libraries.

## Why this shape

- **One host binary** keeps packaging, signing, notarization, checksums, and
  version reporting to a single artifact. Subcommands avoid argv[0] dispatch,
  which npm and code signing handle inconsistently.
- **`sim-protocol` is platform-free.** NDJSON, framing, contact state, geometry,
  and error codes are unit-testable on any machine. All private API calls stay
  in macOS-only crates.
- **Per-feature fallback.** Private CoreSimulator APIs drift across Xcode
  versions. A failed Rust feature must degrade to the legacy path, never break
  attach or the pane.

## Workspace layout

```text
native/rust/
  Cargo.toml                  # workspace, resolver = "2/3", edition 2024
  Cargo.lock                  # committed; builds use --locked
  rust-toolchain.toml         # pinned stable
  crates/
    sim-protocol/             # JSONL envelope, hello, errors, contact, geometry
    sim-xpc/                  # thin safe wrapper over xpc_object_t/private _4sim
    sim-core/                 # CoreSimulator device, DTUHID, Indigo, IOSurface
    sim-hid/                  # HID ops; lib + legacy-shaped `ios-sim-hid` bin
    sim-stream/               # H.264 capture, Annex-B/fMP4, `stream` subcommand
    sim-accessibility/        # AX tree, snapshots/refs, actions, JSON-RPC
    sim-duo/                  # Duo screen, posture, iOS-sim touch binary
    sim-android/              # scrcpy session/demux sidecar
    sim-cli/                  # `opencode-sim-native` multi-call dispatcher
```

`sim-cli` depends on the feature crates and is the only crate that parses
subcommands. Each feature crate also exposes a library API and, during the
transition, a legacy-named binary where the existing TypeScript spawn site
expects one. The first slice therefore builds both `ios-sim-hid` and
`opencode-sim-native hid` from `sim-hid`.

## Protocol rules

- **Protocol 1** is the Rust wire contract. A missing `protocol` field means
  **protocol 0 / legacy Swift helper**.
- `--protocol-version` is metadata only: no device access, no CoreSimulator
  call before printing. It returns `type`, `protocol`, `minProtocol`, `version`,
  `commit`, `platform`, `arch`, `features`, and `scrcpy` versions.
- Long-lived JSONL helpers accept a first request
  `{"id":1,"op":"hello","protocol":1,...}` and reply with the same metadata.
  Unknown fields are ignored; unknown features are ignored.
- HID and accessibility use newline-delimited JSON over stdio. Video keeps
  binary stdout with a 4-byte big-endian length prefix per access unit / NAL.
  Logs never go to stdout on binary helpers.
- Structured errors: `{"ok":false,"error":{"code":"…","message":"…"}}`.
  Fallback is allowed only for `unsupported_op`, `unsupported_feature`, and
  `not_implemented`; user errors such as “device not booted” surface normally.
- Exit codes: 0 clean stop, 2 usage, 3 protocol mismatch, 4 unsupported
  platform/feature, 5 initialization failure, 75 temporary failure.
- Accessibility may additionally expose a per-UDID Unix socket for warm
  clients, but stdio is the first implementation.

## Phases and gates

### Phase 0 — Foundation

- Create the workspace, `sim-protocol`, pinned toolchain, and build scripts.
- Implement NDJSON framing, request/response IDs, hello/capabilities, error
  mapping, contact state machine, swipe point generation, and geometry helpers.
- Add the TypeScript native resolver: locate the binary, query
  `--protocol-version` once, cache the capability set, and expose per-feature
  paths. Missing or old binaries resolve to legacy.

**Gate:** `cargo test -p sim-protocol`, `cargo fmt --check`,
`cargo clippy --all-targets -- -D warnings`, and resolver unit tests pass with
no simulator involved.

### Phase 1 — HID (first vertical slice)

- `sim-xpc`: XPC object/connection wrappers and dlsym for the private `_4sim`
  symbols (`xpc_endpoint_create_mach_port_4sim`,
  `xpc_connection_enable_sim2host_4sim`).
- `sim-core`: `SimServiceContext` → `SimDeviceSet` → `SimDevice`, developer-dir
  resolution, `lookup` of the remote-HID digitizer, DTUHID connection/barrier,
  Indigo touch/button/key messages, Purple orientation.
- `sim-hid`: `ping`, `tap`, `swipe`, `touchDown/Move/Up`, `touchPath`,
  `touch2Path`, `button`, `volume`, `key`, `keyCombo`, `orientation`,
  `keyboard`, `slowAnimations`. `posture`/`setPosture` return a “no hinge”
  unsupported error on non-Duo; Duo keeps using the Swift/M touch binary.
- TypeScript reads `IOS_SIM_HID_BIN`; default remains the Swift binary until the
  gate passes twice on different Xcode versions.

**Gate:** no AXe/FBSimulatorControl link; the existing `HidHelper` drives taps,
drags, swipes, Home/Lock/volume, rotate, keyboard toggle, and slow animations
on a booted simulator; 100 mixed operations keep the helper responsive; killing
the helper rejects pending requests and falls back to AXe.

### Phase 2 — Accessibility

- `sim-accessibility`: probe `AccessibilityPlatformTranslation`, get the
  `SimDevice`, call `sendAccessibilityRequestAsync`, read the guest tree, build
  AXe-compatible agent rows/refs with snapshot IDs and expiry.
- Actions: ref tap, label/id tap, US-ASCII typing, screenshot via `simctl io`.
  Touch is delivered through the HID sidecar behind an input trait so the Rust
  HID replacement drops in unchanged.
- TypeScript gains a backend switch; AXe remains the fallback and still owns web
  content, sliders/gestures, Duo multi-display, physical devices, non-US
  layouts, and advanced selectors.

**Gate:** compare tree and agent capture against AXe for the same screen;
Home → Settings ref tap works; stale refs are rejected; non-ASCII typing falls
back; screenshot dimensions match AXe and `simctl`.

### Phase 3 — Video and Duo

- `sim-stream`: direct CoreSimulator display/IOSurface + VideoToolbox H.264,
  preserving per-NAL framing for `ios-sim-stream` and per-access-unit framing
  for Duo. Keep `simctl` screenshots as the fallback.
- `sim-duo`: selected-display JPEG/H.264 and posture. `duo-touch-helper` becomes
  a Rust iOS-Simulator-target binary only after the host side is stable.
- fMP4 muxing and host-side hinge control may remain Swift initially.

**Gate:** 60 fps attach with matching resolution/bitrate in the pane; frame
framing matches the Swift output; no AXe link; Duo screen and touch still work.

### Phase 4 — Android scrcpy sidecar

- `sim-android`: own the scrcpy server lifecycle, socket forward, packet demux,
  and cleanup. Continue shelling out to `adb` for push/forward/shell, and to
  `emulator`/`avdmanager` for AVD lifecycle.
- Emit length-prefixed H.264 access units. Leave `screenrecord` and the gRPC PNG
  fallback untouched.

**Gate:** fake-adb/fixture tests pass; a live `planner_phone_17` session gets
frames and cleans up the server, forward, and child process on stop/crash.

### Phase 5 — Packaging and default flip

- Build `aarch64-apple-darwin` + `x86_64-apple-darwin`, `lipo` into
  `bin/opencode-sim-native`, strip, ad-hoc sign locally; Developer ID sign and
  notarize release archives in CI.
- Commit the universal binary for zero-build installs initially and publish it
  as a signed release asset. Move to lazy download/cache if the npm tarball
  budget is exceeded.
- Flip defaults one feature at a time after a release cycle of opt-in use.
  Remove legacy binaries and Swift sources only when every fallback gate has
  passed on the supported Xcode matrix.

## Fallback matrix

| Feature | Rust path | Fallback | Switch |
| --- | --- | --- | --- |
| HID | `ios-sim-hid` / `opencode-sim-native hid` | `bin/ios-sim-hid` (Swift) | `IOS_SIM_HID_BIN` + `IOS_SIM_HID_ARGS` |
| Accessibility | `ios-sim-ax serve --stdio` | AXe CLI / AxeServe | `IOS_SIM_AX_BIN` |
| Stream | `opencode-sim-native stream` | `bin/ios-sim-stream` | `IOS_SIM_STREAM_BIN` |
| Duo screen | `opencode-sim-native duo-screen` | `bin/duo-screen-helper` | `IOS_SIM_DUO_SCREEN_BIN` |
| Duo touch | Rust iOS-sim binary | `bin/duo-touch-helper` | `IOS_SIM_DUO_TOUCH_BIN` |
| Android scrcpy | `opencode-sim-native android scrcpy` | current TS scrcpy runtime | `IOS_SIM_SCRCPY_BIN` + `IOS_SIM_SCRCPY_ARGS` |

Environment overrides are development and canary switches. They are not a
user-facing setting until the packaging phase.

## Cross-cutting risks

1. **Private API drift.** CoreSimulator, DTUHID, and
   AccessibilityPlatformTranslation have no stable contract. Keep the legacy
   path; probe capabilities at runtime; test on every supported Xcode.
2. **Signing and Gatekeeper.** Private-framework loading, hardened runtime, and
   quarantine affect both ad-hoc local builds and notarized releases. Sign the
   final universal binary, not the thin slices.
3. **x86_64 is unverifiable here.** CoreSimulator is arm64e-only on this Mac and
   Xcode 27 is Apple Silicon-first. Build x86_64 in CI and mark it untested
   locally rather than claiming parity.
4. **TCC/accessibility permission.** The accessibility helper may need the
   host app to hold Accessibility approval. Detect and report it; fall back to
   AXe rather than hanging.
5. **Package size and update path.** Committed universal binaries grow git
   history. Measure `npm pack` size and move to release-asset download before
   exceeding the budget.
6. **Licensing.** AXe/FBSimulatorControl are external references only. The Rust
   implementation is clean-room from headers, symbols, and observed protocol;
   do not copy GPL/private implementation code.
7. **Ownership races.** Simulator boot/shutdown, DTUHID backlog, and orphaned
   Android children must be cleaned up on EOF, SIGTERM, and crash.

## Progress (2026-12-07)

- **Phase 0 — done.** `native/rust/` workspace, `sim-protocol` (27 tests), and
  `opencode-sim-native --protocol-version` / `selftest`.
- **Phase 4 — done and live-verified.** `sim-android` implements the scrcpy
  5.0.1 session and demux (44 unit tests, 9 integration tests). Setting
  `IOS_SIM_SCRCPY_BIN` selects it; failures fall back to the Java scrcpy path.
  A live run on `planner_phone_17` streamed 49 H.264 frames at 242×540, exited
  0 on stdin EOF, and left no adb forward or server process behind.
- **Phase 1 — HID done and live-verified.** `sim-xpc`, `sim-core`, and
  `sim-hid` implement CoreSimulator discovery, DTUHID/Indigo input, Purple
  orientation, and every HID op. The real TypeScript `HidHelper` drove the Rust
  binary through touch, swipe, buttons, volume, keys, orientation, keyboard,
  and slow animations on a throwaway iPhone 17 Pro, then disposed cleanly. The
  multi-call `opencode-sim-native hid` passed the same live client test with
  `IOS_SIM_HID_ARGS=hid`. The Swift helper remains the default;
  `IOS_SIM_HID_BIN` selects Rust.
- **Phase 3 — iOS stream done and live-verified; Duo still Swift.** `sim-stream`
  implements CoreSimulator display/IOSurface capture and VideoToolbox H.264,
  with 16 tests. Live output: 358 frames at 604×1312, 58.9 fps, 0 drops, valid
  Annex-B NALs, `ffprobe`/`ffmpeg` clean, and no AXe link. `IOS_SIM_STREAM_BIN`
  selects it for Annex-B; fMP4 and Duo selected-display streaming stay on the
  Swift helper. A live `SimulatorStream` HTTP test passed through the real
  `/stream.h264` endpoint. `opencode-sim-native stream` dispatches the same
  helper (`IOS_SIM_STREAM_ARGS=stream`).
- **Phase 2 — helper done and live-verified; TypeScript integration pending.**
  `sim-accessibility` implements the `AXPTranslator`/`sendAccessibilityRequest`
  bridge with `clientType=2`, 64 tests, snapshot/ref validation, ref and label
  taps, US-ASCII typing, screenshots, and the JSONL serve protocol. On a
  throwaway iPhone 17 Pro it matched AXe at 243/243 Home nodes and 136/136
  General nodes, opened Settings from a Home ref, typed into the Settings
  search field, and passed 16/16 serve checks. The TypeScript manager now has
  a `RustAx` client and a canary backend behind `IOS_SIM_AX_BIN`; AXe remains
  the default and the fallback. A live manager test passed describe → ref tap
  through the real client. `opencode-sim-native accessibility` now dispatches
  the same helper (`IOS_SIM_AX_ARGS=accessibility`).
- **Phase 5 — build pipeline started.** `scripts/build-rust.mjs` builds the
  host products or a universal `arm64 + x86_64` set, ad-hoc signs them, and the
  macOS CI workflow runs fmt, clippy, workspace tests, and the universal build.
  `opencode-sim-native hid` now dispatches to the verified HID loop; the
  standalone `ios-sim-hid` remains for `IOS_SIM_HID_BIN`. Notarization, release
  assets, and the default flip remain.
- **Next:** the Duo screen/touch/posture slice is blocked on a compatible Duo
  runtime on this Mac. Otherwise the remaining work is packaging: notarized
  release assets, downloading instead of committing binaries, and then flipping
  each canary default after a release cycle. fMP4 and Duo selected-display
  streaming stay on Swift until then.

## Immediate work

Phase 2 is the next critical path:

1. Scaffold `native/rust/` and implement `sim-protocol` with tests.
2. Implement `sim-core::device` and a `sim-probe` that prints a booted device.
3. Implement the DTUHID connection and a single Home button press.
4. Implement touch down/move/up and tap, verify with screenshots.
5. Wire `IOS_SIM_HID_BIN` into `src/hid.ts` and run the pane flows.
