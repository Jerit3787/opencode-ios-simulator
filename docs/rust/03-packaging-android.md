# 03 — Packaging, Build Integration, and Android

- **Status:** Proposed
- **Date:** 2026-12-06
- **Scope:** How the plugin ships today, the proposed Cargo workspace and release
  pipeline, versioning between TypeScript/GUI/native code, and which parts of
  Android should move to Rust.
- **Related designs:** `01-hid-video.md`, `02-accessibility.md`. This document
  only owns packaging and the Android side.

> **Update (2026-12-17):** The Desktop GUI moved to OpenCode 2.6's Psychoscript
> GUI plugin format. `exports["./gui-experimental"]` now points at
> `gui/plugin.toml` and the GUI is plain CommonJS under `gui/` loaded directly
> (no committed `dist/gui-experimental.cjs`, no Vite/Solid build). The package
> `files` list includes `gui` instead of `dist`. Where this document mentions
> the old committed GUI bundle or `src/gui.tsx`/`src/panel.tsx`, treat those as
> historical packaging notes; the current development checks are `npm run
> check` (`typecheck` server + GUI, then `test`).

## Recommendation in one page

1. Add a Cargo workspace at `native/rust/` that produces one macOS multi-call
   binary, `bin/opencode-sim-native`, plus the one artifact that cannot be a
   macOS binary: `bin/duo-touch-helper`, which must be built for the iOS
   Simulator (`aarch64-apple-ios-sim`).
2. Build both macOS slices (`aarch64-apple-darwin`, `x86_64-apple-darwin`) with
   Cargo, combine them with `lipo`, strip, ad-hoc sign locally, and Developer
   ID-sign plus notarize release archives in CI.
3. Keep the current zero-build install: commit the stripped universal host
   binary for now and also publish it as a signed GitHub release asset. If the
   npm tarball grows past the budget, flip to download-on-first-use with the
   committed binary as fallback.
4. Introduce a native protocol handshake (`protocol: 1`) and per-feature
   capability flags. `auto` selects Rust where supported and falls back to the
   existing Swift/AXe path per operation, never as an all-or-nothing switch.
5. Do **not** reimplement adb, the emulator launcher, avdmanager, or the
   emulator gRPC client first. The smallest useful Rust slice is an Android
   **scrcpy session sidecar**: it still shells out to `adb` for push/forward/
   shell, but owns the scrcpy server lifecycle and H.264 packet demux, and
   emits framed Annex-B access units on stdout.
6. Verify that slice against `planner_phone_17` (API 37.0, arm64-v8a, Pixel 7)
   before changing the default. Keep `screenrecord` and the gRPC PNG path as
   fallbacks; no renderer change is required.

---

## 1. How the plugin ships today

### 1.1 Distribution path

The package is installed from GitHub through the OpenCode plugin spec:

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "plugins": ["github:openplugins-io/opencode-ios-simulator"]
}
```

`package.json` exposes three entries:

| Export | Target | Loaded by |
| --- | --- | --- |
| `.` | `src/index.ts` | OpenCode server, TypeScript source directly |
| `./rpc` | `src/rpc.ts` | Shared RPC contract |
| `./gui-experimental` | `dist/gui-experimental.cjs` | OpenCode Desktop GUI |

There is no server build step. The GUI is built ahead of time with Vite and the
result is committed:

```text
vite.config.ts
  └─ @opencode/plugin/gui/vite
       entry: src/gui.tsx
       outFile: dist/gui-experimental.cjs
```

`dist/gui-experimental.cjs` is about 120 KB and is tracked in git. Normal users
never run `vite build`. `npm run build` only rebuilds that GUI bundle.

The package has no `postinstall` or `prepare` script. Lifecycle scripts are not
relied on: OpenCode's installer is outside this repository, and the package
directory should be treated as read-only. The first native build is lazy, at
first attach, from the loaded TypeScript.

### 1.2 Package contents today

`package.json` publishes these directories:

```json
"files": ["src", "dist", "docs", "vendor", "native", "scripts", "bin"]
```

`npm pack --dry-run` measurements at the time of writing:

| Metric | Current value |
| --- | --- |
| Tarball size | 1,968,408 bytes (~1.88 MiB) |
| Unpacked size | 3,879,430 bytes (~3.70 MiB) |
| Files | 207 |
| Test files included | 47 files, ~276 KB |
| Internal design docs included | 17 files, ~228 KB |
| `native/` included | 70 files, ~156 KB |

Committed runtime artifacts:

| Artifact | Size | Architecture / platform | Notes |
| --- | ---: | --- | --- |
| `bin/ios-sim-hid` | 776,744 B | Mach-O arm64, macOS minos 27.2 | HID JSONL sidecar |
| `bin/ios-sim-stream` | 67,552 B | Mach-O arm64, macOS minos 27.2 | H.264 stdout sidecar |
| `bin/duo-screen-helper` | 124,512 B | Mach-O arm64, macOS minos 27.2 | Duo IOSurface H.264/JPEG sidecar |
| `bin/duo-touch-helper` | 58,752 B | Mach-O arm64, **iOS Simulator** platform, minos 17.0 | Copied into the simulator and run with `simctl spawn` |
| `dist/gui-experimental.cjs` | 120,353 B | JavaScript | Committed GUI bundle |
| `vendor/scrcpy/scrcpy-server-v5.0.1` | 733,930 B | Android JAR | Pinned SHA-256, Apache-2.0 |

The four `bin/` helpers are ad-hoc or linker-signed, not Developer ID-signed.
They are all single-architecture (`arm64`). `ios-sim-hid`, `ios-sim-stream`, and
`duo-screen-helper` dynamically link AXe's `FBSimulatorControl.framework` and
`FBControlCore.framework` from an absolute Homebrew path. Their `LC_RPATH`
contains:

```text
/opt/homebrew/Cellar/axe/2.1.1/libexec/Frameworks
/Library/Developer/PrivateFrameworks
```

`src/hid.ts` additionally sets `DYLD_FRAMEWORK_PATH` to the current AXe
frameworks before spawning them. Consequences:

- The committed binaries are not self-contained. AXe must be installed, and the
  binary must be able to find the matching AXe frameworks.
- The `minos 27.2` load command means these exact binaries only run on macOS
  27.2 or newer, despite the plugin not documenting that requirement.
- Intel Macs are already unsupported by the committed helpers.

`duo-touch-helper` is not a macOS binary. It is compiled with the
`iphonesimulator` SDK and executed inside the simulator, so a macOS `lipo`
universal binary cannot cover it. Any Rust replacement must be built for
`aarch64-apple-ios-sim` (and optionally `x86_64-apple-ios`) as a separate
artifact.

### 1.3 First-attach Swift helper build

The lazy build is in `src/hid.ts`:

```text
ensureHidBinary()
  ├─ checks bin/ios-sim-hid, bin/ios-sim-stream,
  │  bin/duo-touch-helper, bin/duo-screen-helper
  ├─ if all exist: return true
  └─ if any missing:
       node scripts/build-hid.mjs        (180 s timeout)
       checks all four again
```

`scripts/build-hid.mjs` requires:

1. An AXe executable at `AXE_BIN` or `/opt/homebrew/bin/axe`.
2. `native/PrivateHeaders/`.
3. AXe's `Frameworks` directory next to the AXe binary.
4. Xcode's `swiftc` and `clang` through `xcrun`.

It then:

- compiles `native/hid-helper.swift` and `native/stream-helper.swift` with
  `swiftc -O -parse-as-library`, linking `FBSimulatorControl` and
  `FBControlCore`, with rpaths to the AXe frameworks and
  `/Library/Developer/PrivateFrameworks`;
- compiles `native/duo-touch-helper.m` for the iOS Simulator
  (`-arch arm64 -mios-simulator-version-min=17.0`);
- compiles `native/duo-screen-helper.swift` for macOS;
- ad-hoc signs `duo-touch-helper`.

The build writes into `bin/` inside the installed package. If the package
directory is read-only, the build fails. There is no cache keyed by version,
no checksum, and no protocol check.

If the HID helper is unavailable, taps fall back to `axe serve`. For normal
iPhones the H.264 stream depends on the helper; for Duo/screen streams the
fallback is `simctl io screenshot` plus ffmpeg. Android never needs a native
build today; it uses the TypeScript adb/scrcpy path.

### 1.4 Complete external process/tool inventory

#### iOS lifecycle and media

| Dependency | Used by | Required for | Fallback |
| --- | --- | --- | --- |
| `xcrun simctl` | `simctl.ts`, `manager.ts` | List runtimes/devices, create, boot, bootstatus, shutdown, rename, erase, delete, install, launch, terminate, `spawn`, `io screenshot`, `ui appearance`, `status_bar`, `addmedia`, `pbcopy`/`pbpaste`, `openurl`, `get_app_container` | None; iOS device management stops |
| `xcrun xcodebuild` | `simctl.ts`, `builds.ts` | `build`, `build_status`, `showBuildSettings` | None; build action fails |
| `xcrun devicectl` | `duo.ts` | Read Duo display geometry | None; Duo display features fail |
| `/usr/libexec/PlistBuddy` | `simctl.ts` | Read `CFBundleIdentifier` / executable from `.app` | None; launch/build helpers fail |
| `xcrun python3` + `native/lldb-bridge.py` + `xcrun lldb` | `lldb.ts` | `ios_debugger` | None; debugger unavailable |
| `axe` | `axe.ts`, `manager.ts` | Accessibility tree, fast screenshots, video recording, fallback taps/swipes/keys/buttons, `axe serve` HID fallback | Native HID helper where available; otherwise iOS input unavailable |
| `ffmpeg` | `stream.ts` | JPEG/PNG → H.264 for the fMP4 and Duo screenshot fallback | Native stream path; otherwise that stream format fails |
| `open -a Preview` | `manager.ts` | Open saved screenshots | UX only |
| `open -a Simulator` | `manager.ts` | Focus the Simulator app | UX only |
| `pbcopy` / `pbpaste` | `manager.ts` | Mac↔simulator clipboard transfer | Clipboard actions fail |
| `ps` | `debugger.ts` | Check whether a launched process is alive | Debugger attach checks fail |
| `swiftc`, `clang`, `codesign` | `scripts/build-hid.mjs` | Build-time only | Prebuilt helpers or AXe |

#### Android

| Dependency | Used by | Required for | Fallback |
| --- | --- | --- | --- |
| `adb` | `src/android/adb.ts`, `scrcpy.ts`, `screenrecord.ts` | Device discovery, shell, install, launch, key/text input, logcat, uiautomator, push, forward, `exec-out` | None; Android stops |
| `emulator` | `src/android/adb.ts`, `runtime.ts` | `-list-avds`, launch, `-wipe-data` | None; AVDs cannot boot/wipe |
| `avdmanager` | `src/android/adb.ts` | List device profiles, create/delete/rename AVDs | None for those actions |
| `sdkmanager` | `src/android/adb.ts` | Installed system-image fallback when the SDK directory scan finds nothing | Direct filesystem scan |
| Java (via `cmdline-tools`) | `avdmanager`, `sdkmanager` | AVD/profile management | None |
| Device `app_process` | `scrcpy.ts` | Run the scrcpy server | `screenrecord` |
| Device `screenrecord` | `screenrecord.ts` | H.264 fallback | gRPC PNG |
| Device `uiautomator` | `adb.ts` | UI hierarchy dump | None; `describe` fails |
| Device `logcat` / `input` / `wm` / `settings` / `cmd` / `getprop` / `pidof` / `am` / `monkey` / `rm` / `cat` | `adb.ts` | Android controls, display, logs, accessibility | None for those actions |
| Emulator gRPC | `grpc.ts` | PNG frames, screenshots, touch input, clipboard | `screenrecord`, scrcpy, adb input |
| `vendor/scrcpy/scrcpy-server-v5.0.1` | `scrcpy.ts` | Preferred H.264 mirror | `screenrecord`, then gRPC PNG |

#### Runtime/build

| Dependency | Used by | Required for |
| --- | --- | --- |
| Node.js / npm | Whole package | Loading the server and installing |
| `git` / OpenCode installer | Install | Fetching the GitHub package |
| `rustc` / `cargo` / `rustup` | Proposed build pipeline | Rust native builds |
| `lipo`, `strip`, `codesign`, `notarytool`, `stapler`, `ditto`, `security` | Proposed release pipeline | Universal, signed, notarized artifacts; release keychain |

### 1.5 Packaging gaps this design must close

1. **AXe is effectively a runtime dependency for the committed iOS helpers**,
   despite the README describing it only as a separate install. The Rust path
   must link Apple's private frameworks directly and not AXe's frameworks.
2. **The committed helpers have a 27.2 minimum macOS version** because no
   deployment target was passed to `swiftc`. A release build must set one
   explicitly.
3. **The helpers are arm64-only.** There is no Intel fallback, and the current
   AXe framework link makes a universal build more fragile.
4. **`duo-touch-helper` is a simulator binary**, not a macOS binary. It needs a
   separate target and a separate build step.
5. **The first-attach build writes into the installed package.** A read-only
   package directory breaks it. Builds should go to a versioned cache.
6. **There is no native protocol handshake, health check, or checksum at load
   time.** A stale or partially built binary produces an opaque runtime error.
7. **The npm package includes tests, internal design docs, and
   `native/__pycache__`.** That is ~500 KB of avoidable unpacked weight before
   new Rust artifacts are added.

---

## 2. Proposed Cargo workspace and build pipeline

### 2.1 Workspace layout

```text
native/
  PrivateHeaders/                 # existing, legacy build only
  hid-helper.swift                # existing, removed after Stage 3
  stream-helper.swift             # existing, removed after Stage 3
  duo-screen-helper.swift         # existing, removed after Stage 3
  duo-touch-helper.m              # existing, removed after Stage 3
  lldb-bridge.py                  # existing, Python lldb bridge
  rust/
    Cargo.toml                    # workspace
    Cargo.lock                    # committed, --locked in every build
    rust-toolchain.toml           # pin the compiler
    .cargo/config.toml            # optional; scripts set CARGO_TARGET_DIR
    README.md
    crates/
      sim-protocol/               # JSONL envelope, version, capabilities, errors
      sim-cli/                    # the opencode-sim-native binary + subcommands
      sim-hid/                    # iOS HID                      (01)
      sim-stream/                 # iOS H.264                    (01)
      sim-accessibility/          # iOS accessibility            (02)
      sim-duo/                    # Duo touch/screen/posture     (01)
      sim-android/                # Android scrcpy sidecar       (this doc)

bin/
  opencode-sim-native             # universal macOS, generated
  duo-touch-helper                # iOS Simulator, generated
  ios-sim-hid                     # legacy, retained until Stage 3
  ios-sim-stream                  # legacy, retained until Stage 3
  duo-screen-helper               # legacy, retained until Stage 3
```

Keeping the workspace under `native/rust/` means the existing `native` entry in
`package.json` already publishes the source needed for a local fallback build.
The target directory must be excluded from npm with `.npmignore` or by listing
only source paths in `files`; otherwise `npm pack` would include gigabytes of
Cargo output.

### 2.2 Crates and products

| Crate | Product | Host targets | Notes |
| --- | --- | --- | --- |
| `sim-protocol` | library | all | No platform dependencies; serde JSONL, hello, capabilities, error codes |
| `sim-cli` | `opencode-sim-native` | macOS arm64/x86_64 | Multi-call dispatcher: `hid`, `stream`, `duo-screen`, `accessibility`, `android scrcpy`, `selftest`, `--protocol-version` |
| `sim-hid` | library + `hid` subcommand | macOS | 01 design; no AXe link |
| `sim-stream` | library + `stream` subcommand | macOS | 01 design; no AXe link |
| `sim-accessibility` | library + `accessibility` subcommand | macOS | 02 design |
| `sim-duo` | library + `duo-screen` subcommand, `duo-touch-helper` bin | macOS + iOS Simulator | Duo touch binary is simulator-target |
| `sim-android` | library + `android scrcpy` subcommand | macOS arm64/x86_64; also builds/test on Linux | No Xcode or private frameworks; first slice |

The `sim-cli` package is named `opencode-sim-native` (binary of the same name),
so `-p opencode-sim-native` selects it unambiguously.

A single `opencode-sim-native` binary is preferred over four small binaries:

- One universal Mach-O to sign, notarize, checksum, and cache.
- Shared protocol and error handling.
- Less package size than four Rust binaries with duplicated runtimes.
- Easier health check: `opencode-sim-native selftest` covers all parsers.

The TypeScript side should spawn:

```text
opencode-sim-native hid --udid <udid>
opencode-sim-native stream --udid <udid> --fps 60 --scale 0.5 --bitrate 4000000
opencode-sim-native duo-screen --udid <udid> ...
opencode-sim-native android scrcpy --adb <path> --serial <serial> ...
```

During the transition, `bin/ios-sim-hid` etc. remain as separate legacy
binaries. Do not use argv[0] symlinks for dispatch: npm and code signing handle
symlinks inconsistently. Update the TypeScript spawn sites in the same change
that enables the Rust path.

### 2.3 Cargo profiles and flags

`native/rust/Cargo.toml`:

```toml
[workspace]
resolver = "3"
members = ["crates/*"]
default-members = [
  "crates/sim-protocol",
  "crates/sim-android",
  "crates/sim-cli",
]

[workspace.package]
version = "0.2.0"          # independent of package.json; see §3
edition = "2024"
rust-version = "1.97"
license = "MIT"

[profile.release]
opt-level = 3
lto = "thin"
codegen-units = 1
panic = "abort"
strip = "symbols"
```

Build environment:

```sh
export MACOSX_DEPLOYMENT_TARGET=14.0
export IPHONEOS_DEPLOYMENT_TARGET=17.0
export CARGO_TARGET_DIR="$PWD/native/rust/target/native"

cargo build --release --locked \
  --manifest-path native/rust/Cargo.toml \
  --target aarch64-apple-darwin \
  -p opencode-sim-native \
  --features ios,android
```

Notes:

- `--locked` is mandatory in every CI and release build. `Cargo.lock` is
  committed.
- `panic = "abort"` is acceptable for a CLI sidecar; all teardown must be
  explicit (drop guards, signal handlers, child cleanup), not `catch_unwind`.
- `strip = "symbols"` keeps the binary small. Publish dSYMs separately if crash
  symbolication matters; do not put dSYMs in the npm tarball.
- `MACOSX_DEPLOYMENT_TARGET=14.0` is a proposal. The current binaries use the
  build machine's default (27.2), which is far too new. Choose the oldest macOS
  the plugin intends to support and test it. The iOS/Swift legacy build must
  pass `-target arm64-apple-macos14.0` (or the chosen value) as well.
- `IPHONEOS_DEPLOYMENT_TARGET=17.0` matches the current Duo helper.
- Linux CI builds Android-only with
  `--no-default-features --features android`; it must not compile `sim-hid`,
  `sim-stream`, `sim-accessibility`, or `sim-duo`.
- Do not invoke `xcrun` or `swiftc` from a Cargo `build.rs` for the Rust path.
  Keep the crates pure Rust and link Apple frameworks directly. A transitional
  Swift static shim would need two architecture-specific builds, a `lipo`, and
  matching deployment targets; only add it if 01/02 prove a shim is
  unavoidable.

### 2.4 Universal macOS binaries

Install the second Apple target once:

```sh
rustup target add x86_64-apple-darwin
```

Build both slices and combine them:

```sh
ROOT="$PWD"
TARGET_DIR="$ROOT/native/rust/target/native"
export CARGO_TARGET_DIR="$TARGET_DIR"

cargo build --release --locked \
  --manifest-path "$ROOT/native/rust/Cargo.toml" \
  --target aarch64-apple-darwin \
  -p opencode-sim-native --features ios,android

cargo build --release --locked \
  --manifest-path "$ROOT/native/rust/Cargo.toml" \
  --target x86_64-apple-darwin \
  -p opencode-sim-native --features ios,android

lipo -create \
  "$TARGET_DIR/aarch64-apple-darwin/release/opencode-sim-native" \
  "$TARGET_DIR/x86_64-apple-darwin/release/opencode-sim-native" \
  -output "$ROOT/bin/opencode-sim-native"

strip -x "$ROOT/bin/opencode-sim-native"
codesign --force --sign - --timestamp=none "$ROOT/bin/opencode-sim-native"
```

Verify:

```sh
file bin/opencode-sim-native
lipo -info bin/opencode-sim-native
codesign --verify --strict --verbose=2 bin/opencode-sim-native
bin/opencode-sim-native --protocol-version
```

Important architecture caveat for this Mac:

- `/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator`
  is **arm64e only** here. `native/PrivateHeaders/CoreSimulator/CoreSimulator.tbd`
  declares `arm64-macos` and `x86_64-macos`, so an x86_64 slice can be linked,
  but it cannot be run on this Apple Silicon Mac.
- Xcode 27.2 and macOS 27.2.1 are installed here. Newer Xcode releases are
  effectively Apple Silicon-first; an Intel slice may be impossible to test on
  a supported host. Treat arm64 as the supported macOS target and x86_64 as a
  build-only, best-effort slice unless an Intel test machine is available.
- A universal binary is still useful for the pure-Rust Android/CLI code. For
  the CoreSimulator-backed iOS helpers, document that arm64 is the tested
  target. Do not claim universal support without running the x86_64 slice on an
  Intel Mac with an Intel-compatible simulator runtime.

Framework load-time caveat: if the CLI links CoreSimulator with `#[link]`, the
Mach-O records an `LC_LOAD_DYLIB` and dyld will load the framework before
`main`, even for `--protocol-version`. That is fine on a Mac with Xcode, but it
means the metadata query is not truly framework-free. If the resolver must be
able to probe the binary on a host without Xcode (or on the x86_64 slice of an
Apple Silicon Mac), either:

- `dlopen` CoreSimulator/SimulatorKit inside the iOS subcommands instead of
  linking them globally, or
- ship a separate Android/CLI binary with no Apple private-framework links.

Prefer `dlopen` for the single-binary design, and have 01/02 specify it. Until
then, treat `--protocol-version` as available only where the linked frameworks
exist.

### 2.5 The iOS Simulator artifact

`duo-touch-helper` is a different platform and must not be `lipo`-ed with the
macOS binary. Build it separately:

```sh
rustup target add aarch64-apple-ios-sim
export CARGO_TARGET_DIR="$PWD/native/rust/target/native"

cargo build --release --locked \
  --manifest-path native/rust/Cargo.toml \
  --target aarch64-apple-ios-sim \
  -p sim-duo --bin duo-touch-helper

cp native/rust/target/native/aarch64-apple-ios-sim/release/duo-touch-helper \
  bin/duo-touch-helper
codesign --force --sign - --timestamp=none bin/duo-touch-helper
```

For Intel simulators, also build `x86_64-apple-ios` (Rust's name for the x86_64
iOS Simulator target) and `lipo` the two **simulator** slices. That universal
file is unrelated to the macOS universal file. On Apple Silicon, the simulator
runtime runs the arm64 slice.

Keep the `duo-touch-helper` bin behind a non-default Cargo feature (for example
`required-features = ["duo-touch"]`) or in a separate `sim-duo-touch` crate.
Otherwise `cargo test --workspace` on macOS will try to link a
simulator-only binary for the host and fail.

### 2.6 Build orchestration: `scripts/build-native.mjs`

Keep `scripts/build-hid.mjs` as the legacy builder. Add
`scripts/build-native.mjs` with this flow:

```text
main()
  ├─ parse --universal, --android-only, --legacy-on-failure, --sign <identity>
  ├─ detect: rustc -V, cargo -V, xcode-select -p, xcrun --show-sdk-version,
  │           process.arch, macOS version
  ├─ ensure rustup targets (aarch64-apple-darwin; x86_64 only with --universal;
  │                         aarch64-apple-ios-sim for the Duo helper)
  ├─ build opencode-sim-native for each requested target
  ├─ lipo host slices; copy/lipo simulator slice separately
  ├─ strip; codesign (ad-hoc by default, Developer ID when requested)
  ├─ run bin/opencode-sim-native --selftest
  ├─ write native/manifest.json (sha256, size, protocol, features, versions)
  └─ on failure:
       if --legacy-on-failure: run scripts/build-hid.mjs
       else: exit non-zero with the cargo/xcode log path
```

Design rules:

- Default `npm run build:native` builds the host architecture only. It is fast
  and testable on this Mac.
- `npm run build:native:universal` builds both macOS slices and the simulator
  helper. Release CI uses this.
- `npm run build:native:android` builds only `sim-android`/`sim-cli` with
  Android features; it works on Linux without Xcode.
- Build logs go to `~/.cache/opencode-ios-simulator/native/build.log`. On
  failure, surface the last ~20 lines in the plugin error, not the whole log.
- `npm run check` stays TypeScript-only (`typecheck`, `test`, `build`) so a
  normal contributor does not need Rust. Add `npm run check:native` for CI.
- The build script must not write to `bin/` unless it is an explicit release
  build. First-attach fallback builds write to the cache directory (see §2.9).

### 2.7 Signing, notarization, and quarantine

There are two signing tiers.

#### Local / contributor builds

```sh
codesign --force --sign - --timestamp=none bin/opencode-sim-native
codesign --verify --strict --verbose=2 bin/opencode-sim-native
```

Ad-hoc signatures are enough for a locally built, unquarantined binary. They
are not a trust signal and will not satisfy Gatekeeper for a browser-downloaded
copy.

#### Release builds

```sh
codesign --force --options runtime --timestamp \
  --sign "Developer ID Application: <Name> (<TEAMID>)" \
  bin/opencode-sim-native

codesign --verify --deep --strict --verbose=2 bin/opencode-sim-native
spctl --assess --type execute --verbose=4 bin/opencode-sim-native
```

Rules and entitlements:

- Use hardened runtime (`--options runtime`) for the release binary.
- The pure Rust binary should need **no entitlements**. Do not add
  `com.apple.security.get-task-allow` to a release build.
- If a transitional binary loads AXe's ad-hoc `FBSimulatorControl.framework`,
  hardened runtime/library validation will reject it unless
  `com.apple.security.cs.disable-library-validation` is present. Scope that
  entitlement to the legacy helper only, never to the Rust binary that links
  Apple-signed frameworks.
- `com.apple.security.cs.debugger` is not needed for normal operation; LLDB
  runs as a separate process. If the native helper itself ever needs to debug
  another process, add it deliberately and document why.
- Sign the final `lipo` output, not each slice before `lipo`. Verify after
  signing, because `strip` and `lipo` invalidate signatures.
- `duo-touch-helper` is signed ad-hoc even for release; the simulator does not
  require Developer ID. Keep it consistent with the simulator's expectations.

Notarization:

```sh
ditto -c -k --keepParent bin/opencode-sim-native \
  dist/opencode-sim-native-<version>.zip

xcrun notarytool submit dist/opencode-sim-native-<version>.zip \
  --keychain-profile opencode-sim --wait
```

A bare Mach-O cannot be stapled. `notarytool` accepts a zip, but `stapler`
staples bundles/packages, not a raw executable. Therefore:

- If offline Gatekeeper approval is required, ship a small `.pkg` or `.app`
  wrapper and staple that. This is heavier than the npm package needs.
- For npm-installed and Node-downloaded files, `com.apple.quarantine` is
  usually absent, so notarization is a trust/CI signal rather than a launch
  gate. Do not rely on stapling for the raw binary.
- If a user downloads the release zip in a browser, the archive is quarantined.
  Test that case explicitly:

```sh
xattr -w com.apple.quarantine "0081;00000000;Safari;" bin/opencode-sim-native
spctl --assess --type execute --verbose=4 bin/opencode-sim-native
xattr -d com.apple.quarantine bin/opencode-sim-native
```

CI credentials:

- `MACOS_CERT_P12`, `MACOS_CERT_PASSWORD` for the Developer ID certificate.
- `NOTARY_APPLE_ID`, `NOTARY_TEAM_ID`, `NOTARY_PASSWORD` (app-specific
  password) or a stored `notarytool` keychain profile.
- Import the certificate into a temporary keychain:
  `security create-keychain`, `security import`, `security set-key-partition-list`.
- Never put certificates or notarization credentials in the repo or npm
  package.

### 2.8 GitHub release assets vs committed binaries

| Option | Pros | Cons | Use |
| --- | --- | --- | --- |
| Commit universal binaries in `bin/` | Zero network, zero build, works offline, same model as today | Git history grows by the binary size per release; Mach-O does not delta well; every clone pays; binary review is opaque | Short-term default |
| Publish signed/notarized GitHub release asset, download on first use | Small npm package; signed artifact; can rotate per release; dSYMs alongside | First attach needs network; GitHub rate limits; cache/checksum/atomic update code; offline installs need fallback | Long-term default |
| Git LFS | Keeps git history small | npm/OpenCode GitHub install may not fetch LFS objects; not reliable for this distribution | Do not use |

Recommendation: **hybrid**.

1. Commit a stripped universal `bin/opencode-sim-native` for the next one or two
   releases. This preserves the current "install and it works" behavior and
   gives the downloader a fallback.
2. Publish the same binary (plus dSYM and `manifest.json`) as a GitHub release
   asset, Developer ID-signed and notarized where possible.
3. Add an optional `ensureNative()` downloader keyed by package version and
   SHA-256. Prefer the package binary; use the release asset only when the
   package binary is missing or fails its health check.
4. At Stage 3, after the Swift helpers are removed, re-evaluate: if the tarball
   is above the size budget, make the release asset the default and keep a
   small committed fallback (or build-from-source fallback) for offline users.

Size budget:

- Current tarball: ~1.9 MB. A stripped universal Rust binary is expected to add
  roughly 2–3 MB compressed (measure, do not assume).
- Target: keep the tarball under ~6 MB. If it exceeds that, move the host binary
  to the release-asset path.
- Removing the four legacy Swift helpers at Stage 3 saves about 1 MB
  uncompressed, partially offsetting the Rust binary.
- Exclude `native/rust/target`, `native/__pycache__`, `*.test.ts`, and
  `docs/superpowers` from the published package. That recovers ~500 KB and
  makes the size budget easier.

### 2.9 npm/OpenCode integration and fallback when Rust is unavailable

The server should resolve a native backend lazily, once per process, with a
single in-flight promise. It must never fail plugin setup; it only disables
features.

```text
ensureNative()
  ├─ explicit OPENCODE_SIM_NATIVE_BIN path
  │    └─ validate: exists, executable, --protocol-version, protocol range
  ├─ package bin/opencode-sim-native
  │    └─ validate
  ├─ cache: ~/.cache/opencode-ios-simulator/native/<nativeVersion>/<target>/
  │    └─ validate + manifest sha256
  ├─ if cargo/rustup available:
  │    └─ run scripts/build-native.mjs --android-only (or host-only)
  │         into a temp dir, validate, atomic rename into cache
  ├─ if legacy Swift path available:
  │    └─ ensureHidBinary() / scripts/build-hid.mjs
  └─ legacy AXe CLI and Android TypeScript paths
```

Rules:

- Validation: `--protocol-version` must exit 0 within 3 seconds and return a
  protocol in the supported range. `--selftest` is optional at load time; run
  it in CI and after a build.
- Cache key: `nativeVersion + target + feature set + sha256`. Never overwrite a
  running binary. Write to `tmp-<pid>`, fsync/close, `rename` into place,
  `chmod 755`.
- Keep the last two native versions; garbage-collect older ones at startup.
- Build into the cache, not into the package directory. This fixes the
  read-only-package failure in `ensureHidBinary`.
- Environment overrides:
  - `OPENCODE_SIM_NATIVE=auto|rust|legacy|off` (default `auto` after Stage 2).
  - `OPENCODE_SIM_NATIVE_BIN=/path/to/opencode-sim-native` for development.
  - `OPENCODE_SIM_ANDROID_VIDEO=auto|rust|node` (default `auto` after the
    Android slice is verified).
  - `OPENCODE_SIM_LEGACY=1` forces the Swift/AXe path.
  - Existing `AXE_BIN` and `FFMPEG_PATH` continue to work for legacy.
- Do not set `DYLD_FRAMEWORK_PATH` for the Rust binary. That variable is only
  for the AXe-linked legacy helpers.
- Report the chosen backend in `status` (version, protocol, features, source:
  package/cache/build/legacy). This is essential for support and for deciding
  when to remove fallbacks.
- If a native operation times out or crashes, mark that feature `failed` for
  the session and use the legacy path for that operation. Do not retry a
  crashing binary in a loop.

### 2.10 CI matrix

| Job | Runner | Builds | Tests |
| --- | --- | --- | --- |
| `ts` | macOS or Linux | `npm ci`, `vite build` | `npm run typecheck`, `npm test`, `git diff --exit-code dist` |
| `native-linux` | Ubuntu | `sim-protocol`, `sim-android`, `sim-cli` with `--no-default-features --features android` | `cargo fmt --all --check`, `cargo clippy -- -D warnings`, `cargo test` |
| `native-macos` | macOS with Xcode | universal `opencode-sim-native`, iOS Simulator `duo-touch-helper` | `cargo test --workspace`, `lipo -info`, `codesign --verify`, `--selftest`, simulator smoke test |
| `release` | macOS with Xcode + signing secrets | universal build, Developer ID sign, notarize, GitHub release | artifact checksum, `spctl`, install-from-tarball test |

CI without Xcode is supported for the Android crate. The iOS crates are
`#[cfg(target_os = "macos")]` and are excluded by feature flags; do not make the
Linux job depend on private headers, AXe, or Swift.

Pin the Xcode version in CI with `xcode-select -s` or `DEVELOPER_DIR`. A
floating `latest` Xcode will eventually break private-framework builds without
a code change.

---

## 3. Versioning and compatibility

### 3.1 Version axes

Do not use one version number for everything. These are independent:

| Axis | Where | Example | Compatibility rule |
| --- | --- | --- | --- |
| Plugin package | `package.json` `version` | `0.2.0` | Semver for the installed plugin |
| GUI host API | `@opencode/plugin` dependency | `2.3.2` | Build and commit the GUI against the same API; test on OpenCode Desktop 2.3.2+ |
| GUI bundle | `dist/gui-experimental.cjs` | built from the same commit | Rebuild whenever GUI/RPC state changes; commit it |
| Server shared-state version | `SHARED_VERSION` in `src/index.ts` | `36` | Bump only when the process-global shared object shape changes |
| RPC schema | `src/rpc.ts` | unversioned today | Treat additive changes as compatible; bump the GUI when state shape changes |
| Native binary | Cargo `version` | `0.2.0` | Independent semver; package manifest maps package → native |
| Native protocol | `sim-protocol` constant | `1` | Integer; breaking op/wire changes bump it |
| Feature set | `--protocol-version` / hello | `hid.liveTouch`, `android.scrcpy` | Additive strings; unknown features are ignored |
| scrcpy server | `vendor/scrcpy/` | `5.0.1` | Pinned version + SHA-256; protocol changes require a new vendored server |
| External tools | adb/emulator/Xcode | user-installed | Capability probe at runtime; no hard version pin except documented minimums |

`SHARED_VERSION` is not a native protocol version. It exists because OpenCode
may load the plugin more than once in one process and the registry is stored on
`globalThis`. Do not conflate the two.

### 3.2 Handshake

Every native binary supports a metadata-only query:

```sh
$ bin/opencode-sim-native --protocol-version
{
  "type": "hello",
  "protocol": 1,
  "minProtocol": 1,
  "version": "0.2.0",
  "commit": "5f22aa9",
  "platform": "darwin",
  "arch": "arm64",
  "features": [
    "hid.touch",
    "hid.liveTouch",
    "hid.posture",
    "stream.annexb",
    "accessibility.ax",
    "duo.screen",
    "android.scrcpy"
  ],
  "scrcpy": ["5.0.1"]
}
```

This query must not call CoreSimulator APIs or open a device. It should work on
Linux for the Android-only build. For a binary that links CoreSimulator, dyld
still loads the framework before `main`; see the framework load-time caveat in
§2.4. Keep the iOS feature links out of the Android-only build.

Long-lived JSONL helpers also accept an explicit hello as the first request:

```json
{"id":1,"op":"hello","protocol":1,"client":"opencode-ios-simulator/0.2.0"}
{"id":1,"ok":true,"protocol":1,"minProtocol":1,"version":"0.2.0","features":["hid.touch","hid.liveTouch"]}
```

The existing Swift HID helper starts with `{"ready":true,...}` and has no
protocol field. Treat a missing protocol as **protocol 0 / legacy**. Do not
break the legacy parser while adding the new one.

For binary-stdout helpers (`stream`, `duo-screen`, `android scrcpy`), emit a
single JSON hello line on stderr before the first binary frame, or rely on the
`--protocol-version` call made by the TypeScript resolver. Stdout must remain
pure binary; never print logs there.

### 3.3 Protocol rules

- Additive optional fields are compatible. Unknown fields are ignored.
- Additive feature strings are compatible. Unknown features are ignored.
- A new operation or changed semantics bumps `protocol` by one.
- Removing an operation or changing an existing field's meaning bumps both
  `protocol` and `minProtocol`.
- The client supports `[minProtocol, protocol]`. If the binary is outside that
  range, fall back to legacy; do not attempt a partial parse.
- Per-operation failures use structured errors:
  `{"ok":false,"error":{"code":"unsupported_op","message":"..."}}`.
  The client falls back only for `unsupported_op`, `unsupported_feature`, or
  `not_implemented`, not for user errors such as "device not booted".
- Timeouts: 3 s for the metadata handshake, 8 s for normal operations, and
  operation-specific values for long actions (type, touch paths, build).
- Exit codes for the sidecar:

| Code | Meaning | Client action |
| ---: | --- | --- |
| 0 | Clean stop (stdin EOF, SIGTERM) | No error |
| 2 | Usage error | Show message; do not retry |
| 3 | Protocol mismatch | Fall back to legacy |
| 4 | Unsupported platform/feature | Fall back per feature |
| 5 | Initialization failed | Fall back; log |
| 75 | Temporary failure (device busy, socket closed) | Retry once, then fall back |

### 3.4 Compatibility matrix and migration stages

| Stage | Plugin | Native protocol | Default iOS HID | Default iOS stream | Accessibility | Android video |
| --- | --- | ---: | --- | --- | --- | --- |
| 0 (today) | 0.1.x | 0 | Swift helper / AXe | Swift helper | AXe | TS scrcpy |
| 1 | 0.2.x | 1 | Rust if `OPENCODE_SIM_NATIVE=rust`, else legacy | Rust opt-in, else legacy | AXe | TS scrcpy |
| 2 | 0.2.x/0.3.x | 1 | Rust `auto` with per-op fallback | Rust `auto` | AXe until 02 lands | Rust scrcpy opt-in |
| 3 | 0.3.x | 2 | Rust only | Rust only | Rust or AXe | Rust `auto` |
| 4 | 0.4.x | 2 | Rust only | Rust only | Rust only | Rust scrcpy; TS scrcpy removed, `screenrecord`/PNG fallbacks retained |

Migration rules:

1. Stage 0: land the crate, tests, build script, and manifest without changing
   runtime selection. The existing Swift path remains the default.
2. Stage 1: add the Rust client behind `OPENCODE_SIM_NATIVE=rust`. Compare
   behavior with golden tests and manual device runs. Do not run Rust and Swift
   HID simultaneously on the same device; duplicate taps are a real hazard.
3. Stage 2: make `auto` the default for operations that pass the handshake and
   have a capability. Keep the legacy path for every other operation.
4. Stage 3: remove the first-attach Swift build only after the iOS HID and
   stream slices have shipped for at least one release. Keep `axe serve` as an
   accessibility fallback until 02 is complete.
5. Stage 4: remove `axe` from README requirements and dependencies. Keep the
   environment variables for one release as an escape hatch, then delete them.

The GUI bundle does not need to know which native backend is active. The server
can expose it in `status` for humans and tests. Rebuild and commit
`dist/gui-experimental.cjs` whenever `src/gui.tsx`, `src/panel.tsx`, or the RPC
state shape changes; add a release check that runs `npm run build` and fails if
`git diff --exit-code dist` is dirty.

### 3.5 Keeping the Swift/AXe fallbacks working

- `src/hid.ts` continues to set `DYLD_FRAMEWORK_PATH` and spawn the legacy
  binaries exactly as today. Do not remove this until Stage 4.
- `scripts/build-hid.mjs` remains untouched and callable. The new
  `scripts/build-native.mjs` can invoke it with `--legacy-on-failure`.
- `src/axe.ts` remains the accessibility and fallback input implementation. The
  Rust HID path should implement the same operations behind a shared
  `HidBackend` interface so `manager.ts` can choose per operation.
- Keep the legacy helper filenames in `bin/` for at least one release after the
  Rust default flips. This lets a user recover with
  `OPENCODE_SIM_LEGACY=1` without reinstalling.
- Document the fallback in error messages: "The Rust helper failed; using the
  Swift/AXe path" once, not on every tap.

---

## 4. Android assessment

### 4.1 Current pipeline

```text
AndroidManager
  └─ AndroidRuntime
       ├─ AndroidTools ── adb, emulator, avdmanager, sdkmanager (child processes)
       ├─ EmulatorClient ── emulator gRPC over HTTP/2 + bearer token
       ├─ startScrcpy
       │    ├─ adb push vendor/scrcpy-server-v5.0.1
       │    ├─ adb forward tcp:<port> localabstract:scrcpy_<scid>
       │    ├─ adb shell CLASSPATH=... app_process ... Server 5.0.1 ...
       │    ├─ TCP connect to 127.0.0.1:<port>
       │    └─ ScrcpyPacketReader -> H.264 access units
       ├─ startScreenrecord
       │    └─ adb exec-out screenrecord --output-format=h264 ...
       └─ frames() -> gRPC streamScreenshot PNG
```

The Node process owns every lifecycle decision. The only code that runs on the
device is the scrcpy server JAR, `screenrecord`, `uiautomator`, and the normal
Android shell tools.

### 4.2 What can move to Rust, and what should not

| Component | Move to Rust? | Value | Risk / effort | Decision |
| --- | --- | --- | --- | --- |
| ADB host-server protocol (`host:transport`, `shell,v2`, `sync`, `forward`) | Later | Medium: persistent connections, clean cancellation, no per-command process | High: undocumented-ish protocol, auth/transport/shell-v2/sync edge cases, install streaming | Keep `adb` CLI for now |
| ADB CLI wrapper (`adb devices`, `shell`, `install`, `logcat`, `uiautomator`) | No | None; process spawn is cheap relative to device I/O | Low, but duplicates robust tooling | Keep shelling out |
| Emulator launch and free-port selection | No | Low: already works and integrates with Node lifecycle | Process ownership/teardown complication if helper owns it | Keep in Node |
| Emulator gRPC (`streamScreenshot`, `streamInputEvent`, clipboard) | Maybe later | Medium: one Rust device session could own input + video | Medium: tonic/prost, proto drift, duplicate working code | Keep Node for now |
| AVD inventory/list and `config.ini` parsing | No | Low: current direct scan is already fast | Low, but little gain | Keep current |
| AVD create/delete/rename/wipe | No | Low: `avdmanager` handles Java, licenses, profiles, disk images | High: direct `.ini`/directory mutation is brittle | Keep `avdmanager` / `emulator` |
| scrcpy server launch + push + forward | Yes, first slice | Medium: removes Node socket/protocol code, deterministic teardown | Low/medium: still shells to adb | Move to Rust sidecar |
| scrcpy packet demux | Yes, first slice | High confidence, small code, testable without a device | Low | Move to Rust sidecar |
| H.264 **decode** | No | Negative: moves CPU to the server and needs raw-frame IPC; WebCodecs already decodes in the renderer | High: VideoToolbox/FFI or a decoder dependency | Keep WebCodecs |
| `screenrecord` process + AUD framing | Maybe second slice | Medium: same framed-output contract as scrcpy | Low/medium | Keep TS until scrcpy slice ships |
| gRPC PNG fallback | No | Low: works and is only a fallback | Medium | Keep Node |
| Emulator console/telnet | No | Not used today | Low | Do not add |

Two distinctions matter:

- **Demuxing** the scrcpy container is not decoding. The sidecar parses the
  12-byte packet header and emits the H.264 payload. This is small, safe, and
  useful.
- **Decoding** H.264 in Rust would compete with the browser's WebCodecs path.
  The current design deliberately keeps decode in the renderer. A future
  headless/agent-only path could request PNG frames from the emulator gRPC API,
  which already exists, rather than adding a continuous Rust decoder.

### 4.3 Why not start with an ADB client?

Implementing the ADB host protocol first would be the largest and least
validated part of the migration:

- ADB's host protocol is a length-prefixed smart-socket protocol with multiple
  services (`host:`, `host-serial:`, `host-transport-id:`, `host-forward:`),
  shell v2 framing, sync framing for push/pull, and install streaming.
- The local ADB server is already running and is maintained by the Android SDK.
  Replacing the CLI does not remove an install dependency; `adb` is still
  required for `install`, `logcat`, and device management.
- The latency-sensitive paths are already not adb-CLI-bound: input goes over
  gRPC, and video goes over a scrcpy TCP socket. Process startup for `wm size`
  or `getprop` is negligible.
- A bug in an ADB client can corrupt installs or leave transports open, which
  is much worse than spawning a known-good binary.

Revisit the ADB client only if the Rust helper needs to own the whole device
session, or if the plugin later supports a host without `adb` on `PATH` (not a
current goal).

### 4.4 Recommended smallest useful Rust slice

**`opencode-sim-native android scrcpy` — a scrcpy session sidecar.**

It owns the part that is currently Node-specific and protocol-heavy, while
still delegating device transport to the installed `adb`:

```text
opencode-sim-native android scrcpy
  --adb /Users/.../platform-tools/adb
  --serial emulator-5554
  --server vendor/scrcpy/scrcpy-server-v5.0.1
  --width 540
  --bitrate 4000000
  --max-fps 60
  [--raw]                 # tests/tools: raw Annex-B, no length prefix
  [--connect-port N]      # test hook: skip adb forward and connect to N
```

Behavior:

1. Generate a scid exactly as `src/android/scrcpy.ts` does.
2. Verify the server JAR's SHA-256 against the pinned
   `764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536`, then
   `adb -s <serial> push <server> /data/local/tmp/scrcpy-server.jar`.
3. Pick a free loopback port, then
   `adb -s <serial> forward tcp:<port> localabstract:scrcpy_<scid>`.
4. Spawn
   `adb -s <serial> shell CLASSPATH=... app_process / com.genymobile.scrcpy.Server 5.0.1 ...`
   with `scid`, `log_level=error`, `audio=false`, `control=false`,
   `cleanup=true`, `tunnel_forward=true`, `send_device_meta=false`,
   `send_dummy_byte=false`, `max_size=<max(width,height)>`,
   `video_bit_rate=<bitrate>`, `max_fps=60`.
5. Connect to `127.0.0.1:<port>`, read the 4-byte codec, require `h264`.
6. Parse 12-byte packet headers, skip session/config packets, and emit each
   media payload as `[u32 big-endian length][Annex-B access unit]` on stdout.
7. On stdin EOF, SIGTERM, or SIGINT: kill the adb child, remove the forward,
   remove the remote JAR, exit 0. The scrcpy server's `cleanup=true` handles
   the device-side process.
8. On a recoverable failure, exit 75. The TypeScript layer already has a
   one-restart policy for scrcpy; keep it there rather than duplicating it in
   Rust.

Why this is the right first slice:

- It is a complete, user-visible path: the pane still shows `Video: scrcpy`.
- It removes the Node TCP socket, scrcpy packet reader, and scrcpy process
  cleanup from the hot path, replacing them with testable Rust.
- It does not require Xcode, private frameworks, AXe, gRPC, or a new Android
  dependency. It builds and tests on Linux.
- It creates the `sim-android` crate that can later grow an ADB client, gRPC
  client, or screenrecord path without changing the packaging model.
- It preserves the existing fallback chain: if the sidecar fails, the manager
  marks scrcpy failed and tries `screenrecord`, then gRPC PNG.

Contract details:

| Stream | Format |
| --- | --- |
| stdout | `[u32be length][H.264 Annex-B access unit]`, repeated. No session metadata. With `--raw`, plain Annex-B for `ffprobe` and debugging. |
| stderr | One JSON object per line: `{"event":"hello",...}`, `{"event":"ready","codec":"h264"}`, `{"event":"warning",...}`, `{"event":"error","message":"..."}`. Logs never go to stdout. |
| stdin | No commands; EOF means stop. This makes parent death and test cleanup deterministic. |

### 4.5 Android non-goals for this slice

- No adb protocol implementation.
- No emulator launch/port ownership.
- No AVD mutation.
- No gRPC implementation.
- No H.264 decoder.
- No renderer or GUI changes.
- No `screenrecord` replacement yet.

---

## 5. First implementation slice

### 5.1 Files and artifacts

| Path | Kind | Purpose |
| --- | --- | --- |
| `native/rust/Cargo.toml` | new | Workspace, profiles, members |
| `native/rust/Cargo.lock` | new, committed | Reproducible dependency graph |
| `native/rust/rust-toolchain.toml` | new | Pin compiler |
| `native/rust/.cargo/config.toml` | optional | Keep Cargo output under `target/native` when Cargo runs from the workspace |
| `native/rust/crates/sim-protocol/` | new | JSONL hello/error/capability types |
| `native/rust/crates/sim-android/` | new | scrcpy session, packet reader, adb command construction |
| `native/rust/crates/sim-cli/` | new | `opencode-sim-native` binary and `android scrcpy` dispatch |
| `scripts/build-native.mjs` | new | Build, lipo, sign, manifest, selftest |
| `scripts/verify-native.mjs` | new | Artifact and manifest verification |
| `native/manifest.json` | new, generated | Version, protocol, features, sha256, sizes |
| `bin/opencode-sim-native` | generated | Universal macOS host binary |
| `src/android/scrcpy-native.ts` | new | TypeScript adapter behind a flag |
| `src/android/scrcpy-native.test.ts` | new | Fake-helper tests |
| `src/android/runtime.ts` | small change later | Select native scrcpy when enabled |
| `dist/gui-experimental.cjs` | unchanged | No GUI change in this slice |

Do not change `src/android/scrcpy.ts` in the first commit. It remains the
fallback. The adapter can call the native helper when
`OPENCODE_SIM_ANDROID_VIDEO=rust`, and otherwise call the existing
`startScrcpy`.

### 5.2 Build commands

Host-only development build:

```sh
cd native/rust
export CARGO_TARGET_DIR="$PWD/target/native"
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

cd ../..
rustup target add aarch64-apple-darwin
cargo build --release --locked \
  --manifest-path native/rust/Cargo.toml \
  --target aarch64-apple-darwin \
  -p opencode-sim-native --features ios,android
```

Release-style universal build:

```sh
rustup target add x86_64-apple-darwin
npm run build:native:universal
npm run verify:native
```

Android-only CI build (no Xcode, no private frameworks):

```sh
cargo test --locked \
  --manifest-path native/rust/Cargo.toml \
  --no-default-features --features android
```

### 5.3 Tests

| Level | Test | What it proves |
| --- | --- | --- |
| Rust unit | `ScrcpyPacketReader`: fragmented 12-byte headers, session packet, config/key flags, max packet rejection, multiple packets per chunk, packet split across chunks | Protocol parser matches `src/android/scrcpy-protocol.ts` |
| Rust unit | `scrcpy_args`: push, forward, shell, cleanup strings match the current TS exactly | No accidental scrcpy option drift |
| Rust unit | CLI parser: `--protocol-version`, `--raw`, `--connect-port`, missing args, exit codes | Stable public contract |
| Rust integration | Fake adb script + local `TcpListener` + fixture bytes; assert emitted frames, cleanup calls, exit 75 on socket close | End-to-end sidecar without an emulator |
| Rust integration | Parent stdin EOF and SIGTERM cause forward removal and child cleanup | No orphaned adb/device processes |
| TypeScript | `src/android/scrcpy-native.test.ts` with a fake helper: frames, first-frame callback, stderr error, stop, restart | Adapter contract and fallback behavior |
| Packaging | `scripts/verify-native.mjs`: `lipo -info` contains `arm64` and `x86_64`, signature verifies, manifest sha matches, `--protocol-version` JSON valid, `--selftest` passes | Release artifact is usable |
| Manual | `planner_phone_17` attach, 10 detach/attach cycles, compare pane FPS/frame size, check `adb forward --list` and `ps` | Real-device acceptance |

Fixture generation:

- Capture a short scrcpy session from a real device into
  `native/rust/crates/sim-android/tests/fixtures/scrcpy-session.bin`: codec
  header, one session packet, one config packet, one keyframe, two delta frames.
- Keep it under ~100 KB; if larger, trim to the first keyframe and one delta.
- Store the fixture in git. It contains no device identifiers or user data.

Fake adb:

- `tests/fixtures/fake-adb.sh` logs every invocation to `FAKE_ADB_LOG`.
- `push` and `forward` succeed; `forward --remove` and `shell rm` are logged.
- The test passes `--connect-port` and serves fixture bytes from a local
  `TcpListener`, so no real adb server or emulator is needed.
- Assert the log contains the exact remote path, scid, forward port, and
  cleanup commands.

### 5.4 Verification on this Mac

Environment at the time of writing:

| Item | Value |
| --- | --- |
| macOS | 27.2.1 (26B131), Apple M4, arm64 |
| Xcode | 27.2 (27B52), macOS SDK 27.2 |
| Rust | rustc 1.97.1, cargo 1.97.1 |
| Installed Rust targets | `aarch64-apple-darwin`; Android targets; `x86_64-apple-darwin` is **not** installed |
| Android SDK | `~/Library/Android/sdk` |
| platform-tools | adb 1.0.41 / 37.0.1 |
| emulator | 37.3.10.0 |
| cmdline-tools | `latest` |
| system images | android-35, android-37.0, android-37.1 |
| NDK | 28.2.13676358 (not needed for this host-side helper) |
| AVD | `planner_phone_17`, API 37.0, google_apis_playstore, arm64-v8a, Pixel 7, 1080×2400 @ 420 dpi, 6 GB RAM |
| AVD state | stopped; `default_boot` snapshot exists; AVD directory ~12 GB |
| AVD config | `hw.gpu.enabled=no`, `hw.gpu.mode=auto`, `fastboot.forceFastBoot=yes` |

Start the emulator the same way the runtime does:

```sh
ADB="$HOME/Library/Android/sdk/platform-tools/adb"
EMULATOR="$HOME/Library/Android/sdk/emulator/emulator"

"$EMULATOR" \
  -avd planner_phone_17 \
  -no-window -no-audio -no-boot-anim \
  -gpu swiftshader_indirect \
  -port 5554 \
  -grpc 8554 \
  -grpc-use-token \
  > /tmp/planner_phone_17.log 2>&1 &
```

Notes:

- Port 5554 is the adb port; 5555 is the emulator console; 8554 is gRPC. The
  runtime chooses a free even adb port and a free gRPC port, then passes
  `-port` and `-grpc`.
- The runtime tries `host`, `auto`, then `swiftshader_indirect` headlessly, then
  `auto`/`host` windowed with a cold boot. The command above is the fast
  manual equivalent for this AVD; use `-gpu host` first if it works.
- The discovery file appears under
  `~/Library/Caches/TemporaryItems/avd/running/pid_<pid>.ini` (with fallbacks
  in `$TMPDIR/avd/running` and `~/.android/avd/running`). It contains
  `port.serial`, `avd.name`, `grpc.port`, and `grpc.token`.

Wait for boot:

```sh
"$ADB" wait-for-device
until [ "$("$ADB" -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
  sleep 1
done
"$ADB" -s emulator-5554 shell wm size
"$ADB" -s emulator-5554 shell wm density
```

Run the helper against the live device:

```sh
bin/opencode-sim-native --protocol-version

bin/opencode-sim-native android scrcpy \
  --adb "$ADB" \
  --serial emulator-5554 \
  --server vendor/scrcpy/scrcpy-server-v5.0.1 \
  --width 540 \
  --bitrate 4000000 \
  --raw \
  > /tmp/opencode-scrcpy.h264
```

Validate:

```sh
xxd -l 32 /tmp/opencode-scrcpy.h264
ffprobe -f h264 /tmp/opencode-scrcpy.h264
```

Then run the pane and confirm:

- `Video: scrcpy` in the Android status.
- ~540 px width, ~50 fps on a swipe, average frame size in the same range as
  the README's ~6 KB measurement.
- The live pane still responds to taps/drags through gRPC; this slice does not
  touch input.

Cleanup checks after stopping the helper (Ctrl-C or SIGTERM):

```sh
"$ADB" -s emulator-5554 forward --list
"$ADB" -s emulator-5554 shell ps -A | rg com.genymobile.scrcpy || true
"$ADB" -s emulator-5554 shell ls -l /data/local/tmp/scrcpy-server.jar
```

Expected: no forward for the selected port, no scrcpy process, and the remote
JAR removed (or the cleanup command logged as successful). Repeat attach/detach
ten times and check `pgrep -fl "opencode-sim-native android scrcpy"` is empty
between cycles.

Compare with the current path:

```sh
OPENCODE_SIM_ANDROID_VIDEO=node npm test
npm run typecheck
npm run build
```

The existing `startScrcpy` path must still pass its tests. The native adapter
must not change `AndroidVideoSource.kind`; it remains `"scrcpy"` so the state
and fallback chain stay compatible.

### 5.5 Acceptance criteria and rollback

Accept:

- Protocol metadata returns within 100 ms.
- First H.264 access unit arrives within 2 s of helper start on a booted AVD.
- Frame stream is byte-compatible with the existing `AndroidFrameStream`
  contract (length-prefixed Annex-B access units).
- No orphaned adb child, forward, or scrcpy server after stop or parent death.
- `OPENCODE_SIM_ANDROID_VIDEO=node` still works unchanged.
- Helper failure falls through to `screenrecord`, then gRPC PNG, with the same
  user-visible error behavior as today.
- `npm pack --dry-run` shows the new binary mode 755 and no Cargo `target/`
  files.
- Universal host binary is under the size budget and passes `lipo -info` and
  `codesign --verify`.

Rollback:

- Set `OPENCODE_SIM_ANDROID_VIDEO=node` or `OPENCODE_SIM_NATIVE=legacy`.
- Rename or remove `bin/opencode-sim-native`; the resolver falls back.
- Pin the previous plugin version. The old package contains its own legacy
  binaries; no cache migration is needed.

---

## 6. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Code signing certificate unavailable or expired | Release cannot be Developer ID-signed/notarized; users may see Gatekeeper warnings | Ad-hoc sign local builds; keep release secrets in CI; fail the release job if signing/verification fails; publish checksums |
| Gatekeeper/quarantine | Downloaded binary blocked or prompted | Prefer npm/Node download (no quarantine xattr); Developer ID sign; notarize release archive; test with an explicit quarantine xattr; use a `.pkg` only if offline approval is required |
| macOS/Xcode private API drift | CoreSimulator/SimulatorKit calls break after an Xcode update | Deployment target + runtime capability probes; pin Xcode in CI; keep AXe/Swift fallback through Stage 3; add a smoke test per Xcode major |
| Universal x86_64 slice cannot be tested here | Claims of Intel support may be false; CoreSimulator is arm64e-only on this Mac | Mark arm64 supported; build x86_64 best-effort; require an Intel test machine before claiming support; keep `lipo -info` and metadata smoke tests |
| npm package size / git history | Slow installs, large clones, GitHub package limits | Strip/LTO, universal only when needed, release-asset fallback, prune tests/internal docs/`__pycache__`, size budget in CI |
| CI without Xcode | iOS crates/builds fail on Linux runners | Split Linux Android job from macOS iOS job; use feature flags and target cfgs; do not invoke `xcrun` from `build.rs`; keep `Cargo.lock` |
| Hardened runtime/library validation | Rust binary fails to load AXe's unsigned frameworks | Do not link AXe in the Rust path; link only Apple-signed frameworks; scope `disable-library-validation` to the legacy helper if needed |
| Private framework use / notarization policy | Apple may reject or flag the binary | Use Developer ID (not App Store); document private API use; keep a public-API fallback; legal review before wide release |
| Rust/Swift protocol mismatch | Opaque failures or duplicate input | Protocol handshake, capability flags, golden fixtures, per-op fallback, no dual HID in production |
| adb/emulator/scrcpy version drift | Commands or packet formats change | Pin scrcpy server + SHA; pin/CI-test adb/emulator versions; capability probes; fallback chain; keep `screenrecord` and PNG |
| Orphaned native processes | Leaked adb forwards, device processes, CPU | stdin EOF + signal cleanup, process groups, explicit `forward --remove`/`rm`, 10-cycle test, parent-death detection |
| Read-only package directory | First-attach build fails | Build into versioned cache; atomic rename; never write into package; use committed binary when available |
| Update/cache poisoning | Wrong or partial binary runs | SHA-256 manifest, HTTPS, atomic temp+rename, signature verification where possible, health check, keep last two versions |
| Licensing | AXe is GPL-3.0; FBSimulatorControl is MIT; scrcpy is Apache-2.0 | Clean-room Rust implementation; do not copy AXe GPL code; retain MIT/Apache notices; review before removing AXe |
| Multiple sessions/helpers | Device contention, duplicate streams | One helper per attached session; session-scoped registry already exists; serialize via `manager.human`; do not share a mutable native singleton without a session key |

Top risks, in order:

1. **Signing, notarization, and private-framework loading.** This is the most
   likely release blocker and the hardest to test without an Apple Developer
   account.
2. **Universal x86_64 support is not verifiable on this Mac.** CoreSimulator is
   arm64e-only here and Xcode 27 is Apple Silicon-first. Treat arm64 as
   supported until proven otherwise.
3. **npm package size and update distribution.** A universal Rust binary plus
   four legacy helpers can push the tarball past a comfortable size; the
   release-asset path must be designed before it is needed, not after.
4. **CI without Xcode and Xcode version drift.** The Android crate must build on
   Linux; the iOS crates must be isolated behind macOS features and a pinned
   Xcode.
5. **Android external-tool drift and orphan cleanup.** scrcpy/adb/emulator are
   moving targets; the sidecar must clean up deterministically and preserve the
   existing fallback chain.

---

## 7. Recommended sequence

1. **Slice 0 — crate and tests.** Add `sim-protocol`, `sim-android`, and
   `sim-cli`; implement the scrcpy packet reader, argument builder, and fake-adb
   integration test. No TypeScript changes, no release artifact.
2. **Slice 1 — artifact and pipeline.** Add `scripts/build-native.mjs`,
   `scripts/verify-native.mjs`, `native/manifest.json`, universal lipo/sign,
   and the cache-aware `ensureNative()` resolver. Keep the Swift path as the
   default.
3. **Slice 2 — Android canary.** Add `src/android/scrcpy-native.ts`, wire it
   behind `OPENCODE_SIM_ANDROID_VIDEO=rust`, and verify on `planner_phone_17`.
   Compare FPS, frame size, cleanup, and fallback behavior.
4. **Slice 3 — protocol and auto.** Add the hello handshake to the HID/stream
   clients from 01/02, make `auto` the default for features that pass, and
   report the backend in `status`.
5. **Slice 4 — remove the Swift build.** After one release of Rust-by-default
   HID/stream and completion of 02, drop the first-attach Swift build and AXe
   from the requirements. Keep `OPENCODE_SIM_LEGACY=1` for one release.
6. **Slice 5 — package cleanup.** Remove legacy binaries, prune tests/internal
   docs/`__pycache__` from `files`, and decide whether the host binary stays
   committed or moves fully to the release-asset downloader.

The ordering is deliberate: the Android sidecar is the lowest-risk way to
prove the Cargo workspace, universal build, signing, manifest, cache, and
protocol handshake before the iOS private-framework work depends on them.
