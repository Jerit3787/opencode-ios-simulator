# sim-accessibility — first slice

`ios-sim-ax` is the long-lived Rust accessibility helper for one booted iPhone
simulator. It reads the guest tree through Apple's private
`AccessibilityPlatformTranslation.framework` and CoreSimulator, keeps an AXe-style
snapshot/ref table, and performs ref/label taps, US-ASCII typing, and screenshots.

AXe remains installed and is the fallback for web content, iPhone Duo
multi-display, physical devices, non-US keyboard layouts, sliders/gestures, and
advanced selectors. No TypeScript in this repository calls this binary yet.

## Build

```sh
cargo build -p sim-accessibility
target/debug/ios-sim-ax --protocol-version
```

`--protocol-version` never touches CoreSimulator. The binary is also the future
`opencode-sim-native accessibility` subcommand; the wire protocol is shared with
`sim-protocol`.

## One-shot commands

```sh
UDID=...
target/debug/ios-sim-ax --udid "$UDID" doctor
target/debug/ios-sim-ax --udid "$UDID" describe --mode tree
target/debug/ios-sim-ax --udid "$UDID" describe --mode agent
target/debug/ios-sim-ax --udid "$UDID" tap --snapshot-id "$SNAP" --ref eN
target/debug/ios-sim-ax --udid "$UDID" tap --label Settings
target/debug/ios-sim-ax --udid "$UDID" tap --id com.apple.settings.search
target/debug/ios-sim-ax --udid "$UDID" tap --label Search --element-type text-field
target/debug/ios-sim-ax --udid "$UDID" type --text general
target/debug/ios-sim-ax --udid "$UDID" screenshot --output /tmp/shot.png
target/debug/ios-sim-ax --udid "$UDID" serve --stdio
```

`describe --mode tree` prints the AXe-style legacy tree array.
`describe --mode agent` prints the AXe-style capture object
(`snapshotID`, `expiresInSeconds`, `pid`, `rows`, `screen`, `screenHash`,
`count`, `targets`, `truncated`, `context`, `snapshotStatus`, `lastAction`).
Errors print `{"ok":false,"error":{...}}` and set an exit code:
0 success, 1 target/snapshot/user error, 2 usage, 3 protocol, 4 unsupported,
5 initialization/framework, 75 temporary/input failure.

The snapshot table is also persisted per UDID at
`$TMPDIR/opencode-ios-sim/ax-<uid>/<fnv1a(udid)>-snapshot.json` (0600, directory
0700) so a later one-shot `tap --snapshot-id` process can validate the ref
instead of using a cached coordinate. The file is replaced by every capture and
expires after 60 seconds.

## `serve --stdio` protocol

One JSON object per line. `logs` go to stderr. The maximum control message is
16 MiB. Requests use `sim-protocol` fields:

```json
{"id":1,"op":"hello","protocol":1,"client":"opencode-ios-simulator/0.2.0"}
{"id":2,"op":"ping"}
{"id":3,"op":"doctor"}
{"id":4,"op":"accessibility.describe","protocol":1,"mode":"agent","sinceHash":null,"rowOffset":0,"rowLimit":64}
{"id":5,"op":"accessibility.tap","protocol":1,"snapshotID":"…","ref":"eN"}
{"id":6,"op":"accessibility.tap","protocol":1,"label":"Settings","elementType":"button"}
{"id":7,"op":"accessibility.type","protocol":1,"text":"general","snapshotID":"…"}
{"id":8,"op":"accessibility.screenshot","protocol":1,"path":"/tmp/shot.png"}
{"id":9,"op":"accessibility.shutdown"}
```

Implemented ops: `hello`, `ping`, `doctor`, `accessibility.describe`,
`accessibility.tap`, `accessibility.type`, `accessibility.screenshot`,
`accessibility.shutdown`.

Every response has `id`, `ok`, `protocol`; successes put the payload in
`result`, failures put a structured object in `error`:

```json
{"id":7,"ok":false,"protocol":1,"error":{
  "code":"screenChanged",
  "message":"The screen changed after this snapshot was taken, so nothing was sent.",
  "retryable":true,
  "sentInput":false,
  "capture":{...},
  "recovery":"actFromCapture"
}}
```

`hello` is returned at the top level (not inside `result`) and includes
`protocol`, `minProtocol`, `type`, `version`, `commit`, `udid`, `bootId`,
`display`, `features`, and `frameworks`.

### Tap selectors

- `ref` requires `snapshotID`. The ref is resolved against a **fresh** capture;
  the target must still exist with the same native identity or semantic
  signature and frame. The fresh node's activation point is used. A changed
  screen returns `screenChanged` with the fresh capture and never sends input.
- `label` and/or `targetID` (aliases `identifier`, `elementID`) are exact,
  case-sensitive matches over visible enabled elements. Multiple matches return
  `targetAmbiguous`; none return `targetMissing`.
- The JSON request's top-level `id` is the correlation ID. Use `targetID` or
  `identifier` for the element identifier in `accessibility.tap`.
- `elementType` compares the raw role (`AXButton`), stripped role (`Button`), or
  normalized role (`button`).
- `hold` is seconds.
- Coordinate taps, swipes, gestures, and sliders are not implemented.

### Type

`text` is a JSON string. Only US-ASCII is supported; any non-ASCII character
returns `unsupportedText` with `sentInput:false` (the TypeScript layer can fall
back to AXe). `\n`, `\t`, and backspace are supported. Typing goes to the
currently focused field; `focus:true` is not implemented and returns
`unsupported_op`. `layout` may be omitted, `auto`, or `us`.

### Screenshot

Runs `xcrun simctl io <udid> screenshot --type=png --mask=black <path>` with
arguments only (no shell), validates the PNG signature and IHDR dimensions
against the display, and returns `{path,pixelWidth,pixelHeight,sha256}`.
Allowed output roots are the temp directory, `/tmp`, `$HOME/Desktop`,
`$HOME/Documents`, `$HOME/Downloads`, and the helper's current directory when
it is under `$HOME` or the temp directory. `..` traversal and symlinks escaping
the allowlist are rejected.

## Snapshot and refs

- UUIDv4 snapshot IDs, 60-second TTL, no renewal on read.
- `eN` is a one-based preorder index over the owned node vector, like AXe.
- A new capture replaces the current snapshot; one previous snapshot is kept for
  diagnostics.
- A successful action installs a replacement capture after three stable,
  labelled reads (200 ms apart), so an app-launch or navigation transition is
  not reported as a fresh screen. If it never settles, the last capture is
  returned with `snapshotStatus: "stale"`.
- Stale IDs return `snapshotMissing`; expired IDs return `snapshotExpired`;
  changed screens/targets return `screenChanged` with a fresh capture. No error
  after input is fallback-eligible.

## Live behavior and limits

Verified on a throwaway iPhone 17 Pro / iOS 27.2 simulator (created and
deleted for this test):

- `doctor` reports `axp: ok`, `coreSimulator: ok`, `bootstrap: available`.
- A first capture on a freshly booted guest waits for the guest to settle and
  retries a failed remote automation session. In this run the first `describe`
  after boot completed in ~15 s; the next capture took ~2 s. An accessibility
  read issued in the first seconds after boot can leave iOS 27.2 returning
  `observationFailed` until reboot (AXe documents the same SpringBoard
  transition), so the helper does not read until the boot is at least 15 s old.
- Home tree: 243 nodes, matching AXe's 243 nodes in preorder, role, label,
  value, and frame (2-decimal rounding). The only textual difference is that
  empty `AXLabel`s are omitted instead of emitted as `""` on General's
  chevrons.
- Home agent capture has 24 rows and includes
  `e129|tap|button|Settings|`. Settings is `e129` in the settled 243-node tree,
  not `e11`; refs are snapshot-relative.
- `tap --snapshot-id … --ref e129` opened Settings. The replacement capture
  was polled to three stable reads, had the Settings PID, and was marked
  `fresh`.
- `tap --label General --element-type button` opened the General page.
- `type --snapshot-id … --text general` into the focused Settings search field
  produced `No Results for “general”` and a text-field value of `general`.
  Reusing that snapshot after AXe closed the search field returned
  `screenChanged` with `sentInput:false` and a fresh capture.
- A stale ref after AXe navigated away returned `screenChanged` with
  `sentInput:false`; an unknown snapshot returned `snapshotMissing` with
  `sentInput:false`.
- Screenshot is 1206×2622, identical to `axe screenshot` and `simctl io`.
- On Home, our 24 agent rows and AXe's 27 differ only by three status-bar
  `pinchWithin` rows (`Mobile Service`, Wi-Fi bars, battery) that this slice
  does not project. The 12 app buttons, two Search/Page-control sliders, two
  scroll areas, Dock/Home/widget-stack/spotlight pinch rows, and all text rows
  match. AXe additionally emits `unavailable` rows for refs it bounds out.
- On General, the tree is 136 nodes on both sides; the actionable button rows
  (`Settings`, `About`, `Screen Capture`, `AutoFill & Passwords`, `Dictionary`,
  `Fonts`, `Keyboard`, `Language & Region`, and `Trackpad` when the page exposes
  it) match exactly. Our row projection also emits duplicate heading/description
  text; AXe instead emits `pinchWithin` area rows for those groups and bounds
  some refs as `unavailable`. This slice deliberately does not clone AXe's
  synthetic area/wrapper policy.
- `screenHash` is the helper's own stable FNV-1a over visible content. It is
  deterministic within this helper but is not numerically interchangeable with
  AXe's hash; refs are validated against our own capture.

The bridge sets `clientType = 2` on every non-point `AXPTranslatorRequest`,
matching AXe. Without it the guest returned only the frontmost application's
13-row direct projection (the previous README's "Home 14 nodes"); with it the
full 243-node Home tree matches AXe. This is the one behavioral correction that
made the tree comparison meaningful.

Remaining gaps: web content, iPhone Duo/selected displays, physical devices,
sliders/gestures, semantic press, non-US layouts, `focus:true`, coordinate taps,
watch events, screenshot embedding, and AXe's full multi-window tree merge.
Rows may advertise `swipe`/`sliderEndpoint`/`pinchWithin` markers for parity;
those input operations are not implemented and return `unsupported_op`.

## sim-core addition

`sim-core/src/raw_device.rs` plus one `pub mod raw_device;` line in
`sim-core/src/lib.rs` expose the retained raw `SimDevice` pointer required by
`sendAccessibilityRequestAsync:completionQueue:completionHandler:`. The existing
`Device` keeps its `SimDevice` private; no existing sim-core file was otherwise
changed.
