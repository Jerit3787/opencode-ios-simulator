# 01 — Rust-native iOS Simulator input and video

- **Status:** design proposal
- **Scope:** replace the iOS input/video native helpers (`native/hid-helper.swift`,
  `native/stream-helper.swift`, `native/duo-screen-helper.swift`,
  `native/duo-touch-helper.m`) and their TypeScript clients
  (`src/hid.ts`, `src/stream.ts`, `src/duo.ts`) with Rust implementations.
- **Non-goals:** replacing AXe's accessibility tree, `simctl` device lifecycle,
  Android, or the OpenCode pane. Those stay where they are.
- **Verified against:** macOS 27.2.1, Xcode 27.2 (27B52), CoreSimulator 1174.21,
  AXe 2.1.1 (`FBSimulatorControl` from
  `/opt/homebrew/Cellar/axe/2.1.1/libexec/Frameworks`), and a booted
  iPhone 18,1 simulator. The repo is at `5f22aa9`.

The target end state is:

1. The plugin no longer needs AXe installed to tap, swipe, type, press buttons,
   rotate, or stream video.
2. `bin/ios-sim-hid`, `bin/ios-sim-stream`, `bin/duo-screen-helper`, and
   `bin/duo-touch-helper` keep their current command-line and wire contracts so
   the TypeScript layer needs no behavioural change.
3. AXe remains an optional fallback and remains required for accessibility
   (`describe`, `tapTarget`, fast screenshots) until a separate project replaces
   that path.

---

## 1. Current API and protocol inventory

### 1.1 Artifacts, owners, and lifetimes

| Artifact | Source | Built by | Runs where | Wire format | Lifetime |
| --- | --- | --- | --- | --- | --- |
| `bin/ios-sim-hid` | `native/hid-helper.swift` | `scripts/build-hid.mjs` (`swiftc`) | macOS host | NDJSON on stdin/stdout; logs on stderr | One process per attached simulator/session |
| `bin/ios-sim-stream` | `native/stream-helper.swift` | `scripts/build-hid.mjs` (`swiftc`) | macOS host | Raw H.264 (Annex-B or fMP4) on stdout; logs on stderr | One child per HTTP stream request |
| `bin/duo-screen-helper` | `native/duo-screen-helper.swift` | `scripts/build-hid.mjs` (`swiftc`) | macOS host | JPEG frames or length-prefixed H.264 on stdout; logs on stderr | One child per Duo stream request |
| `bin/duo-touch-helper` | `native/duo-touch-helper.m` | `scripts/build-hid.mjs` (`clang`, iphonesimulator SDK) | **Inside the simulator** via `xcrun simctl spawn` | Plain text/exit codes; one command per process | One process per tap/swipe/path/hinge query |

The committed binaries are all `Mach-O 64-bit executable arm64` and ad-hoc
signed (`codesign -dv` reports `Signature=adhoc`, no TeamIdentifier). The host
helpers link AXe's frameworks by absolute Homebrew path:

```
bin/ios-sim-hid:
  /opt/homebrew/opt/axe/libexec/Frameworks/FBSimulatorControl.framework/...
  /opt/homebrew/opt/axe/libexec/Frameworks/FBControlCore.framework/...
```

That absolute link means the committed `ios-sim-hid` and `ios-sim-stream` fail
to launch on a machine without AXe installed at the same path. Removing that
dependency is the main practical win of the Rust port.

### 1.2 `ios-sim-hid` protocol

**Invocation** (`native/hid-helper.swift:107-115`):

```
ios-sim-hid --udid <udid>
```

Exit codes: `2` bad usage, `3` simulator not found, `1` startup failure.
The parent spawns it with `stdio: ["pipe","pipe","pipe"]` and
`nativeEnvironment()` (`src/hid.ts:87-90`).

**Startup** (`native/hid-helper.swift:118-132`): the helper builds
`FBSimulatorControl`, finds the simulator by UDID, creates
`FBSimulatorHID(for:transport:.dtuhid)`, and emits one of:

```json
{"ready":true,"transport":"dtuhid","liveTouch":true}
{"ready":false,"error":"simulator not found"}
```

The parent waits at most 15 s for `ready` (`src/hid.ts:163-170`). It sets
`liveTouch` from the ready line; the manager gates direct touch on it
(`src/manager.ts:1646-1653`).

**Request envelope** (`src/hid.ts:172-200`):

```json
{"id":17,"op":"tap","x":120.5,"y":300}
```

`id` starts at 1 and increments per request. The helper answers on one line:

```json
{"id":17,"ok":true}
{"id":17,"error":"tap needs x and y"}
```

The TypeScript parser only looks for `ready`, `id`, and `error`; extra fields
are ignored (`src/hid.ts:123-149`). A malformed request is answered with
`{"id":0,"error":"invalid JSON"}` (`native/hid-helper.swift:134-140`).

**Operations** (native dispatch at `native/hid-helper.swift:146-365`):

| `op` | Fields | Success response | TS caller | TS timeout |
| --- | --- | --- | --- | --- |
| `ping` | — | `{"id":n,"ok":true}` | none currently (available) | 5 s |
| `tap` | `x`, `y`, optional `duration` | `{"id":n,"ok":true}` | defined but unused; UI taps are composed from `touchDown`/`touchUp` | 8 s |
| `swipe` | `x1`,`y1`,`x2`,`y2`, optional `duration` (default 0.3) | `{"id":n,"ok":true}` | `manager.swipe` (`src/manager.ts:1830`) | 8 s |
| `touch` | `x`,`y`,`phase:"down"|other` | `{"id":n,"ok":true}` | none | 8 s |
| `touchDown` | `x`,`y` | `{"id":n,"ok":true}` | `TouchStream` down (`src/manager.ts:1682`) | 8 s |
| `touchMove` | `x`,`y` | `{"id":n,"ok":true}` | `TouchStream` move (`src/manager.ts:1686`) | 8 s |
| `touchUp` | optional `x`,`y` | `{"id":n,"ok":true}` | `TouchStream` up (`src/manager.ts:1689-1691`) | 8 s |
| `touchPath` | `points:[{x,y,dt_ms?}]`, 2+ samples | `{"id":n,"ok":true}` | `manager.touchPath` (`src/manager.ts:1365`); Duo uses `duoPath` instead | `max(15 s, total + 10 s)` |
| `touch2Path` | `points:[{x1,y1,x2,y2,dt_ms?}]` | `{"id":n,"ok":true}` | `manager.touch2Path` (`src/manager.ts:1385`) | `max(15 s, total + 10 s)` |
| `button` | `button`: `home`, `lock`, `siri`, `side-button`, `apple-pay` | `{"id":n,"ok":true}` | `manager.button` (`src/manager.ts:1879`) | 8 s |
| `key` | `keycode` | `{"id":n,"ok":true}` | `manager.key` (`src/manager.ts:1889`) | 8 s |
| `keyCombo` | `modifiers:[number]`, `keycode` | `{"id":n,"ok":true}` | `manager.keyCombo` (`src/manager.ts:1232`) | 12 s |
| `posture` | — | `{"id":n,"ok":true,"degrees":...,"mechanical":...,"minimum":...,"maximum":...,"capability":"..."}` | `manager.posture` for non-Duo (`src/manager.ts:1431`) | 12 s |
| `setPosture` | `degrees` | same shape plus `"already"` | `manager.setPosture` for non-Duo (`src/manager.ts:1510`) | 20 s |
| `orientation` | `orientation`: `portrait`, `portraitUpsideDown`, `landscapeLeft`, `landscapeRight` | `{"id":n,"ok":true}` | `manager.rotate` (`src/manager.ts:1906`) | 8 s |
| `volume` | `direction`: `up` or `down` | `{"id":n,"ok":true}` | `manager.button` volume (`src/manager.ts:1875`) | 10 s |
| `keyboard` | `enabled` | `{"id":n,"ok":true}` | `manager.applyDefaultKeyboard` / `setHardwareKeyboard` (`src/manager.ts:1271`, `1283`) | 8 s |
| `slowAnimations` | `enabled` | `{"id":n,"ok":true}` | `manager.setSlowAnimations` (`src/manager.ts:1262`) | 8 s |

Semantics that must be preserved:

- **Tap** is not implemented by calling the native `tap` op. `manager.tap`
  pushes `touchDown`, optionally sleeps up to 10 s, pushes `touchUp`, and drains
  the `TouchStream` (`src/manager.ts:1748-1775`). `TouchStream` serializes
  touches, coalesces moves, and guards stale contacts with a generation counter
  (`src/touch.ts:1-120`). The native helper sees `touchDown`/`touchMove`/
  `touchUp`, not `tap`.
- **`touchUp` is idempotent.** `manager.dispatchTouch` can call it twice
  (`src/manager.ts:1689-1691`); the native helper tracks `touching` and ignores
  an `up` when no contact is open (`native/hid-helper.swift:204-215`).
- **Touch path timing.** `dt_ms` is clamped to `0...1000`; total delay is capped
  at 30 s; the first sample is `down`, the last is `up`, everything between is
  `down` (`native/hid-helper.swift:217-259`). The TypeScript side separately
  validates 2–256 samples and a 30 s total (`src/tool.ts:356-407`).
- **Swipe shape.** The helper delegates to `FBSimulatorHIDEvent.swipe`, which
  generates a down event every `delta` (10 points), sleeps `duration/(steps+2)`
  between them, adds one extra down at the end, then sends `up`. This exact
  cadence is what makes the gesture feel like the current pane.
- **Button aliases.** `apple-pay` is a double side-button press on DTUHID, not
  a single usage. The current FBSimulatorControl rewrites it to two
  `sideButton` down/up pairs with a 150 ms gap.
- **Volume** is a special case: the helper opens a second DTUHID connection to
  the digitizer service, sends a barrier probe, then an `IndigoButtonEvent`
  with usage page `0x0C` and usage `0xE9` (up) or `0xEA` (down), sleeps
  120 ms, and cancels (`native/hid-helper.swift:35-105`, `343-348`).
- **Orientation** is not DTUHID. `FBSimulatorHIDEvent.deviceOrientation` sends a
  Purple/GSEvent mach message to `PurpleWorkspacePort`
  (`native/PrivateHeaders/...`, FBSimulatorHID API; see §2.2).
- **Posture** is only meaningful on a hinged device. The manager routes iPhone
  Duo to `src/duo.ts`; on every other device `helper.posture()` is expected to
  fail with a message containing "no hinge" so `postureError` can translate it
  (`src/manager.ts:88-105`).

**Failure and cleanup:**

- A per-op failure emits `{"id":n,"error":"..."}` and keeps the helper alive.
- A startup failure emits `ready:false` and exits.
- On EOF the helper lifts any open touch and calls `hid.disconnect()`
  (`native/hid-helper.swift:374-380`).
- The parent `dispose()` ends stdin, sends `SIGTERM`, and rejects all pending
  requests (`src/hid.ts:338-348`).
- If the process closes unexpectedly, `failAll` rejects pending requests and
  invokes the manager's `onClosed` callback, which clears `this.hid` and
  notifies the pane (`src/hid.ts:151-161`, `src/manager.ts:736-747`).

### 1.3 `ios-sim-stream` protocol

**Invocation** (`native/stream-helper.swift:38-46`):

```
ios-sim-stream --udid <udid> [--fps 30] [--scale 0.5] [--bitrate 4000000]
               [--format annexb|fmp4]
```

Defaults: fps 30, scale 0.5 (clamped 0.25–1), bitrate 4 Mbps (clamped
1–12 Mbps), format `annexb`. `src/stream.ts` always passes `--fps 60`
(`src/stream.ts:253-267`).

**Startup diagnostics** (stderr, observed):

```
control ready
simulator ready
stream created
streaming started
```

**Stdout:**

- Annex-B mode: every `FBDataConsumer.consumeData` callback is prefixed with a
  4-byte big-endian length and written to stdout (`native/stream-helper.swift:16-27`).
  This is **one length-prefixed chunk per callback**, not necessarily one
  access unit. On this Mac the first keyframe arrived as three chunks:

  ```
  00 00 00 18  00 00 00 01 67 ...   (SPS, 24 bytes)
  00 00 00 08  00 00 00 01 68 ...   (PPS, 8 bytes)
  00 00 44 7C  00 00 00 01 65 ...   (IDR, 17,532 bytes)
  ```

  The README's "one framed message per encoded access unit" describes the
  renderer's grouping, not the helper's actual chunking. The TypeScript
  `FramedReader` accepts either per-NAL or per-AU chunks; `AnnexBParser` holds
  SPS/PPS until a slice arrives (`src/annexb.ts:64-139`). A Rust replacement
  must preserve this tolerance and should preserve the existing per-callback
  chunking for `ios-sim-stream` to avoid changing latency/decoder behaviour.
- fMP4 mode: raw fragmented MP4 bytes, no length prefix
  (`native/stream-helper.swift:71-76`). The `<video>` fallback consumes it
  directly.

**HTTP layer** (`src/stream.ts:119-311`):

- `SimulatorStream` creates one loopback HTTP server on a random port with a
  random UUID token per `SimulatorStream` instance.
- Routes: `/stream.h264` (`annexb`, `video/h264`) and `/stream.mp4` (`fmp4`,
  `video/mp4`).
- Query: `udid`, `token`, `e` (epoch), `scale`, `bitrate`, optional
  `display`, `dw`, `dh`, `rot`.
- A request without `display` spawns `ios-sim-stream` and pipes stdout to the
  response. A request with `display` goes to the Duo path.
- `response.on("close")` / `request.on("aborted")` sends `SIGINT` to the child
  (`src/stream.ts:270-299`).
- The server is created once in `manager.init` and reused; URLs are regenerated
  with a new `streamEpoch` whenever display geometry changes
  (`src/manager.ts:429-443`, `887`, `922`, `1476`).

### 1.4 `duo-screen-helper` protocol

**Invocation** (`native/duo-screen-helper.swift:318-329`):

```
duo-screen-helper --udid <udid> --width <px> --height <px>
                  [--fps 60|10] [--rotation 0|90|180|270]
                  [--h264] [--frames N] [--output dir]
                  [--quality 0.7] [--scale 1] [--bitrate 4000000]
                  [--max-speed]
```

- Without `--h264`: JPEG frames concatenated on stdout (or files
  `frame-0000.jpg` in `--output`). `--fps` defaults to 10.
- With `--h264`: length-prefixed Annex-B access units on stdout. `--fps`
  defaults to 60. Keyframes carry SPS + PPS + IDR in one length-prefixed
  buffer; later frames carry one slice (`native/duo-screen-helper.swift:230-307`).
- Surface selection: iterate `simulator.device.io.ioPorts`, read each port's
  `descriptor`, call `framebufferSurface`, and match the requested width/height
  (`native/duo-screen-helper.swift:22-39`, `342-355`). It waits up to 8 s for a
  matching surface.
- H.264 path: `IOSurface` → `CIImage` → orient by rotation → scale to even
  dimensions → `CIContext.render` into an NV12 `CVPixelBuffer` →
  `VTCompressionSessionEncodeFrame` (`native/duo-screen-helper.swift:96-216`).
- JPEG path: `IOSurface` → `CIImage` → orient → `CIContext.createCGImage` →
  `CGImageDestination` JPEG (`native/duo-screen-helper.swift:62-82`).
- Pacing: default sleep-until-next-deadline; if more than one frame late,
  reset the deadline. `--max-speed` removes pacing. Diagnostics include
  `hardware=... status=...`, `cadence N fps over T s`, `encoded N frames at
  WxH`, `wrote N frames` (stderr).

**TypeScript consumer** (`src/stream.ts:319-577`):

- `/stream.h264?display=...&dw=...&dh=...&rot=...` with a Native surface and
  Annex-B: spawn `duo-screen-helper ... --h264` and pipe stdout directly to the
  HTTP response (`handleNativeH264`). This path trusts the helper's 4-byte
  length framing.
- Otherwise: spawn ffmpeg with `image2pipe`, feed it the helper's JPEGs (native
  path, 15 fps) or `simctl io screenshot` PNGs (fallback, 5 fps), and reframe
  Annex-B output with `AccessUnitFramer` on AUD NALs (`00 00 01 09`) before
  writing 4-byte length prefixes (`src/stream.ts:334-466`).
- fMP4 fallback goes through the same ffmpeg but with
  `-movflags +frag_keyframe+empty_moov+default_base_moof`.

### 1.5 `duo-touch-helper` protocol

**Invocation** (`native/duo-touch-helper.m:324-370`):

```
duo-touch-helper touchscreens
duo-touch-helper hinge <degrees>
duo-touch-helper hinge-angle
duo-touch-helper hinge-sweep <from> <to> <seconds>
duo-touch-helper tap <displayUUID> <nx> <ny> [hold-seconds]
duo-touch-helper swipe <displayUUID> <nx1> <ny1> <nx2> <ny2> [seconds]
duo-touch-helper path <displayUUID> <count> <nx> <ny> <dtMs> ...
```

Exit codes: `64` usage, `0` success, non-zero failure. Coordinates are
normalized `0...1` in the panel's native, unrotated axes. The TypeScript side
does the orientation mapping in `toNativePoint` (`src/duo.ts:110-131`). The
binary is copied to `~/.cache/opencode-ios-simulator/duo-touch-helper` and
executed with `xcrun simctl spawn <udid> <path> ...` (`src/duo.ts:149-193`).
It must be signed; the build script ad-hoc signs it
(`scripts/build-hid.mjs:113`).

**Mechanisms** (explained in §2.6): clone a per-display touchscreen as a
`HIDVirtualEventService`, dispatch digitizer events, read hinge angle through
`CMAngleManager`, move the hinge through a vendor-defined IOHID event.

**Display metadata** does not come from this helper. `src/duo.ts` runs
`xcrun devicectl device info displays -d <udid> --json-output -`, parses
`result.displays`, keeps `LCD*` rows, and computes point sizes from
`nativeSize` and `pointScale` (`src/duo.ts:54-98`, `195-233`).

### 1.6 Build and packaging

`scripts/build-hid.mjs`:

- Requires AXe (`AXE_BIN` or `/opt/homebrew/bin/axe`) and resolves its real
  path (`scripts/build-hid.mjs:8-40`).
- Compiles `hid-helper.swift` and `stream-helper.swift` with
  `xcrun swiftc -O -parse-as-library`, `-I native/PrivateHeaders`,
  `-F <AXe Frameworks>`, `-F /Library/Developer/PrivateFrameworks`,
  `-framework FBSimulatorControl -framework FBControlCore`, and two rpaths
  (`scripts/build-hid.mjs:44-82`).
- Cross-compiles `duo-touch-helper.m` for `iphonesimulator`, `arm64`,
  `-mios-simulator-version-min=17.0`, links Foundation/IOKit/CoreMotion, then
  `codesign -f -s -` (`scripts/build-hid.mjs:84-114`).
- Compiles `duo-screen-helper.swift` the same way as the host helpers
  (`scripts/build-hid.mjs:116-152`).

`src/hid.ts` only checks that the four binaries exist; it does not check source
freshness or a version stamp (`src/hid.ts:40-63`). A stale committed binary is
therefore used indefinitely unless it is deleted or rebuilt manually.

---

## 2. Apple/CoreSimulator mechanisms used today

### 2.1 Device discovery and ownership

Today `FBSimulatorControlConfiguration(deviceSetPath:nil)` +
`FBSimulatorControl.withConfiguration` + `control.set.simulator(withUDID:)`
(`native/hid-helper.swift:118-127`, `native/stream-helper.swift:49-58`,
`native/duo-screen-helper.swift:332-341`) hides the CoreSimulator setup.

Direct replacement, verified on this Mac with a throwaway Objective-C probe:

1. `dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)`.
2. `+[SimServiceContext sharedServiceContextForDeveloperDir:error:]`
   (`native/PrivateHeaders/CoreSimulator/SimServiceContext.h:35`), passing
   `DEVELOPER_DIR` or `xcode-select -p`.
3. `-[SimServiceContext defaultDeviceSetWithError:]`
   (`SimServiceContext.h:62`).
4. `-[SimDeviceSet devices]` (`SimDeviceSet.h:112`); iterate and compare
   `-[SimDevice UDID]`. Do **not** rely on KVC for `devicesByUDID`; it returned
   an empty dictionary in the probe while `devices` returned the booted device.
5. Check `-[SimDevice state]` / `stateString` before calling `lookup`.
   A `lookup` on a shutdown device fails with
   `Unable to lookup in current state: Shutdown`.

The probe returned:

```
device 377F9A0B-BA75-44DC-9100-B8E78462ABDD Rust AX Test state 3
lookup com.apple.coredevice.feature.remote.hid.digitizer -> port 17971
```

State `3` was the booted device. Prefer `stateString` (`"Booted"`) over the
magic number in Rust, but keep the numeric check as a fallback.

`SimDevice.io` is a remote proxy (`ROCKRemoteProxy-...-SimDeviceIOPortInterface`
in the exception our probe raised when using KVC). Treat every call as an XPC
round trip: cache the surface, register for change callbacks, and do not call
`framebufferSurface` once per frame if it can be avoided.

### 2.2 DTUHID input (Xcode 27 / iOS 26+)

The hot path is:

```
SimDevice.lookup("com.apple.coredevice.feature.remote.hid.digitizer")
  -> mach_port_t
  -> xpc_endpoint_create_mach_port_4sim(port, 0, 0)
  -> xpc_connection_create_from_endpoint(endpoint)
  -> xpc_connection_enable_sim2host_4sim(connection)
  -> resume
  -> Indigo messages as plain XPC dictionaries
```

Evidence:

- `native/hid-helper.swift:35-105` performs exactly this lookup and resends
  `IndigoButtonEvent` for volume. The service string is at line 36.
- The installed `FBSimulatorControl` binary contains the strings
  `xpc_endpoint_create_mach_port_4sim`,
  `xpc_connection_enable_sim2host_4sim`,
  `xpc_connection_create_from_endpoint`, and
  `com.apple.coredevice.feature.remote.hid.digitizer`.
- The three XPC functions are exported but undeclared in the installed SDKs:
  `MacOSX.sdk/usr/lib/system/libxpc.tbd:202-265` and
  `iPhoneSimulator.sdk/usr/lib/libSystem.B.tbd:3410-3471` list them. They are
  linkable/dlsym-able, but still private API with no header contract.
- AXe 2.1.1's `FBSimulatorDTUHIDTransport.swift` documents that
  `xpc_connection_enable_sim2host_4sim` is the load-bearing call: without it
  `dtuhidd` sees the peer but never the payload.
- A live probe on this Mac returned a valid digitizer port for a booted
  simulator.

**Message envelope** (confirmed in installed FBSimulatorControl 2.1.1 and AXe
`v2.1.1` `Packages/IDBKit/FBSimulatorControl/HID/DTUHIDModels.swift`):

```json
{
  "messageType": "IndigoDigitizerEvent",
  "isBarrier": false,
  "featureIdentifier": "com.apple.coredevice.feature.remote.hid.digitizer",
  "payload": { ... }
}
```

All numeric fields are XPC `uint64`; points are XPC dictionaries with `x` and
`y` as `double` in normalized top-left `0...1` coordinates.

- **Single touch** (`IndigoDigitizerEvent`):
  - `pointOne: {x, y}`
  - optional `pointTwo: {x, y}` for two-finger
  - `eventType`: `0` = start, `1` = position, `2` = end
  - `edge`: `0` none, `1` top, `2` left, `3` bottom, `4` right
  - `target`: `0` for the default display; otherwise the display's HID target
    (screen ID) when a display context is used.
- **Hardware button** (`IndigoButtonEvent`):
  - `usagePage`, `usageCode`, `state` (`1` down, `2` up).
  - `home` = `(0x0C, 0x40)`, `lock` and `side-button` = `(0x0C, 0x30)`,
    `siri` = `(0x0C, 0xCF)`. `apple-pay` has no single usage; send two
    side-button presses.
- **Keyboard** (`IndigoKeyboardButtonEvent`):
  - `usageCode`, `state` (`1` down, `2` up). The keycodes in `src/keys.ts`
    are USB HID usage codes; e.g. Return = 40, Space = 44, Command = 227.
- **Barrier**: `{"isBarrier":true}` with no `messageType`; the daemon replies
  with a dictionary or an XPC error. This confirms guest service order, not a
  UIKit effect. The current helper's volume probe uses a
  `IndigoKeyboardButtonEvent` with `usageCode:0`, `state:2`, and
  `isBarrier:true` (`native/hid-helper.swift:67-78`) — an older shape that
  should be live-tested before being kept. A Rust implementation should use the
  plain barrier request and keep the probe only for compatibility if needed.

**Coordinate normalization.** The current helper passes device points to
FBSimulatorControl, which computes:

```
normalized = point * deviceType.mainScreenScale / deviceType.mainScreenSize
```

`mainScreenSize` and `mainScreenScale` are `SimDeviceType` properties
(`native/PrivateHeaders/CoreSimulator/SimDeviceType.h:48,50`). A Rust
implementation must read those, not the current `SimulatorDisplay` points from
`simctl`. For a Duo, a display context (target screen ID, native pixel size,
scale, rotation) must be used; the current `ios-sim-hid` does not do this and
therefore targets the default panel.

**Contact phase state.** The installed transport has a single `active` boolean:
the first `down` is `start`, every later `down` is `position`, `up` is `end`
(AXe `FBSimulatorDTUHIDTransport.swift`, `DigitizerContactTracker`). A separate
tracker exists for two-finger touches. `touchDown` while already touching
therefore produces `position`, not `start`; `touchUp` when not touching should
send nothing.

**Drain/keepalive.** AXe 2.1.1 keeps the connection alive for 380 ms after the
last dispatch before cancelling it. The current helper does not explicitly
drain, but `FBSimulatorHIDEvent.sendAsync` completes after host enqueue, and the
process is long-lived. Rust must keep one connection open for the life of the
helper; creating a connection per gesture adds latency and can lose input on a
busy simulator.

### 2.3 Legacy Indigo path (Xcode 26 and earlier)

Before DTUHID, FBSimulatorControl used `SimulatorKit.SimDeviceLegacyHIDClient`
and the `IndigoHIDMessageFor*` C functions. The private header is retained:

- `native/PrivateHeaders/SimulatorKit/SimDeviceLegacyClient.h` documents
  `-initWithDevice:error:`,
  `-sendWithMessage:freeWhenDone:completionQueue:completion:`, and
  `-resetHIDSession`.
- The installed FBSimulatorControl binary contains the strings
  `IndigoHIDMessageForButton`, `IndigoHIDMessageForKeyboardArbitrary`,
  `IndigoHIDMessageForMouseNSEvent`, `SimulatorKit.SimDeviceLegacyHIDClient`,
  and `Failed to allocate ... bytes for an Indigo message`.
- AXe 2.1.1 `FBSimulatorIndigoHID.swift` shows the layout patch offsets for
  touch messages (`0x3C/0x44`, `0xDC/0xE4`, etc.) and the use of
  `IndigoHIDMessageForMouseNSEvent` with `0x32`/direction.

A full Rust replacement that supports Xcode 26 needs either:

- a small Objective-C/Swift shim that keeps using
  `SimDeviceLegacyHIDClient` and passes `NSData` Indigo messages, or
- a Rust port of the Indigo message encoder (the struct layout is documented in
  `SimulatorApp/Indigo.h` and AXe's Swift wrapper).

Recommendation: ship DTUHID first, detect failure and fall back to the existing
Swift helper (or a tiny Swift legacy shim) for Xcode 26. Do not block the Rust
port on legacy Indigo.

### 2.4 Hinge and posture

There are two distinct mechanisms:

1. **Host-side, non-Duo `ios-sim-hid`** uses `FBSimulatorHingeNative`. It
   sends `IndigoVendorDefinedEvent` over
   `com.apple.coredevice.feature.remote.hid.vendordefined` with an
   `IOCFSerialize`d payload:

   ```json
   {"provider":"com.apple.Virtualization.VirtualMachines",
    "source":"hinge-slider-control","type":"range","value":90.0}
   ```

   Reading the angle uses the CoreDevice context XPC service
   (`FBSimulatorHingeReader`), which is substantially more involved than a
   simple lookup. `native/hid-helper.swift:292-327` calls
   `FBSimulatorHingeNative.read` / `.operation(...).set`.
2. **Inside-simulator, Duo `duo-touch-helper`** uses `CMAngleManager` for the
   angle and `IOHIDEventCreateVendorDefinedEvent` +
   `IOHIDEventSystemClientDispatchEvent` for hinge movement
   (`native/duo-touch-helper.m:68-157`, `336-349`). It sends the payload under
   both provider names (`com.apple.Virtualization.VirtualMachines` and
   `com.apple.Virtualization`) because the name differs between CoreSimulator
   versions.

Current call routing matters:

- `manager.posture()` and `setPosture()` route iPhone Duo to `src/duo.ts`
  first (`src/manager.ts:1417-1434`, `1491-1512`). They only call
  `helper.posture()` / `helper.setPosture()` for non-Duo devices.
- No current non-Duo device has a hinge, so the Rust `sim-hid` can initially
  return an "unsupported/no hinge" error for `posture` and `setPosture`, and
  keep the Swift host hinge code (or the Duo ObjC helper) for real hinged
  devices. That removes the hardest CoreDevice context XPC work from the first
  slice without changing any current user-visible path.

### 2.5 Framebuffer and video

**Surface discovery** (current Duo helper, `native/duo-screen-helper.swift:22-39`):

```
SimDevice.io
  -> ioPorts                         (SimDeviceIO.h:25, SimDeviceIOProtocol:15)
  -> port.descriptor                 (SimDeviceIOPortInterface:22)
  -> descriptor.framebufferSurface   (SimDisplayIOSurfaceRenderable:47)
```

FBSimulatorControl's `FBFramebuffer` does the same and additionally checks
`descriptor.state.displayClass == 0` to identify the main display
(`SimDisplayDescriptorState:21`). `framebufferSurface` was split from
`ioSurface` in Xcode 13.2; try `framebufferSurface` first, then `ioSurface`.

**Callbacks.** `SimDisplayIOSurfaceRenderable` exposes both
`registerCallbackWithUUID:ioSurfaceChangeCallback:` and
`registerCallbackWithUUID:ioSurfacesChangeCallback:`
(`...:57,61`). `SimDisplayRenderable` exposes a damage-rectangle callback
(`...:28`). FBSimulatorControl registers both old and new surface callbacks and
the damage callback, then pushes a frame on surface change. A Rust
implementation can start with a coarser approach: poll `IOSurfaceGetSeed` at
the target FPS and encode when it changes. That is how `duo-screen-helper`
already works (it polls the surface every frame). Add callbacks later for lower
latency.

**Encoding.** The main `ios-sim-stream` path uses
`FBSimulatorVideoStreamFramePusher_VideoToolbox`:

- BGRA `CVPixelBuffer` from the surface.
- `VTPixelTransferSession` converts BGRA → NV12 and optionally scales.
- `VTCompressionSession` encodes H.264 with:
  - `RealTime = true`
  - `AllowFrameReordering = false`
  - `MaxFrameDelayCount = 0`
  - `AverageBitRate = bitrate`
  - `ExpectedFrameRate = fps`
  - `MaxKeyFrameIntervalDuration = keyFrameRate`
  - `ProfileLevel = H264_High_AutoLevel` (macOS 12.1+)
  - `H264EntropyMode = CABAC` (macOS 12.1+)
- On macOS 12.1+, it also requests hardware acceleration and low-latency rate
  control.

The Duo helper instead uses `CIImage(ioSurface:)` → `CIContext.render` into a
`kCVPixelFormatType_420YpCbCr8BiPlanarFullRange` pool, then VideoToolbox with
`PrioritizeEncodingSpeedOverQuality = true` (`native/duo-screen-helper.swift:96-216`).

**Annex-B conversion.** Both helpers:

- Read SPS/PPS from `CMVideoFormatDescriptionGetH264ParameterSetAtIndex`.
- Prepend `00 00 00 01` to SPS, PPS, and each NAL.
- Convert AVCC 4-byte length prefixes in the `CMBlockBuffer` to Annex-B start
  codes (`native/duo-screen-helper.swift:230-307`).
- Prefix each emitted buffer with a 4-byte big-endian length.

`ios-sim-stream` emits one chunk per `consumeData`; `duo-screen-helper` emits
one chunk per access unit (SPS+PPS+IDR together on keyframes). The TypeScript
player handles both because `FramedReader` splits on the length prefix and
`AnnexBParser` groups parameter sets with the next slice.

**fMP4.** FBSimulatorControl has a purpose-built `FBFMP4MuxerContext` and
`WriteH264FrameToFMP4Stream`; it writes `ftyp`+`moov` on the first keyframe and
one `moof`+`mdat` per frame. This is not a trivial port. Keep it Swift/ffmpeg
for the first Rust releases.

### 2.6 Duo touch inside the simulator

`duo-touch-helper.m` is a **simulator-target** binary, not a host binary. It
runs inside the simulator via `simctl spawn` and uses the simulator runtime's
private frameworks.

- **Touchscreen enumeration** (`native/duo-touch-helper.m:161-181`):
  `IOHIDEventSystemClientCreateWithType(kCFAllocatorDefault, kClientTypeMonitor,
  NULL)`, `IOHIDEventSystemClientCopyServices`, then
  `IOHIDServiceClientCopyProperty` for `PrimaryUsagePage`, `PrimaryUsage`,
  `DeviceUsagePairs`, `Product`, `Transport`, `Built-In`, `DeviceTypeHint`,
  `displayUUID`, `_ServiceID`. Keep services with page `0x0D` (digitizer) and a
  `displayUUID`.
- **Clone** (`183-271`): `dlopen` `/System/Library/PrivateFrameworks/HID.framework/HID`,
  `NSClassFromString("HIDVirtualEventService")`, allocate a service, set the
  delegate and dispatch queue, call `activate`, wait up to 3 s for a
  `kVirtualServiceEnumerated` (`10`) notification. The delegate copies the
  original service properties, removes `_ServiceID`, renames `Product`, and
  answers the event-system delegate methods.
- **Dispatch** (`234-249`): create a hand digitizer event and a finger event
  with `IOHIDEventCreateDigitizerEvent` /
  `IOHIDEventCreateDigitizerFingerEvent`, set
  `kFieldDigitizerIsDisplayIntegrated = (11 << 16) | 25` to 1 on both, append
  the finger to the hand, and call `-[HIDVirtualEventService dispatchEvent:]`.
  Masks: start = `range|touch|identity`, move = `position`, end = `range|touch|identity`.
- **Hinge angle** (`124-157`): `NSClassFromString("CMAngleManager")`,
  `+isAvailable`, `-startAngleUpdatesToQueue:handler:`, run the main run loop
  for up to 2 s, print `angleDegrees`.
- **Hinge movement** (`68-120`): `IOCFSerialize` a dictionary
  `{provider, source:"hinge-slider-control", type:"range", value}`, wrap it in
  `IOHIDEventCreateVendorDefinedEvent` with usage page `0xFF61`, usage `0x5B`,
  and dispatch through a simple `IOHIDEventSystemClient`. For a sweep, step at
  60 Hz with a smoothstep ease.

This is the most Objective-C-runtime-heavy part of the code and the least
valuable to port early. See §7.

### 2.7 Accessibility

The HID helpers deliberately bypass accessibility; that is why taps are fast.
`src/axe.ts` still owns `describe`, `tapTarget`, `serve` screenshots, and
fallbacks. The Rust port does not change that. AXe remains an optional runtime
dependency for accessibility and a fallback for input until the Rust helper is
proven.

---

## 3. Proposed Rust workspace and FFI strategy

### 3.1 Workspace layout

```
rust/
  Cargo.toml                     # workspace, resolver = "2", edition = "2024"
  rust-toolchain.toml            # pin stable; MSRV documented
  Cargo.lock                     # committed
  crates/
    sim-protocol/                # pure Rust, no macOS deps
      src/lib.rs                 # NDJSON envelopes, op enums, error codes
      src/frame.rs               # 4-byte BE frame reader/writer
      src/contact.rs             # start/position/end state machine
      src/geometry.rs            # point normalization, rotation helpers
    sim-xpc/                     # thin, unsafe XPC wrapper + private symbols
      src/lib.rs
    sim-core/                    # macOS-only CoreSimulator/VideoToolbox layer
      src/device.rs              # SimServiceContext/SimDeviceSet/SimDevice
      src/display.rs             # ioPorts, descriptors, IOSurface, callbacks
      src/dtuhid/                # DTUHID connection + Indigo messages
      src/purple.rs              # GSEvent orientation mach message
      src/video/                 # capture, VideoToolbox, Annex-B, JPEG
    sim-hid/                     # bin: drop-in `ios-sim-hid`
    sim-video/                   # lib + two bins: `ios-sim-stream`, `duo-screen-helper`
    sim-duo-touch/                # bin: `aarch64-apple-ios-simulator` (phase 3)
  xtask/                         # build, sign, install, simulator smoke tests
```

Why split `sim-protocol` from `sim-core`: the protocol, framing, contact
state machine, and geometry are pure and can be unit-tested on any machine.
`sim-core` is `#[cfg(target_os = "macos")]` and contains all `unsafe` and
private API calls. `sim-hid` and `sim-video` are thin adapters.

`sim-video` should produce two binaries with the current names, not one binary
with a new `--mode` flag, so `src/stream.ts` and `src/hid.ts` need no path
changes:

- `ios-sim-stream` — main display, Annex-B/fMP4.
- `duo-screen-helper` — selected Duo display, JPEG or H.264.

### 3.2 Crate choices

| Need | Crate | Notes |
| --- | --- | --- |
| Objective-C runtime, classes, selectors | `objc2 = "0.6"` | `AnyClass::get`, `msg_send!`, `extern_protocol!`, `Retained`, autorelease pools |
| Foundation objects | `objc2-foundation = "0.3"` | `NSString`, `NSArray`, `NSDictionary`, `NSError`, `NSData`, `NSNumber`, `NSBundle`, `NSProcessInfo` |
| CF types | `objc2-core-foundation = "0.3"` | `CFDictionary`, `CFData`, `CFString`, `CFUUID`, `CFRelease` |
| Geometry | `objc2-core-graphics = "0.3"` or `core-graphics-types` | `CGPoint`, `CGSize`, `CGRect` |
| IOSurface | `objc2-io-surface = "0.3"` | `IOSurface`, `IOSurfaceGetSeed`, lock/unlock if needed |
| CoreVideo | `objc2-core-video = "0.3"` | `CVPixelBuffer`, pools, `CVPixelBufferCreateWithIOSurface` |
| CoreMedia | `objc2-core-media = "0.3"` | `CMSampleBuffer`, `CMBlockBuffer`, format descriptions |
| VideoToolbox | `objc2-video-toolbox = "0.3"` | compression session, transfer session; add raw FFI if a binding is missing |
| CoreImage | `objc2-core-image = "0.3"` | rotation/scaling and JPEG path |
| ImageIO | `objc2-image-io = "0.3"` | JPEG destination for `duo-screen-helper` parity |
| Blocks | `block2 = "0.6"` | XPC event handlers, surface callbacks, VT output callback if needed |
| Dispatch | `dispatch2 = "0.3"` | serial queues, semaphores, `dispatch_after` |
| Mach | `mach2 = "0.8"` or raw `extern "C"` | `mach_port_t`, `mach_msg` for Purple |
| JSON | `serde`, `serde_json` | NDJSON |
| Errors | `thiserror` | typed errors with stable codes |
| CLI | `clap` 4 (derive) or `pico-args` | `clap` is fine for maintainability |
| Channels | `std::sync::mpsc` or `crossbeam-channel` | one worker thread per helper |
| Logging | `tracing` + `tracing-subscriber` to stderr | never stdout |

No async runtime. The HID helper is a serial command loop; the video helper is
a frame loop. `std::thread` + channels keeps the binaries small and avoids
executor/FFI interactions. If cancellation is needed later, a `CancellationToken`
or an atomic flag is enough.

### 3.3 FFI strategy and private selectors

All private API calls live in `sim-core` behind safe Rust types. Use
`objc2::exception::catch` (or an equivalent `catch_unwind` + Objective-C
exception guard) around every call into a private object, because private
proxies can raise `NSUnknownKeyException` (we observed this with KVC on a
`ROCKRemoteProxy`). Never let an Objective-C exception or Rust panic cross an
`extern "C"` callback.

**CoreSimulator selectors** (declare minimal protocols with `extern_protocol!`,
or use dynamic `msg_send!` with `respondsToSelector` checks):

| Selector | Header / evidence | Use |
| --- | --- | --- |
| `+[SimServiceContext sharedServiceContextForDeveloperDir:error:]` | `SimServiceContext.h:35` | Context |
| `-[SimServiceContext defaultDeviceSetWithError:]` | `SimServiceContext.h:62` | Device set |
| `-[SimDeviceSet devices]` | `SimDeviceSet.h:112` | Enumerate; avoid KVC `devicesByUDID` |
| `-[SimDevice UDID]`, `name`, `state`, `deviceType`, `io` | `SimDevice.h` | Identify and inspect |
| `-[SimDevice lookup:error:]` | `SimDevice.h:127` | Mach service ports |
| `-[SimDevice setHardwareKeyboardEnabled:keyboardType:error:]` | `SimDevice.h:176` | `keyboard` op |
| `-[SimDevice setCADebugOption:enabled:]` | `SimDevice.h:295` | `slowAnimations` op |
| `-[SimDeviceType mainScreenSize]`, `mainScreenScale` | `SimDeviceType.h:48,50` | Point normalization |
| `-[SimDeviceIO ioPorts]` | `SimDeviceIO.h:25`, `SimDeviceIOProtocol:15` | Display ports |
| `-[SimDeviceIOPortInterface descriptor]` | `SimDeviceIOPortInterface:22` | Descriptor |
| `-[descriptor framebufferSurface]`, `ioSurface` | `SimDisplayIOSurfaceRenderable:47,42` | IOSurface |
| `-[descriptor state]` → `displayClass` | `SimDisplayDescriptorState:21` | Main display selection |
| `-[descriptor registerCallbackWithUUID:ioSurfacesChangeCallback:]` | `...:61` | Surface changes |
| `-[descriptor registerCallbackWithUUID:damageRectanglesCallback:]` | `SimDisplayRenderable:28` | Optional damage-driven frames |
| `-[SimScreenAdapter enumerateScreensWithCompletionQueue:completionHandler:]` | `SimScreenRuntime-Protocol.h` | Better Duo display selection (future) |
| `-[SimScreen registerScreenCallbacksWithUUID:...]` | `SimScreenRuntime-Protocol.h` | Optional live display feed |

**Private C functions:**

| Function | Evidence | Use |
| --- | --- | --- |
| `xpc_endpoint_create_mach_port_4sim` | installed FBSimulatorControl strings; helper `:54-58` | Mach port → XPC endpoint |
| `xpc_connection_create_from_endpoint` | same | Create connection |
| `xpc_connection_enable_sim2host_4sim` | same | Required for dtuhidd payload delivery |
| `xpc_dictionary_create`, `xpc_dictionary_set_*` | public libxpc, in dyld cache | Message construction |
| `xpc_connection_set_event_handler`, `resume`, `send_message`, `send_barrier`, `send_message_with_reply`, `cancel` | public libxpc | Connection lifecycle |
| `IOCFSerialize` | IOKit private; used by Duo hinge `:80` | Serialize vendor payload |
| `IOHIDEventCreateVendorDefinedEvent` | `duo-touch-helper.m:43` | Hinge event |
| `IOHIDEventSystemClientCreateWithType`, `CopyServices`, `DispatchEvent` | `duo-touch-helper.m:30-32` | Touchscreen enumeration / hinge |
| `IOHIDServiceClientCopyProperty` | `duo-touch-helper.m:33` | Touchscreen properties |
| `IOHIDEventCreateDigitizerEvent`, `CreateDigitizerFingerEvent`, `AppendEvent`, `SetIntegerValue` | `duo-touch-helper.m:34-41` | Duo digitizer event |
| `IOSurfaceGetWidth/Height/Seed`, `IOSurfaceLock/Unlock` | public IOSurface | Surface handling |
| `CVPixelBufferCreateWithIOSurface`, pool APIs | public CoreVideo | Zero-copy capture |
| `VTPixelTransferSessionCreate`, `TransferImage` | public VideoToolbox | BGRA → NV12 + scale |
| `VTCompressionSessionCreate`, `VTSessionSetProperty`, `PrepareToEncodeFrames`, `EncodeFrame`, `CompleteFrames`, `Invalidate` | public VideoToolbox | H.264 |
| `CMVideoFormatDescriptionGetH264ParameterSetAtIndex`, `CMSampleBufferGetDataBuffer`, `CMBlockBufferGetDataPointer` | public CoreMedia | Annex-B |
| `CGImageDestinationCreateWithData`, `AddImage`, `Finalize` | public ImageIO | JPEG |
| `mach_msg` | public Mach | Purple orientation event |

**XPC wrapper design.** Do not expose `xpc_object_t` to the rest of the
crate. Define:

```rust
pub struct XpcObject(NonNull<c_void>);   // owns a +1 reference
pub struct XpcConnection(NonNull<c_void>);
```

- `XpcObject::drop` calls `xpc_release`.
- `XpcObject` is `!Send` and `!Sync`; it is created and consumed on the
  connection's serial thread.
- `XpcConnection` owns the connection and calls `xpc_connection_cancel` in
  `Drop`.
- The event handler is a `block2::RcBlock` that only sends a `Send` event enum
  into a channel; it never touches Rust state directly.
- `send_with_reply` uses a `sync_channel(1)` plus `recv_timeout`; if it times
  out, cancel the connection and fail closed.
- All private function pointers are resolved once at startup with `dlsym`
  (`RTLD_DEFAULT`), stored in a `OnceLock<DtuhidSymbols>`, and checked for null.
  If any is missing, return `transport_unavailable`; do not panic.

**Objective-C memory.** Use `objc2::rc::Retained` for objects returned by
private methods, and wrap loops in `autoreleasepool`. Do not use
`takeUnretainedValue`-style assumptions from Swift; `objc2` will retain what it
needs. For objects returned by `msg_send!` with `+0` semantics, use
`Retained::retain` only if the method is known to return `+1`; otherwise keep
the autorelease pool alive. Verify each selector's ownership from the header or
a small probe.

**Threading.** One serial `DispatchQueue` or one dedicated `std::thread` owns:

- The CoreSimulator proxy calls (`ioPorts`, `descriptor`, `framebufferSurface`).
- The DTUHID XPC connection and all sends.
- The video capture/encode loop.

This matches FBSimulatorControl's serial write queues and avoids concurrent
access to `ROCKRemoteProxy` objects. The JSON reader can run on the main thread
and hand commands to the worker through a channel.

### 3.4 Build targets and signing

Host binaries:

```sh
cargo build --release --target aarch64-apple-darwin
cargo build --release --target x86_64-apple-darwin
lipo -create ... -output bin/ios-sim-hid
```

Simulator binary:

```sh
cargo build --release --target aarch64-apple-ios-simulator
cargo build --release --target x86_64-apple-ios-simulator   # Intel hosts
```

Link flags:

- Host: `-C link-arg=-mmacosx-version-min=13.0` (or the minimum supported
  macOS; document it). No `-F` AXe frameworks, no rpath.
- Duo touch: `-C link-arg=-mios-simulator-version-min=17.0`,
  `-C link-arg=-framework -C link-arg=Foundation`, `IOKit`, `CoreMotion`.

Sign every binary after `lipo`:

```sh
codesign --force --sign - --timestamp=none bin/ios-sim-hid
```

For distribution, decide between:

- **Prebuilt universal binaries** in `bin/` (current model), with ad-hoc
  signatures and a documented quarantine/Gatekeeper caveat; or
- **Build on first run** with `cargo`, like `ensureHidBinary` does today, which
  avoids shipping binaries but requires a Rust toolchain.

The current plugin already ships ad-hoc binaries, so prebuilt is the lower-risk
end-user experience. Add a version/build stamp to the ready handshake so a
stale binary is detectable.

---

## 4. Process and protocol design between TypeScript and Rust

### 4.1 Keep stdio NDJSON for HID

**Recommendation: keep the current model.** One `ios-sim-hid` process per
attached simulator/session, NDJSON on stdin/stdout, stderr for logs. Reasons:

- `src/hid.ts` already implements request IDs, timeouts, ready handshake,
  process-close rejection, and fallback. Keeping the wire means no rewrite of
  the touch pipeline or `TouchStream`.
- Stdio gives natural backpressure, no stale socket files, no permissions, no
  authentication, and no cross-session ownership ambiguity.
- A Unix socket would only help if multiple panes shared one helper. The
  manager is already session-scoped and serializes input; a shared daemon adds
  lifecycle and arbitration problems without solving a current bug.

For video, keep the TypeScript HTTP server and spawn one Rust child per stream
request. Do not move the HTTP server into Rust in the first iteration; the
existing server already handles tokens, CORS, port selection, and response
lifecycle.

### 4.2 Protocol v2

Keep the v1 fields and add optional fields. The TypeScript parser ignores
unknown keys, so this is backward-compatible.

Ready:

```json
{"ready":true,"protocol":2,"helper":"rust","version":"0.1.0",
 "transport":"dtuhid","liveTouch":true,"capabilities":["touch","button","key","orientation","volume","keyboard","slowAnimations"]}
```

Request:

```json
{"id":17,"op":"tap","x":120.5,"y":300}
```

Success:

```json
{"id":17,"ok":true}
```

Failure:

```json
{"id":17,"error":"tap needs x and y","code":"missing_field","retryable":false}
```

Startup failure:

```json
{"ready":false,"error":"simulator not found","code":"simulator_not_found"}
```

Stable error codes:

`invalid_json`, `unknown_op`, `missing_field`, `simulator_not_found`,
`simulator_shutdown`, `transport_unavailable`, `xpc_error`, `timeout`,
`unsupported`, `touch_not_active`, `path_too_long`, `internal`.

The `error` string stays human-readable and is what the current UI shows. The
`code` is for tests and future UI. Do not put logs on stdout.

### 4.3 Binary frame format for video

Keep exactly:

```
[u32 big-endian payload length][payload]
```

- Maximum payload: 32 MiB (same as `FramedReader` in `src/annexb.ts:80-93`).
- Zero-length frames are invalid; treat as a protocol error and reset.
- `ios-sim-stream` Annex-B: one chunk per `consumeData` callback (per NAL in
  practice). Preserve this to avoid changing decoder timing.
- `duo-screen-helper` H.264: one chunk per access unit (SPS+PPS+IDR together
  on keyframes). Preserve this.
- fMP4: raw bytes, no framing.
- JPEG: raw concatenated JPEGs, no framing (ffmpeg `image2pipe`).
- Flush stdout after each frame with `write_all`; handle `EPIPE` by exiting
  quietly. Rust ignores `SIGPIPE` by default, so check the error.

The TypeScript `FramedReader` and `AnnexBParser` remain the contract. Add a
cross-language fixture test: Rust writes frames to a file; the Node test
(`src/annexb.test.ts` or a new test) reads them with `FramedReader` and
`AnnexBParser` and asserts key/delta grouping.

### 4.4 Lifecycle and error reporting

- Parent spawns, waits up to 15 s for `ready`.
- Helper opens the DTUHID connection and sends the guest barrier before
  emitting `ready`. Do not advertise `liveTouch:true` before the transport is
  usable. This fixes a current race where a tap immediately after `ready` can
  be lost while `dtuhidd` is still setting up.
- On EOF or `SIGTERM`: if a contact is open, send `end`; drain for up to
  380 ms; cancel the XPC connection; exit 0.
- On a fatal startup error: emit `ready:false`, exit non-zero.
- On a per-op XPC error: emit the error and keep the process alive if the
  connection is still usable. If the connection is closed, mark the helper
  unusable and exit; the parent will clear it and fall back.
- Never retry an input automatically after a timeout. A timeout is ambiguous:
  the event may have been delivered. This matches AXe's "no automatic retry"
  policy for writes.
- Add `op:"shutdown"` for deterministic tests; `SIGTERM` remains the production
  path.

### 4.5 Preserving touch-stream and H.264 behaviour

**Touch:**

- One long-lived DTUHID connection; serialize all sends on one worker.
- Single-finger contact state: `start` on first `down`, `position` on later
  `down`s, `end` on `up`.
- Two-finger contact state: independent tracker.
- `touchUp` when inactive: no-op success (matches current helper).
- `touchPath`: first `start`, middle `position`, last `end`; clamp `dt_ms` to
  `0...1000`; reject total > 30 s; send `end` even if a middle delay fails?
  Current code throws and leaves `touching` true until EOF cleanup, which then
  lifts at (0,0). A Rust implementation should lift at the last known point on
  error, which is safer. Document this as a deliberate improvement.
- `swipe`: replicate FBSimulatorControl's step generation exactly (distance /
  10-point delta, `duration/(steps+2)` delay, extra final down, up at end).
- `tap` (native op): down, optional delay, up. Even though `manager.tap` does
  not use it, keep it for protocol compatibility and tests.
- Duo: `tap`/`swipe`/`path` continue to use `duo-touch-helper` (ObjC) in the
  first Rust release. `touchDown/Move/Up` and `touch2Path` still use
  `ios-sim-hid`; note that the current code does not pass a Duo display context,
  so these target the default panel. Preserve current behaviour, but flag it as
  a known limitation to fix with a display context later.

**Video:**

- Same HTTP endpoints, query parameters, token check, and headers.
- Same stderr progress lines so existing logs/diagnostics remain familiar.
- Same frame boundaries per helper (per-NAL vs per-AU).
- Same keyframe policy: SPS/PPS/IDR on keyframes; no reordering; real-time.
- Same scale/bitrate clamps.
- Same fallback: ffmpeg + `simctl` screenshots if native video fails.
- For the first Rust release, only Annex-B is native. fMP4 remains on the
  existing Swift helper or ffmpeg. Add a TS-level switch so the plugin can use
  `bin/ios-sim-stream` (Rust) for Annex-B and a retained
  `bin/ios-sim-stream-swift` for fMP4 until the muxer is ready.

### 4.6 Alternatives considered

| Option | Why not now |
| --- | --- |
| Unix domain socket for HID | No current need; adds stale-socket cleanup, permissions, multi-client arbitration, and a second lifecycle. |
| One shared daemon for all sessions | The device is globally shared anyway, but per-session helpers isolate crashes and match `Manager` lifetime. Revisit only if process count becomes a problem. |
| gRPC / protobuf | Overkill for a local, single-consumer control pipe; JSON is already debugged and human-readable. |
| Move HTTP video server into Rust | Duplicates token/CORS/port/response logic already in `src/stream.ts`; no latency win. |
| `tokio` async runtime | The workload is one serial command loop and one frame loop; threads/channels are simpler and smaller. |

---

## 5. First vertical slice and test strategy

### 5.1 First slice: Rust `ios-sim-hid` with DTUHID touch

**Goal:** a Rust binary that replaces `bin/ios-sim-hid` for the common iPhone
path, driven by the existing `HidHelper` in `src/hid.ts`, verified on a booted
simulator on this Mac.

**In scope:**

- `sim-protocol`: NDJSON parse/serialize, request IDs, error codes, frame
  reader/writer, contact state machine, geometry normalization.
- `sim-xpc`: XPC object/connection wrappers, private `_4sim` symbol lookup.
- `sim-core::device`: `SimServiceContext` → `SimDeviceSet` → `SimDevice`,
  developer-dir resolution, state checks.
- `sim-core::dtuhid`: lookup, connection, barrier, touch/button/key messages.
- `sim-core::purple`: orientation GSEvent mach message.
- `sim-hid` ops: `ping`, `tap`, `swipe`, `touchDown`, `touchMove`, `touchUp`,
  `touchPath`, `touch2Path`, `button`, `volume`, `key`, `keyCombo`,
  `orientation`, `keyboard`, `slowAnimations`.
- `posture` / `setPosture`: return an `unsupported` error containing "no
  hinge"; current non-Duo callers only need the error. Duo posture continues to
  use `duo-touch-helper`.
- Cleanup: lift open contact on EOF/SIGTERM, cancel XPC, exit 0.

**Out of scope for this slice:**

- Native video (`ios-sim-stream` / `duo-screen-helper`).
- Duo touch port.
- Host-side hinge read/write.
- fMP4.
- Accessibility.

**Definition of done:**

1. `cargo test` passes for `sim-protocol` (framing, NDJSON, geometry,
   contact state, swipe generation, error mapping).
2. `cargo clippy --all-targets -- -D warnings` and `cargo fmt --check` pass.
3. The binary links only system frameworks:
   `otool -L target/release/ios-sim-hid` shows no `FBSimulatorControl`,
   `FBControlCore`, or AXe paths.
4. On a booted simulator, this works:

   ```sh
   printf '%s\n' \
     '{"id":1,"op":"ping"}' \
     '{"id":2,"op":"tap","x":10,"y":10}' \
     '{"id":3,"op":"button","button":"home"}' \
     '{"id":4,"op":"swipe","x1":200,"y1":600,"x2":200,"y2":200,"duration":0.3}' \
     '{"id":5,"op":"key","keycode":40}' \
     | ./target/release/ios-sim-hid --udid "$SIM_UDID"
   ```

   and every response is `ok:true`.
5. The only TS change needed is a binary-path override (an
   `IOS_SIM_HID_BIN` env read in `src/hid.ts`, or a build-script output rename):
   attach, tap, drag, swipe, Home, Lock, volume, rotate, keyboard toggle, and
   slow animations all work in the pane.
6. A 100-operation loop (tap/swipe/button) leaves the helper responsive and
   with stable memory (no unbounded XPC/port growth).
7. A crash/EOF test: killing the helper rejects pending requests and triggers
   `onClosed`, and the manager falls back to AXe.

### 5.2 Implementation order

1. **Protocol crate + tests.** No macOS calls. Define the exact JSON and frame
   types, error codes, contact tracker, swipe point generator, and geometry.
2. **Device discovery.** `sim-core::device` with a `sim-probe` example or test
   that prints device name/state/type. Run it on this Mac.
3. **DTUHID connection.** `lookup` + dlsym + barrier. A `sim-probe` subcommand
   sends one `home` button press and exits.
4. **Touch.** `touchDown`/`touchMove`/`touchUp` and `tap`; verify with a
   screenshot before/after and a manual pane drag.
5. **Remaining ops.** `swipe`, `key`, `keyCombo`, `volume`, `orientation`,
   `keyboard`, `slowAnimations`, `touchPath`, `touch2Path`.
6. **Wire into TS behind an env override.** Keep the Swift binary as the
   default until parity is proven.
7. **Make Rust the default** after one release cycle and a version matrix run.

### 5.3 Test strategy

**Unit tests (no simulator):**

- NDJSON: one object per line, split reads, multiple objects in one read,
  malformed JSON, unknown fields, missing `id`/`op`, oversized line.
- Frame reader: split length prefix, split body, multiple frames in one read,
  zero length, > 32 MiB, trailing partial.
- Geometry: point normalization at 0, mid, max; scale 2x/3x; rounding;
  portrait/landscape Duo mapping (already covered in `src/duo.test.ts`; mirror
  in Rust).
- Contact state: down→start, down→position, up→end, up when inactive, second
  finger independent.
- Swipe: distance 0, distance < delta (one step), distance large, duration 0,
  duration 1 s; exact point list and delays.
- Buttons: usage table, Apple Pay rewrite to two side-button presses, volume
  usage codes.
- Error mapping: each `HelperError` maps to the expected code/string.

**Golden wire tests:**

- Build an XPC dictionary tree in Rust with a `TestXpcValue` enum, serialize
  it to a deterministic debug form, and compare against fixtures for touch
  start/position/end, button down/up, key down/up, barrier, and vendor hinge.
  This tests the protocol without a live daemon.
- Save real frames from the current Swift helpers (`/tmp/stream-test.bin`) and
  assert the Rust frame reader/writer reproduces the same chunk boundaries and
  4-byte prefixes.

**Integration tests (booted simulator):**

- `tests/simulator.rs`, `#[ignore]` by default, requires `SIM_UDID`.
- Start the helper, assert `ready`, `ping`, `tap`, `touchDown`/`touchMove`/
  `touchUp`, `swipe`, `button home`, `key`, `orientation`, `volume`, and
  `keyboard`; then assert a final `ping` still succeeds.
- Run each gesture 20 times; fail on any XPC error or helper exit.
- Capture a screenshot before and after a tap on a known target; compare a
  small region or hash. This is inherently UI-version-dependent, so keep it as
  a separate `xtask sim-ui-smoke` rather than a hard unit test.
- For semantic verification, a tiny test app (a big button that changes a
  label) is the most stable option. It is worth adding in phase 1b if UI
  automation is required; otherwise rely on manual pane verification plus
  protocol liveness.

**Video tests (phase 2):**

- Frame format: first keyframe contains `00 00 00 01 67` (SPS),
  `00 00 00 01 68` (PPS), and `00 00 00 01 65` (IDR) in the expected order.
- Decode: pipe the captured Annex-B to
  `ffmpeg -v error -f h264 -i - -f null -`; expect exit 0 and no errors.
- Count: `ffprobe -count_frames` shows the expected frame count for a fixed
  `--frames N` run.
- Resolution: even dimensions, expected scaled size, rotation 0/90/180/270.
- Backpressure: close the reader mid-stream; the helper exits without a panic
  or a stuck child.
- Compare the Rust output against the Swift helper on the same simulator for
  5 s; both must decode and have the same SPS/PPS profile/level.

**Cross-language contract tests:**

- A Node test reads Rust-generated `.h264` fixtures with `FramedReader` and
  `AnnexBParser` and asserts the first unit is key with a valid `avc1.*`
  codec string.
- A Rust test writes a fixture that `src/annexb.test.ts` already covers
  (SPS+PPS+IDR, split reads).

### 5.4 Follow-on slices

| Slice | Deliverable | Why after input |
| --- | --- | --- |
| 2 | `ios-sim-stream` Annex-B main display | Proves IOSurface + VideoToolbox; no XPC input complexity |
| 3 | `duo-screen-helper` JPEG/H.264 selected display | Reuses video core; adds display selection and rotation |
| 4 | fMP4 muxer | Needed only for the `<video>` fallback; larger spec surface |
| 5 | Duo touch Rust port | High Objective-C runtime complexity; current ObjC works |
| 6 | Host-side hinge read/write | CoreDevice context XPC; current call paths do not need it |
| 7 | Remove AXe fallback for input | Only after a full Xcode/runtime matrix passes |

---

## 6. Hard risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Private CoreSimulator selectors change or disappear (Xcode 27 already moved SimulatorKit/CoreSimDeviceIO and rewrote parts in Swift) | High | High | Centralize private calls; probe `respondsToSelector` and `dlsym`; return typed errors; keep Swift/AXe fallback; test against multiple Xcode versions. |
| DTUHID exists only on Xcode 27 / iOS 26+; Xcode 26 uses legacy Indigo | High | High | `--transport auto`: try digitizer lookup, then fall back to `SimDeviceLegacyHIDClient`/Indigo or keep the Swift helper. Do not hardcode `.dtuhid` like the current helper. |
| Simulator boot/ownership races; `lookup` fails when shutdown; another session may shut down the device | Medium | High | Check `SimDevice.state` before lookup; keep one connection; fail clearly; never auto-shutdown; re-resolve devices after state changes. |
| dtuhidd setup/backlog: first input can be lost; connection-per-gesture adds latency and backlog | Medium | High | One long-lived connection per helper; send the guest barrier before `ready`; serialize sends; drain before cancel; no automatic retry after timeout. |
| Code signing / Gatekeeper / quarantine for shipped binaries | Medium | High | Ad-hoc sign all binaries; test on a clean machine; document quarantine removal; consider build-from-source fallback; notarize if distributing a `.app`/pkg. |
| arm64-only committed binaries; Intel Macs or x86_64 simulators | Medium | Medium | Build universal host binaries with `lipo`; build both `aarch64-apple-ios-simulator` and `x86_64-apple-ios-simulator` for Duo; CI both. |
| Duo-specific private APIs (`HIDVirtualEventService`, `CMAngleManager`, display UUID mapping) | High | Medium | Keep `duo-touch-helper.m` ObjC initially; gate by device type; test both panels and rotations; never guess a touchscreen ID. |
| Duo display surface selection by width/height is ambiguous or stale | Medium | Medium | Match `SimScreenProperties.screenID`/`uniqueId` via `SimScreenAdapter` when available; fall back to size; refresh on fold/rotation. |
| Video tearing / IOSurface reuse while encoding | Medium | High | Lock the CVPixelBuffer/surface read-only; check `IOSurfaceGetSeed` before/after; drop torn frames; use a pool. |
| Encoder unavailable or too slow (VMs, low bitrate, huge resolution) | Medium | Medium | Probe hardware encoder; fall back to software; clamp bitrate/resolution; drop frames under backpressure; log starvation. |
| H.264/fMP4 incompatibility with the WebCodecs player | Medium | High | Keep the exact 4-byte framing and Annex-B parameter-set order; decode-test with ffmpeg; cross-language fixture tests; fMP4 stays on the old path until proven. |
| AXe/FBSimulatorControl licensing (AXe is GPL-3.0; Meta headers are MIT) | Medium | High | Clean-room Rust implementation from private headers/protocol observations; do not copy AXe-modified code; legal review; keep AXe optional. |
| Stale committed binaries / version skew | High | Medium | Add `protocol`/`version`/`build` to `ready`; rebuild when source is newer; CI checks; do not rely on file existence alone. |
| Security of private-framework IPC and untrusted input | Low–Medium | Medium | Validate JSON lengths/counts; cap frames; no shell interpolation; only local loopback; token-check HTTP; never log sensitive screen content by default. |

**The biggest risk is not Rust vs Swift; it is private API drift.** The current
code already depends on AXe's fork of FBSimulatorControl, which changes with
Xcode. A Rust implementation reduces the dependency chain but does not remove
the underlying private APIs. Design for failure and keep a working fallback
until the new path has survived multiple Xcode/runtime updates.

---

## 7. What should remain Swift or simctl-based initially

| Component | Keep for now | Why |
| --- | --- | --- |
| `duo-touch-helper.m` | Yes, ObjC | Inside-simulator `HIDVirtualEventService` delegate, `IOHIDEvent` digitizer construction, `CMAngleManager`, and run-loop handling. It is small, works, and is the highest-risk Objective-C runtime port. |
| Host-side `posture`/`setPosture` (`FBSimulatorHingeNative`) | Yes, Swift, or return unsupported | Reading the hinge uses the CoreDevice context XPC service with cancellation/reply choreography. Current non-Duo call paths only need a "no hinge" error. |
| `duo-screen-helper` JPEG fallback | Yes, until video core is ready | JPEG + ImageIO + CoreImage is straightforward but not needed for the first input slice; ffmpeg/JPEG fallback already works. |
| `ios-sim-stream --format fmp4` | Yes, Swift or ffmpeg | A correct fragmented MP4 muxer is a separate project; Annex-B is the primary path. |
| `xcrun devicectl device info displays` in `src/duo.ts` | Yes, CLI | Stable, already parsed, and avoids another private display API in the first release. |
| `simctl` device lifecycle (list/boot/shutdown/erase/delete) | Yes, CLI | Not in scope; `simctl` is the supported interface and handles ownership. |
| `simctl io screenshot` Duo fallback | Yes, CLI | Last-resort video path; no reason to replace with private APIs. |
| AXe accessibility (`describe`, `tapTarget`, fast screenshots) | Yes, AXe | Out of scope; replacing the accessibility tree is a much larger project. |
| `keyboard` / `slowAnimations` | No, port early | They are simple `SimDevice` selectors (`setHardwareKeyboardEnabled:keyboardType:`, `setCADebugOption:enabled:`), and the attach path calls `keyboard(true)`. |
| Orientation via Purple GSEvent | No, port early | The 112-byte mach message is small and documented in AXe's `FBSimulatorPurpleHID`; it is needed for `rotate`. |
| Volume via DTUHID | No, port early | The current helper already has a working recipe; test it and keep the usage codes. |

The practical split is: **Rust owns the hot input path and the main video
path; Swift/ObjC owns the simulator-side Duo HID and the hinge reader; simctl
owns lifecycle, display metadata, and fallbacks; AXe owns accessibility.**

---

## Appendix A — Evidence index

Local source:

- `native/hid-helper.swift:35-105` — DTUHID lookup, private XPC symbols, volume
  button message.
- `native/hid-helper.swift:107-132` — CLI, FBSimulatorControl setup, `.dtuhid`,
  ready line.
- `native/hid-helper.swift:134-371` — NDJSON loop, touch/path/swipe/button/key/
  posture/orientation/volume/keyboard/slowAnimations.
- `native/stream-helper.swift:16-27` — 4-byte BE framing.
- `native/stream-helper.swift:38-78` — CLI and FBVideoStream configuration.
- `native/duo-screen-helper.swift:22-39` — `ioPorts`/`descriptor`/
  `framebufferSurface` selection.
- `native/duo-screen-helper.swift:96-216` — VideoToolbox encoder.
- `native/duo-screen-helper.swift:230-307` — Annex-B conversion and framing.
- `native/duo-touch-helper.m:30-60` — IOHIDEvent C API and constants.
- `native/duo-touch-helper.m:68-157` — hinge vendor event and CMManager.
- `native/duo-touch-helper.m:161-271` — touchscreen enumeration and virtual
  service clone.
- `native/duo-touch-helper.m:277-322` — tap/path/swipe.
- `src/hid.ts:65-200` — spawn, NDJSON parsing, request IDs, timeouts.
- `src/hid.ts:202-348` — operation methods and dispose.
- `src/stream.ts:119-311` — HTTP server and main stream spawn.
- `src/stream.ts:319-577` — Duo native H264 and ffmpeg fallback.
- `src/duo.ts:110-131` — native point mapping.
- `src/duo.ts:149-193` — `simctl spawn` helper.
- `src/duo.ts:195-365` — devicectl displays, touchscreen choice, posture.
- `scripts/build-hid.mjs:8-152` — AXe dependency, Swift/Clang builds, signing.

Private headers:

- `native/PrivateHeaders/CoreSimulator/SimServiceContext.h:35,62`.
- `native/PrivateHeaders/CoreSimulator/SimDeviceSet.h:112`.
- `native/PrivateHeaders/CoreSimulator/SimDevice.h:59,127,176,295`.
- `native/PrivateHeaders/CoreSimulator/SimDeviceType.h:48,50`.
- `native/PrivateHeaders/CoreSimulator/SimDeviceIO.h:25`.
- `native/PrivateHeaders/CoreSimulator/SimDeviceIOProtocol-Protocol.h:15`.
- `native/PrivateHeaders/CoreSimDeviceIO/SimDeviceIOPortInterface-Protocol.h:22`.
- `native/PrivateHeaders/CoreSimDeviceIO/SimDisplayIOSurfaceRenderable-Protocol.h:42,47,57,61`.
- `native/PrivateHeaders/CoreSimDeviceIO/SimDisplayDescriptorState-Protocol.h:21`.
- `native/PrivateHeaders/CoreSimDeviceIO/SimDisplayRenderable-Protocol.h:28`.
- `native/PrivateHeaders/CoreSimDeviceIO/SimScreenRuntime-Protocol.h`.
- `native/PrivateHeaders/SimulatorKit/SimDeviceLegacyClient.h`.

Binary/symbol evidence:

- `otool -L bin/ios-sim-hid` shows absolute
  `/opt/homebrew/opt/axe/libexec/Frameworks/FBSimulatorControl.framework/...`
  and `FBControlCore`.
- `file bin/*` shows `Mach-O 64-bit executable arm64`; `codesign -dv` shows
  ad-hoc signatures.
- `strings FBSimulatorControl` contains
  `xpc_endpoint_create_mach_port_4sim`,
  `xpc_connection_enable_sim2host_4sim`,
  `xpc_connection_create_from_endpoint`,
  `com.apple.coredevice.feature.remote.hid.digitizer`, and
  `com.apple.coredevice.feature.remote.hid.vendordefined`.
- The macOS SDK `usr/lib/system/libxpc.tbd:202-265` and the iOS Simulator SDK
  `usr/lib/libSystem.B.tbd:3410-3471` export the same three XPC symbols without
  declaring them in headers.
- `strings FBSimulatorControl` contains `IndigoButtonEvent`,
  `IndigoKeyboardButtonEvent`, `IndigoDigitizerEvent`,
  `SimulatorKit.SimDeviceLegacyHIDClient`, and
  `IndigoHIDMessageForButton` / `...KeyboardArbitrary` / `...MouseNSEvent`.
- `nm -gU FBSimulatorControl` exposes `FBSimulatorVideoStream`,
  `FBSimulatorVideoStreamFramePusher_VideoToolbox`, and related classes.
- AXe 2.1.1 Swift interface
  (`.../FBSimulatorControl.swiftmodule/arm64-apple-macos.swiftinterface:1053-1121`)
  exposes `FBSimulatorHID`, `FBSimulatorHIDEvent`, `tapAt`, `swipe`,
  `twoFingerTouch`, `deviceOrientation`, and `DEFAULT_SWIPE_DELTA`.

Local observations:

- `ios-sim-hid --udid <booted>` emitted
  `{"transport":"dtuhid","liveTouch":true,"ready":true}` and
  `{"id":1,"ok":true}` for `ping`.
- `ios-sim-stream` on a booted iPhone 18,1 emitted stderr
  `control ready`, `simulator ready`, `stream created`, `streaming started`,
  and its first stdout bytes were `00000018 00000001 2764...`,
  `00000008 00000001 28ee...`, `0000447c 00000001 25b8...` — i.e. per-NAL
  length-prefixed SPS/PPS/IDR.
- A throwaway Objective-C probe using
  `+[SimServiceContext sharedServiceContextForDeveloperDir:error:]`,
  `-[SimServiceContext defaultDeviceSetWithError:]`, and
  `-[SimDevice lookup:error:]` returned the booted device and digitizer port
  17971. The same probe showed that KVC on `ROCKRemoteProxy` can raise
  `NSUnknownKeyException`; use direct selectors and exception guards.
- `duo-touch-helper touchscreens` ran successfully via `simctl spawn` on the
  booted device; `hinge-angle` returned `this simulator reports no hinge` on a
  non-Duo iPhone 18,1, which is the expected capability check.

## Appendix B — Wire examples

HID tap (current manager path is touchDown/touchUp, but `tap` exists):

```json
{"id":1,"op":"tap","x":100,"y":200}
{"id":2,"op":"touchDown","x":100,"y":200}
{"id":3,"op":"touchMove","x":120,"y":220}
{"id":4,"op":"touchUp","x":120,"y":220}
```

DTUHID touch start/position/end (conceptual XPC dictionary):

```json
{
  "messageType": "IndigoDigitizerEvent",
  "isBarrier": false,
  "featureIdentifier": "com.apple.coredevice.feature.remote.hid.digitizer",
  "payload": {
    "pointOne": {"x": 0.25, "y": 0.5},
    "eventType": 0,
    "edge": 0,
    "target": 0
  }
}
```

DTUHID button:

```json
{
  "messageType": "IndigoButtonEvent",
  "isBarrier": false,
  "featureIdentifier": "com.apple.coredevice.feature.remote.hid.digitizer",
  "payload": {"usagePage": 12, "usageCode": 64, "state": 1}
}
```

DTUHID barrier:

```json
{"isBarrier":true}
```

Annex-B frame on stdout:

```
00 00 00 18 | 00 00 00 01 67 ...
00 00 00 08 | 00 00 00 01 68 ...
00 00 44 7C | 00 00 00 01 65 ...
```

`duo-screen-helper --h264` access unit:

```
00 00 4A 00 | 00 00 00 01 67 ... 00 00 00 01 68 ... 00 00 00 01 65 ...
```

## Appendix C — Open questions

1. Minimum supported macOS/Xcode: do we support Xcode 26 via legacy Indigo, or
   require Xcode 27 for the Rust path and keep the Swift helper for older?
2. Distribution: prebuilt universal binaries, build-on-first-run, or both?
   This determines notarization/quarantine work.
3. Do we want a single `sim-helper` process that serves both HID and video, or
   keep separate processes? Separate processes preserve crash isolation and
   current lifetimes; a single process would reduce spawn overhead but couple
   failure domains.
4. Should `ios-sim-hid` expose a display-context argument (`--display <id>`,
   `--width/--height/--scale/--rotation`) so Duo live touch and two-finger paths
   target the lit panel correctly? This is a functional improvement beyond
   parity; the current code has the limitation.
5. Do we keep the `FBSimulatorControl` private headers in the repo after the
   Rust port? They are useful documentation and MIT-licensed, but the Rust port
   should not compile against them; keep them under `native/PrivateHeaders` for
   reference or move to `docs/private-headers`.

## Appendix D — Implementation notes (2026-12-07)

The first slice is implemented in `sim-xpc`, `sim-core`, and `sim-hid`, and
was driven through the real TypeScript `HidHelper` on a throwaway iPhone 17 Pro
(iOS 27.2): ready, ping, tap, swipe, Home/Lock, key, key combo, touch
down/move/up, single- and two-finger paths, volume, rotation, keyboard, slow
animations, and clean SIGTERM shutdown all passed. `otool -L` shows only system
frameworks.

Findings that differ from the design assumptions:

- **`setCADebugOption:` differs from the header.** `SimDevice.h` declares a
  string option and `BOOL` return, but the installed runtime's type encoding is
  `v24@0:8I16B20` (numeric option, `void`). Calling it with an `NSString`
  raises an Objective-C type panic. The Swift helper's call is therefore a
  silent no-op. `sim-hid` writes the guest default
  `com.apple.UIKit SimulatorSlowMotionAnimationState` and posts its Darwin
  notification via `simctl spawn`, then reads the value back. The TypeScript
  manager now uses the same `simctl` path, so slow animations work with both
  helpers.
- **Keyboard suppression is host UI state.** While Device Hub is frontmost,
  the guest ignores keyboard HID events; closing Device Hub restores them.
  This is not fixable inside the helper.
- **No per-message DTUHID acknowledgement.** The hot path is fire-and-forget
  `xpc_connection_send_message`; per-message barriers perturbed gestures. The
  helper sends one barrier after connecting and one final barrier on exit.
- **XPC connection ownership matters.** `xpc_connection_cancel` does not
  release the connection. The Rust wrapper now cancels and releases exactly
  once, and reclaims a reply retained by a callback that arrives after the
  caller's timeout.
- **`posture` remains Duo-only.** Slab devices have no hinge API; the Rust
  helper returns `unsupported_op` with the same “no hinge” wording the
  TypeScript manager already maps to a friendly error.
