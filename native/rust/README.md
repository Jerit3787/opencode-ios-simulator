# Rust-native simulator helpers

This workspace builds the native helpers that replace AXe and the Swift
sources in `native/`. The design and migration plan live in
[`docs/rust/`](../../docs/rust/).

## Build

```sh
cargo build --release
cargo test
cargo fmt --check
cargo clippy --all-targets -- -D warnings
```

The workspace is pinned to the stable channel and declares Rust 1.100 as its
minimum supported version. `Cargo.lock` is committed; release builds use
`--locked`.

## Layout

| Crate | Purpose |
| --- | --- |
| `sim-protocol` | Platform-free JSONL, geometry, contact, hello, and errors |
| `sim-xpc` | Safe wrappers over XPC and the private simulator symbols |
| `sim-core` | CoreSimulator devices, DTUHID, displays, and video |
| `sim-hid` | HID operations and the drop-in `ios-sim-hid` binary |
| `sim-stream` | H.264 stream and Duo screen |
| `sim-accessibility` | Accessibility tree, snapshots, and actions |
| `sim-duo` | Duo touch and posture |
| `sim-android` | Android scrcpy sidecar |
| `sim-cli` | The multi-call `opencode-sim-native` binary |

Implemented so far:

- `sim-protocol`, `sim-cli` — protocol, handshake, and `selftest`.
- `sim-xpc`, `sim-core`, `sim-hid` — CoreSimulator/DTUHID input. Live-verified
  through the real TypeScript HID client on a throwaway iPhone simulator, both
  as the standalone `ios-sim-hid` and as `opencode-sim-native hid`.
- `sim-stream` — CoreSimulator display/IOSurface capture and VideoToolbox
  H.264 Annex-B. Live-verified at 604×1312, 58.9 fps with zero drops and no AXe
  link. Annex-B only; fMP4/Duo remain on the Swift helper.
- `sim-android` — scrcpy 5.0.1 session and demux, with fake-adb integration
  tests and a live `planner_phone_17` run (49 frames, clean cleanup).
- `sim-accessibility` — private AX tree, snapshots/refs, ref/label taps,
  US-ASCII typing, screenshots, and the JSONL serve protocol. Live-verified
  against AXe on a throwaway iPhone simulator (64 tests). The TypeScript
  manager can use it through `IOS_SIM_AX_BIN`; AXe remains the default.

`sim-duo` is still pending. The legacy Swift, AXe, and Java paths remain the
defaults until each Rust feature has a full release cycle of live use.

## Try the Rust HID helper

```sh
cargo build -p sim-hid
```

`IOS_SIM_HID_BIN` is read by the TypeScript `HidHelper`. Unset it to return to
the bundled Swift helper. The live test is skipped unless a booted simulator
UDID is supplied:

```sh
IOS_SIM_HID_UDID=<booted-udid> \
IOS_SIM_HID_BIN="$PWD/target/debug/ios-sim-hid" \
npm test --prefix ../.. -- src/hid-live.test.ts
```
