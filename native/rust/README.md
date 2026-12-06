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

Only `sim-protocol` is implemented so far. The legacy Swift helpers remain the
default until each Rust feature passes its live gate.
