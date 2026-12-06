# 02 — Rust-native iOS Simulator accessibility

- **Status:** design proposal
- **Date:** 2026-12-06
- **Scope:** replace the AXe CLI dependency for the accessibility tree,
  refs/snapshots, element-target taps, typing, and screenshots with a long-lived
  Rust helper. Keep the TypeScript tool API and the existing native HID/stream
  helpers.
- **Related:** `01-hid-video.md` owns the input/video replacement;
  `03-packaging-android.md` owns workspace packaging and Android. This document
  owns the accessibility slice and its wire protocol.
- **Verified against:** AXe 2.1.1 on Xcode 27.2 / iOS 27.2, including the
  installed binary's symbols and live `displays`, `describe-ui`, `tap`, `type`,
  and `screenshot` JSON shapes.

## Summary

Build one long-lived Rust process per booted simulator, the accessibility
entry point `ios-sim-ax` (packaged as the `accessibility` subcommand of
`bin/opencode-sim-native` by `03-packaging-android.md`). It talks to Apple's
private `AccessibilityPlatformTranslation` framework and CoreSimulator's
`SimDevice.sendAccessibilityRequestAsync` bridge, normalizes the guest tree into
owned Rust data, and keeps a snapshot/ref table in memory. The TypeScript plugin
talks to it with the shared `sim-protocol` JSONL envelope over stdio, and
optionally over a per-UDID Unix socket so several tool calls can share the warm
accessibility connection and snapshot table.

The first vertical slice is deliberately small: read a booted iPhone simulator's
tree, produce AXe-compatible agent rows and refs, tap a ref or label, type US
ASCII text, and write a screenshot. It reuses the repository's existing
`ios-sim-hid` sidecar for touch/key delivery and `simctl io screenshot` for the
image. AXe remains the fallback and still owns web content, sliders, gestures,
iPhone Duo multi-display, physical devices, non-US keyboard layouts, and advanced
agent selectors.

The top risks are private-framework/bootstrap fragility, ref staleness and
TOCTOU, licensing/signing, and performance/TCC. The design keeps AXe installed
and selectable until the slice has repeatable parity evidence.

## 1. What the plugin uses today

### 1.1 Call map

All AXe invocations are in `src/axe.ts`; routing and lifecycle are in
`src/manager.ts`; tool actions are in `src/tool.ts`.

| Plugin path | AXe invocation | Output consumed |
| --- | --- | --- |
| `axeStatus()` (`axe.ts:47-72`) | `axe --version` | last stdout line as version |
| `axeDisplays()` (`axe.ts:145-164`) | `axe --output json displays --udid <udid>`, 15 s | `data.result.activeScreen` → `{width,height,scale,orientation}` |
| tree describe (`axe.ts:362-368`, `manager.ts:1622-1632`) | serve line `describe-ui --minimal-keys` | `data.result` tree array; JSON-stringified; capped at 80,000 chars |
| agent describe (`axe.ts:362-368`) | serve line `describe-ui --agent --view reading` | capture object; rows/refs/snapshot ID |
| tap by label/id (`axe.ts:170-180`) | one-shot `axe --output json tap --udid <udid> --wait-timeout 2` with `--label L` or `--id I`, optional `--element-type T`, 30 s | none; errors surfaced |
| tap by ref (`axe.ts:182-184`) | one-shot `axe --output json tap --agent --udid <udid> --snapshot-id S --ref R`, 30 s | none; replacement capture discarded |
| type (`axe.ts:166-168`, `manager.ts:1834-1838`) | one-shot `axe --output json type --stdin --udid <udid>`, 60 s | `data.result.outcome` ignored |
| screenshot (`axe.ts:324-326`) | serve line `screenshot --output <path>`, 30 s | `{path,pixelWidth,pixelHeight}` |
| tap coordinates (`axe.ts:328-331`) | serve line `tap -x X -y Y [--hold N]` | ignored |
| swipe (`axe.ts:333-340`) | serve line `swipe --start-x … --start-y … --end-x … --end-y … [--duration N]` | ignored |
| button (`axe.ts:342-344`) | serve line `button <name>` (home, lock, siri, side-button, apple-pay) | ignored |
| key (`axe.ts:346-348`) | serve line `key <keycode>` | ignored |
| key combo (`axe.ts:350-356`) | serve line `key-combo --modifiers M1,M2 --key K` | ignored |
| rotate (`axe.ts:358-360`) | serve line `rotate left` or `rotate right` | ignored |
| record video (`manager.ts:190-205`, `2349-2351`) | `axe record-video --udid <udid> --fps 15 --follow-active-display --output <path>` | separate child; SIGINT stops |

Important routing details:

- `describe` and `inspect` call `manager.describe(value.mode !== "tree")`
  (`tool.ts:538-543`). The default is agent mode; `mode: "tree"` is the full
  minimal-key tree.
- `tap` chooses element targeting first, then coordinates
  (`tool.ts:544-573`). Element taps go through `manager.tapTarget`
  (`manager.ts:1769-1787`), not through the serve connection.
- `type` always uses the one-shot stdin path. AXe `serve` explicitly refuses
  `--stdin`, so this path cannot share the serve connection.
- The native HID helper is preferred for coordinate taps, swipes, buttons, keys,
  and rotation; AXe serve is the fallback (`manager.ts:1738-1919`). The HID
  helper is the separate `bin/ios-sim-hid` process and JSON-lines protocol in
  `src/hid.ts`.
- `read_screen` calls `manager.describe(true)` twice and waits for stability
  (`read-screen.ts:6-35`). Its comparison key removes only `snapshotID` and
  `expiresInSeconds`; it is intentionally tolerant of volatile IDs and
  countdowns.

### 1.2 AXe JSON observed from the installed version

Verified locally with AXe v2.1.1 on Xcode 27.2 / iOS 27.2, iPhone 17 Pro:

- `axe --output json displays` returns a command-result envelope:

  ```json
  {
    "command": "displays",
    "data": {
      "result": {
        "activeScreen": {
          "width": 402,
          "height": 874,
          "scale": 3,
          "orientation": "portrait",
          "rotation": 0,
          "id": 1,
          "uuid": "…",
          "state": "on"
        },
        "otherScreens": [],
        "udid": "…",
        "name": "…"
      }
    },
    "didError": false,
    "schema": "axe.output.command-result",
    "schemaVersion": "1"
  }
  ```

- Plain `describe-ui --minimal-keys` puts the tree in `data.result`, for example
  `AXFrame` (`"{{0, 0}, {402, 874}}"`), `AXLabel`, `AXUniqueId`, `AXValue`,
  `frame` (`{x,y,width,height}`), `role`, `type`, `pid`, `enabled`, and nested
  `children`.

- `describe-ui --agent --view reading` returns the agent-result envelope:

  ```json
  {
    "data": {
      "capture": {
        "snapshotID": "3B30DFE2-…",
        "expiresInSeconds": 59,
        "pid": 38590,
        "rows": [
          "e123|tap|button|Settings|",
          "e160|tap|text-field|Search|Search",
          "e16|swipe|scroll-view||"
        ],
        "screen": [1, 402, 874, 0],
        "screenHash": "119e7135b1a3a855"
      }
    },
    "didError": false,
    "schema": "axe.output.agent-result",
    "schemaVersion": "2"
  }
  ```

  The compact projection may also include `customActionGroups`,
  `truncatedCustomActionRefs`, `unavailableReferences`, and paging fields. Full
  view exposes more `count`/`seq`/`targets`/`scroll`/`text`/`context` data.

- One-shot failures print a JSON error and exit nonzero. Example:

  ```json
  {
    "command": "tap",
    "data": {},
    "didError": true,
    "error": {
      "code": "elementNotFound",
      "message": "No accessibility element matched --label '…'."
    }
  }
  ```

- `axe serve` writes one JSON line per command. Its ready line is a
  command-result with `command: "serve"` and `data.result.ready: true`; `ping`
  returns `data.result.pong: true`. The plugin resolves readiness on any
  non-error line whose `command` is `serve` (`axe.ts:256-260`).

### 1.3 Current serve lifecycle and gaps

`AxeServe` (`axe.ts:194-389`):

- Spawns `axe serve --udid <udid>` with pipe stdio.
- Waits for the ready line, then sends one command string per line.
- Pending requests are a FIFO array with per-request timers; replies are matched
  by order, not by an ID.
- Timeouts: 15 s for readiness and displays, 10 s for ping, 30 s for most
  commands, 60 s for the one-shot type path.
- On dispose: ends stdin, sends `SIGTERM`, rejects all pending requests.
- `manager.withServe` retries once after messages matching
  `/remote automation session|Timed out creating/` (`manager.ts:752-763`).
- `ensureServeQuiet` creates the serve process on attach and pings it
  (`manager.ts:713-725`); `getServe` recreates it after close or UDID change
  (`manager.ts:765-782`).

Concrete gaps relevant to a Rust replacement:

> **Fixed after this review (2026-12-06):** gaps 2 and 3 are corrected in
> `src/axe.ts` and `src/manager.ts`. Agent describe now stores the snapshot ID,
> and ref/label taps adopt AXe's replacement capture. A live test on a
> throwaway iPhone 17 Pro simulator verified Home → Settings by ref. The other
> gaps remain.

1. **No request IDs.** FIFO is adequate only while every command produces
   exactly one line. A warning line, a duplicate reply, or a process restart can
   shift the queue and associate a reply with the wrong request.
2. **Agent capture unwrapping is one level off for AXe 2.1.1.**
   `AxeServe.onLine` returns `envelope.data?.result ?? envelope.data?.capture ??
   envelope.data` (`axe.ts:268`). For an agent result, `envelope.data` is
   `{capture: …}`; that expression returns the capture object. `manager.describe`
   then reads `result.capture?.snapshotID` (`manager.ts:1625-1628`), which is
   undefined. In practice `this.snapshotID` is never set, so a ref tap fails
   with “Run the describe action before tapping a ref.”
3. **Action replacement captures are discarded.** Even if the initial snapshot
   were stored, `tapTarget` ignores the replacement capture returned by
   `axe tap --agent` (`manager.ts:1778-1780`). AXe publishes a new snapshot after
   a successful action; the old snapshot ID can become `snapshotMissing` or
   `snapshotExpired`. The next ref tap therefore needs a new describe anyway.
4. **String commands are re-tokenized by AXe.** Serve lines are parsed with
   AXe's shell tokenizer. `screenshot --output ${path}` is safe only while the
   path has no spaces; JSON fields remove that class of quoting bug.
5. **Type cannot use the warm connection.** `serve` rejects `--stdin`, so every
   type call pays another AXe process startup and cannot share a snapshot.
6. **No snapshot/context model in the plugin.** The plugin stores only one
   `snapshotID` string; it does not store PID, boot identity, display UUID,
   rotation, screen hash, or expiry. Ref validation is entirely delegated to
   AXe, and errors cannot be turned into a fresh capture without another call.

### 1.4 Relevant tests

- `src/read-screen.test.ts` covers the volatile `snapshotID`/`expiresInSeconds`
  comparison and failure fallback.
- `src/manager.test.ts` covers settings, keyboard, clipboard, and stream URL
  behavior; it does not exercise AXe describe/tap snapshots.
- `src/android-tool.test.ts` uses a fake manager to test `describe`/`tapTarget`
  routing; it does not validate the iOS snapshot unwrap.
- There are no tests that run against a real simulator or compare AXe output.

## 2. AXe command and flag inventory

This is the complete surface the plugin touches, plus the nearby options that
matter for compatibility.

### 2.1 `describe-ui`

Used modes:

- `describe-ui --minimal-keys` — tree mode. Keys: label, identifier, value,
  frame, role, role description, type, enabled. AXe source says this is about
  20% faster than the full key set (`AccessibilityFetcher.swift:674-678`).
- `describe-ui --agent --view reading` — agent mode. Compact rows:
  `ref|actions|role|label|value`, plus observation text rows.
- `--view navigation` (not used by the plugin) omits observation text but keeps
  controls, scroll areas, and gesture areas.
- `--view full` (not used) returns the canonical schema-1 detail, context,
  keyboard evidence, request IDs, and timing.

Relevant flags the plugin does not use but a replacement should account for:

- `--point x,y` — single element at a point.
- `--since-screen-hash <hash>` — short unchanged reply.
- `--snapshot-id <uuid>` — page/validate a snapshot.
- `--row-offset`, `--row-limit` (0…12288, 1…64).
- `--read-ref`, `--text-field`, `--text-offset`, `--text-limit` — exact field
  reads without input.
- `--web` — add `w` refs for web controls.
- `--expected-pid` — require a frontmost app PID.
- `--input-mode selected` and `--screen-id`/`--screen-uuid` — selected display
  binding.

### 2.2 Snapshot and ref semantics

AXe agent mode is stateful inside its HID broker, not in `axe serve`:

- `snapshotID` is a UUID.
- `expiresInSeconds` starts at 60; the TTL is not renewed by validation,
  paging, or reads.
- A new capture replaces the broker's table.
- Refs are `eN` for native elements and `wN` for web controls.
- `eN` is a preorder index (`e1`, `e2`, …) assigned by
  `RuntimeSnapshotBuilder.normalize` (`RuntimeSnapshot.swift:204-260`). It is
  stable only within one snapshot.
- Actions validate the snapshot, the app PID, the display context, the target
  identity, and the point hit before input. A screen change returns
  `screenChanged` with a fresh capture when possible.
- A successful action normally returns a replacement capture. The new capture's
  ID must be used for the next action.

The plugin currently has none of this state beyond one string.

### 2.3 `tap`

Plugin forms:

- Legacy selector: `--label` or `--id`, optional `--element-type`, with
  `--wait-timeout 2`. The selector uses the legacy tree, not the agent snapshot.
  Errors observed: `elementNotFound`, `ambiguousElement`.
- Agent ref: `--agent --snapshot-id S --ref R`. This validates the snapshot and
  returns an agent result with `data.action` and a replacement `capture`.

Other AXe options relevant to parity:

- `-x`/`-y` coordinates; `--hold`; `--count` 1/2; `--touches` 1/2.
- `--pre-delay`, `--post-delay` (0…10 s).
- `--tap-style automatic|physical|simulator`.
- `--value` selector; `--label-contains`, `--label-regex`, `--frame` (agent
  only).
- `--semantic-press` (AXPress, selected input only).
- `--expected-pid`, `--input-mode selected`, `--screen-id`, `--screen-uuid`.
- `--wait-timeout` max 30 s with selected input; `--poll-interval`.
- `--verbose` prints a full receipt.

### 2.4 `type`

Plugin form: `type --stdin --udid <udid>` with text on stdin, 60 s.

AXe behavior:

- Uses the simulator's hardware keyboard layout by default (`--layout auto`),
  reads the guest keyboard settings, and converts text to HID key events.
- `--layout us` forces US key positions; named layouts such as German or French
  are supported.
- `--focus` (agent only) taps a `--ref` TextField and waits for focus before
  typing; `--focus-id` targets a focused field by exact ID.
- `--file` is an alternative input source.
- Physical and selected input cap text at 256 UTF-8 bytes; simulator plain type
  is not capped by that same path.
- A character without a key on the selected layout fails before anything is
  typed.

The plugin does not pass `--layout`, `--focus`, `--focus-id`, `--snapshot-id`,
or `--ref`; it types into whatever is focused.

### 2.5 `screenshot`

Plugin form: serve line `screenshot --output <path>`, 30 s. AXe returns
`{path,pixelWidth,pixelHeight}`.

Fallbacks and details:

- If AXe is not installed, or the device is an iPhone Duo, the plugin calls
  `xcrun simctl io <udid> screenshot --type=png --mask=black <path>`
  (`simctl.ts:770-787`).
- AXe's normal simulator path uses FBSimulatorControl's
  `takeScreenshot(format: .png)`; its selected-display path shells out to
  `simctl io <udid> screenshot --display=<id>` and validates the PNG dimensions
  (`Screenshot.swift:99-111`;
  `FBSimulatorSelectedScreenshot.swift:59-99`).
- Screenshot pixels are `points × scale`; taps are always in points. The plugin
  passes point dimensions to the tool and keeps pixel dimensions for the file.

### 2.6 `rotate`, keys, buttons, swipes

- Rotate: the plugin first asks the HID helper for an orientation
  (`manager.ts:1893-1919`). AXe serve `rotate left|right` is only the fallback.
  AXe's `rotate` is documented for iPhone Duo or physical devices; it is not a
  general regular-simulator rotation command.
- Key: HID helper first; AXe serve `key <0…255>` fallback.
- Key combo: HID helper first; AXe serve
  `key-combo --modifiers 224…231 --key 0…255` fallback. AXe presses modifiers in
  order, presses/releases the key, then releases modifiers in reverse.
- Button: HID helper first for home/lock/siri/side-button/apple-pay; AXe serve
  `button <name>` fallback. Volume is HID-only.
- Swipe: HID helper first; AXe serve
  `swipe --start-x … --start-y … --end-x … --end-y … [--duration]` fallback.
- Record video: separate `axe record-video --fps 15 --follow-active-display`
  child, SIGINT to stop.

### 2.7 `serve`

AXe `serve` is a **stdio line protocol**, not a Unix socket:

- One line per command, no `--udid` (injected), no `--stdin`.
- Commands: `describe-ui`, `displays`, `screenshot`, `tap`, `swipe`, `drag`,
  `draw`, `type`, `button`, `key`, `key-sequence`, `key-combo`, `touch`,
  `gesture`, `slider`, `rotate`, `hinge`, plus `ping`.
- Ready line first; one JSON reply per command in order; logs on stderr.
- Keep-alive ticks every 10 s keep AXe's HID broker alive.

AXe's actual Unix socket is the hidden `hid-broker`:

- `SelectedHIDBroker.send` connects to a per-simulator endpoint and sends one
  versioned JSON request with a `requestID`, waits for one response, and never
  reconnects after the request has gone out (`SelectedHIDBroker.swift:5-150`).
- The endpoint is under `$TMPDIR/axe-hid-<uid>/` (or `/tmp/axe-hid-<uid>/`), with
  a filename derived from FNV-1a hashes of the developer directory and UDID,
  suffixed with a protocol version; the directory is 0700 and owned by the user
  (`HIDBroker.swift:329-390`).
- Requests carry a protocol version, request UUID, screen ID/UUID, operation,
  token, and a typed payload (`SelectedHIDProtocol.swift:1-220`).
- The server checks peer UID, writes a ready handshake, and serializes input
  (`SelectedHIDBroker.swift:240-390`).

This is the right architectural model to copy conceptually: stateful broker,
versioned protocol, request IDs, explicit handshake, no replay after ambiguous
input. The plugin should not talk to AXe's private socket directly.

## 3. macOS / simulator accessibility stack

### 3.1 The chain

```text
Rust helper
  └─ AccessibilityPlatformTranslation.framework
       AXPTranslator (process-wide singleton)
       AXPTranslationObject (pid + objectID + bridge token)
       AXPMacPlatformElement (NSAccessibilityElement adapter)
         └─ AXPTranslationTokenDelegateHelper callback
              └─ CoreSimulator SimDevice
                   sendAccessibilityRequestAsync:completionQueue:completionHandler:
                     └─ CoreSimulatorBridge / testmanagerd / SpringBoard
                          └─ guest UIKit accessibility tree
```

For physical devices, AXe uses a different path:
`com.apple.accessibility.axAuditDaemon.remoteAXService` over DTX
(`DeviceAccessibilitySession.swift:10-210`). That is out of scope for the
simulator helper.

### 3.2 `AXUIElement` is not the guest tree

`AXUIElement` is the host macOS accessibility C API. It sees Simulator.app's
window, its toolbar, and the host view hierarchy; it does not see the guest
UIKit controls inside the simulated screen. Using `AXUIElementCreateApplication`
on Simulator.app and walking children will not produce the tree AXe returns.

`AXPMacPlatformElement` is an `NSAccessibilityElement`, not an `AXUIElement`. It
adapts a guest `AXPTranslationObject` to AppKit's accessibility protocol and
forwards attribute reads through the translator callback.

`accessibility-sys` is still useful in the Rust helper for two narrow jobs:

1. A host-side permission probe (`AXIsProcessTrustedWithOptions`) for any
   future Simulator.app-window automation.
2. Optional fallback/diagnostics for Simulator.app window bounds and focus.

It should not be the basis of the guest tree.

### 3.3 `AccessibilityPlatformTranslation`

The private headers are in the AXe/IDBKit tree (MIT-licensed IDBKit files):

- `AXPTranslator` — singleton; `sharedInstance`; `frontmostApplicationWithDisplayId:bridgeDelegateToken:`;
  `objectAtPoint:displayId:bridgeDelegateToken:`; `macPlatformElementFromTranslation:`;
  `sendTranslatorRequest:` (AXe's element adapter also calls a private
  `sendRequest:` variant).
- `AXPTranslationObject` — `pid`, `objectID`, `bridgeDelegateToken`,
  `rawElementData`, `isApplicationElement`.
- `AXPTranslatorRequest` — `requestType`, `attributeType`, `actionType`,
  `parameters`, `clientType`, `translation`.
- `AXPTranslatorResponse` — `error`, `attribute`, `resultData`,
  `translationResponse`, `translationsResponse`.
- `AXPMacPlatformElement` — `accessibilityFrame`, `accessibilityRole`,
  `accessibilityLabel`, `accessibilityValue`, `accessibilityIdentifier`,
  `accessibilityChildren`, `accessibilityActionNames`,
  `accessibilityPerformPress`, etc.

The translator does not perform the XPC itself. It calls the installed
`bridgeTokenDelegate` with a token; the delegate must synchronously return an
`AXPTranslatorResponse`. AXe's dispatcher bridges that synchronous block to
CoreSimulator's asynchronous API with a `DispatchSemaphore` and a 5 s timeout
(`FBAXTranslationDispatcher.swift:141-256`).

This is the central FFI problem: a synchronous Objective-C block callback must
block a worker thread while CoreSimulator's XPC completion runs on another
queue, then return the response. Do not do this on the main thread.

### 3.4 CoreSimulator bridge

Private framework path: `/Library/Developer/PrivateFrameworks/CoreSimulator.framework`
(`FBWeakFramework+ApplePrivateFrameworks.swift:12-18`).

Required selector, declared in the private header:

```objc
- (void)sendAccessibilityRequestAsync:(AXPTranslatorRequest *)request
                     completionQueue:(dispatch_queue_t)completionQueue
                   completionHandler:(void (^)(AXPTranslatorResponse *))completionHandler;
```

`SimDevice.h:180`. AXe checks that the selector exists and reports an actionable
error when it is missing (`FBSimulatorAccessibilityCommands.swift:188-210`).
This API requires Xcode 12+ to have been installed on the host at some point.

The responder chain is:

- CoreSimulatorBridge forwards the request to the guest's accessibility service.
- `testmanagerd`/SpringBoard provide the guest AX endpoint.
- If SpringBoard crashes, CoreSimulatorBridge can remain bound to a dead PID;
  AXe detects a zero root frame plus a dead PID and restarts
  `com.apple.CoreSimulator.bridge` (`FBSimulatorAccessibilityCommands.swift:249-273`).
- If the DTX transport or file descriptors fail, AXe restarts
  `com.apple.testmanagerd` with
  `xcrun simctl spawn <udid> launchctl kickstart -k user/foreground/com.apple.testmanagerd`
  (`AccessibilityFetcher.swift:341-415`).

These recovery paths are private and disruptive. A Rust helper should expose
them as explicit `doctor`/`recover` operations, not silently do them during a
read.

### 3.5 iOS 27 bootstrap

`FBSimulatorAccessibilityCommands.requiresAccessibilityBootstrap` is true for
runtime major version 27+ (`FBSimulatorAccessibilityCommands.swift:57-59`).
AXe reads directly first; if the tree is empty or `noTranslationObject`, it
performs a short-lived bootstrap (`AccessibilityFetcher.swift:211-229`).

The bootstrap is an XCUIAutomation remote automation session:

1. Load `XCTDaemonControl.framework` and `XCUIAutomation.framework` from Xcode's
   `SharedFrameworks` (`FBSimulatorControlFrameworkLoader.m:302-443`).
2. `XCUIDeviceRemoteDaemonConnectionProvider.connectionProviderForSimDevice:`.
3. `XCUIDeviceRemoteAutomationSession.requestSessionWithDaemonConnectionProvider:completion:`.
4. `enableAutomationModeWithError:`.
5. `loadAccessibilityWithTimeout:reply:`.
6. Invalidate the session.

AXe allocates a 5 s budget for this and logs phases. On a cold boot this can
fail with “Timed out creating the simulator remote automation session”; a retry
or a later read often succeeds. The helper should treat bootstrap as a
capability with its own error code, not conflate it with a missing tree.

### 3.6 AXe `serve` versus the broker

- `axe serve` = stdin/stdout line multiplexer. It loads frameworks once, then
  runs each command in-process. It has no request IDs.
- `axe hid-broker --selected` = Unix-socket, versioned JSON request/response
  service that owns the input session and the agent snapshot table.
- Agent refs work across one-shot CLI calls because the broker, not the CLI
  process, keeps the table.

A Rust replacement should merge these roles into one helper: tree reads, snapshot
table, ref validation, and input actions in one process, with one protocol.

### 3.7 Evidence table

| Claim | Evidence |
| --- | --- |
| AXe links `AccessibilityPlatformTranslation` weakly and FBSimulatorControl strongly | `otool -L /opt/homebrew/Cellar/axe/2.1.1/libexec/axe` |
| AXe binary contains the bridge selector and class names | `strings …/axe` shows `sendAccessibilityRequestAsync:completionQueue:completionHandler:`, `AXPTranslator`, `AXPTranslatorRequest`, `axe.output.agent-result`, `com.apple.accessibility.axAuditDaemon.remoteAXService` |
| Translator callback is synchronous | `FBAXTranslationDispatcher.swift:141-256` |
| CoreSimulator selector | `Packages/IDBKit/PrivateHeaders/CoreSimulator/SimDevice.h:180` |
| Bootstrap for iOS 27 | `FBSimulatorAccessibilityCommands.swift:57-59`; `FBSimulatorControlFrameworkLoader.m:302-443` |
| Tree JSON fields | `FBSimulatorAccessibilitySerializer.swift:113-210` |
| Agent rows/refs | `RuntimeSnapshot.swift:204-260, 400-470, 750-810` |
| Snapshot TTL/replacement | `AgentModeSnapshot+Capture.swift:6-84`; `AgentModeProtocol.swift:344-465` |
| Coordinate transforms | `FBAXInactivePanelWindowFilter.swift:51-95` |
| AXe serve is stdio | `Serve.swift:38-145` |
| AXe broker is a Unix socket with request IDs | `SelectedHIDBroker.swift:5-150`; `HIDBroker.swift:329-390` |

## 4. Proposed Rust design

### 4.1 Workspace layout

```text
native/rust/
  Cargo.toml                    # workspace, shared with 01/03
  rust-toolchain.toml
  crates/
    sim-protocol/               # shared JSONL envelope, hello, errors (03)
    sim-accessibility/          # this doc: snapshot/ref/normalize/action logic
      src/
        lib.rs
        sys/                    # objc2/block2 FFI, dlopen, private frameworks
        normalize.rs
        snapshot.rs
        refs.rs
        selector.rs
        geometry.rs
        actions.rs
        wire.rs                 # accessibility ops on sim-protocol
        serve.rs                # stdio/Unix-socket transport
    sim-hid/                    # input replacement (01); sidecar adapter first
    sim-cli/                    # opencode-sim-native multi-call binary (03)
  shims/                        # optional narrow Objective-C shim
  tests/fixtures/               # recorded AXe JSON, normalized expectations
```

Dependency direction: `sim-accessibility` → `sim-protocol`; `sim-cli` →
`sim-accessibility`; `sim-hid` is consumed through a small input trait so the
existing `bin/ios-sim-hid` sidecar can serve the first slice. Keep
private-framework code inside `sim-accessibility::sys`; if build isolation is
needed, split it into `sim-accessibility-sys` without changing the public API.

`03-packaging-android.md` proposes one macOS multi-call binary,
`bin/opencode-sim-native`. Treat `ios-sim-ax` here as the accessibility
subcommand of that binary; the crates and protocol are unchanged whether the
slice is built as a dev-only `ios-sim-ax` executable or as
`opencode-sim-native accessibility`.

Suggested crates: `objc2`, `block2`, `core-foundation`, `accessibility-sys`,
`serde`, `serde_json`, `tokio` (rt, net, io-util, sync, time), `clap`, `uuid`,
`thiserror`, `tracing`, `libc` (or `nix`), `sha2`, `png`, `parking_lot`.
`accessibility-sys` is only for host AX; it is not a dependency of the guest
tree path if the helper does not need host permissions.

### 4.2 FFI strategy

**Preferred: pure Rust through `objc2` + `block2`.**

- `sim-accessibility::sys::runtime` resolves the developer directory from
  `DEVELOPER_DIR` or `xcode-select -p`, then `dlopen`s:
  - `/System/Library/PrivateFrameworks/AccessibilityPlatformTranslation.framework`
  - `/Library/Developer/PrivateFrameworks/CoreSimulator.framework`
  - Xcode's `SharedFrameworks/XCTDaemonControl.framework` and
    `SharedFrameworks/XCUIAutomation.framework` (bootstrap only)
- Look up classes with `AnyClass::get(c"AXPTranslator")` after loading; never
  hard-link private frameworks in the build. A missing framework becomes a
  structured `frameworkUnavailable` error, not a loader crash.
- Call `AXPTranslator.sharedInstance`, set `bridgeTokenDelegate` to a retained
  Rust `AxpDispatcher` object, and keep the translator alive for the process.
- Implement `AxpDispatcher` with `objc2::define_class!` and
  `block2::RcBlock`:
  - `accessibilityTranslationDelegateBridgeCallbackWithToken:` returns an
    Objective-C block that takes `*mut AXPTranslatorRequest` and returns
    `*mut AXPTranslatorResponse`.
  - The block looks up the token in a `Mutex<HashMap<String, PendingRequest>>`,
    calls `SimDevice.sendAccessibilityRequestAsync:completionQueue:completionHandler:`
    on a dedicated serial dispatch queue, waits on a semaphore for at most 5 s,
    and returns the response or an empty response.
  - `accessibilityTranslationConvertPlatformFrameToSystem:withToken:` returns
    the rect unchanged; `accessibilityTranslationRootParentWithToken:` returns
    nil.
- Obtain `SimDevice`:
  - `SimServiceContext.sharedServiceContextForDeveloperDir:error:` (or
    `serviceContextForDeveloperDir:connectionType:error:` if available).
  - `defaultDeviceSetWithError:`.
  - Enumerate the device set's devices and match the UDID; cache the retained
    `SimDevice` for the process. Validate `state == booted` before each read.
  - If the class/method is unavailable, fail with `frameworkUnavailable` and
    let the TypeScript side fall back to AXe.
- Read attributes through `AXPMacPlatformElement`:
  - Prefer `accessibilityMultipleAttributes:` with a key list to reduce one-XPC-
    per-attribute cost. Fall back to individual accessors when batching returns
    nil or an unexpected type.
  - Convert `NSValue` rects, `NSArray` children, `NSNumber` booleans,
    `NSString` values, and `NSNull` into owned Rust values immediately.
  - Never store `AXPMacPlatformElement` or `AXPTranslationObject` beyond the
    request. The snapshot is plain Rust data.
- Catch Objective-C exceptions around every `msg_send!` that can throw
  (`objc2::exception::catch`) and map them to `internal`. Never unwind across
  the FFI boundary.
- Use an autorelease pool per request.

**Fallback: a narrow Objective-C shim.** If `define_class!` cannot express the
private protocol's block return type across an OS update, add
`shims/axp_delegate.m` compiled by `cc`. It exposes only:

```c
typedef void *(*opencode_ax_callback)(void *request, void *context);
void opencode_ax_install_delegate(void *translator, opencode_ax_callback cb, void *context);
```

The shim owns the ObjC block and delegate conformance; the Rust side owns the
response construction through a C callback. No Swift, no AXe code, no broad
surface.

**`AXUIElement` usage.** `accessibility-sys` wraps
`AXUIElementCreateApplication`, `AXUIElementCopyAttributeValue`, and
`AXIsProcessTrustedWithOptions`. Use it only for:
- a `doctor` permission report;
- optional host Simulator.app window geometry if the existing window/focus code
  needs it.

Do not walk `AXUIElement` to build the guest tree.

**Why not link FBSimulatorControl for AX?** FBSimulatorControl is MIT and already
used by the Swift helpers, but pulling its whole object model and Swift runtime
into a Rust AX helper adds a large dependency and still leaves the translator
bridge. The AX path needs only the three private frameworks and CoreSimulator.
The input path may continue to use the existing Swift sidecar in the first
slice.

### 4.3 Threading and lifetime

- One dedicated `ax-worker` OS thread owns the `AXPTranslator` singleton and the
  `SimDevice`. All translator callbacks and attribute reads run there.
- A separate Tokio runtime handles stdio/socket I/O, request routing, timeouts,
  and the input sidecar.
- The dispatcher's pending map is keyed by bridge token. A request gets a fresh
  token; the snapshot/ref table never stores tokens.
- `AXPTranslator` has one `bridgeTokenDelegate` slot. Use one helper process per
  simulator UDID; do not multiplex several simulators through one translator.
- The input sidecar (`ios-sim-hid`) is owned by the helper or by the TypeScript
  manager; it must be serialized with AX actions on the same device.
- Cancellation: mark the request cancelled, wake its semaphore, and return
  `interrupted`. If HID input has already begun, do not cancel halfway without a
  cleanup receipt; return `inputIncomplete` with `sentInput: true`.

### 4.4 Snapshot model

```rust
struct AxSnapshot {
    id: Uuid,                 // UUIDv7, usable as an ordering hint
    captured_at: Instant,
    expires_at: Instant,      // 60 s, matching AXe
    pid: i32,
    boot_id: String,
    display: DisplayContext,  // screen id/uuid, logical size, native pixels,
                              // scale, rotation, pose revision
    nodes: Vec<AxNode>,       // preorder, owned data
    elements: Vec<Element>,   // normalized, ref-addressed
    screen_hash: String,      // FNV-1a over normalized visible rows
    visible_fingerprint: String,
}

struct AxNode {
    ref_: String,             // "e12"
    parent: Option<usize>,
    children: Vec<usize>,
    role: Option<String>,
    subrole: Option<String>,
    role_description: Option<String>,
    type_: Option<String>,
    label: Option<String>,
    value: Option<String>,
    identifier: Option<String>,
    title: Option<String>,
    help: Option<String>,
    frame: Rect,              // logical points, rounded to 2 decimals
    enabled: bool,
    focused: bool,
    hidden: bool,
    custom_actions: Vec<String>,
    pid: i32,
    native_identity: Option<NativeIdentity>, // pid + objectID, diagnostics only
    display_id: Option<u32>,
    actions: Vec<Action>,
}
```

Rules:

- **Refs:** `e{index+1}` in preorder, exactly as AXe. Web refs are not emitted in
  the first slice. A ref is valid only with its snapshot ID.
- **Snapshot storage:** one current snapshot per device, plus one previous for
  diagnostics; LRU cap 2. A successful action with a replacement capture
  replaces the current snapshot. A plain describe replaces it.
- **Expiry:** 60 s. Reads/validation do not renew it. A `sinceHash` hit returns
  `unchanged: true` with the remaining TTL.
- **Validation:** before any action, read fresh minimal attributes and compare
  `visible_fingerprint`. Then resolve the ref by index and verify the node is
  the same target by `native_identity` if available, otherwise by
  `(role, label, value, identifier, parent path)`. If the tree changed, return
  `screenChanged` with a fresh capture. Never use a ref as a cached coordinate.
- **Ambiguity:** exact label/id selectors require exactly one visible, enabled
  match. Multiple → `targetAmbiguous`; none → `targetMissing`.
- **Actions:** `tap`, `longPress`, `doubleTap`, `swipeWithin`, `typeText`,
  `press` (explicit only). Derive actions conservatively from role and enabled
  state, mirroring AXe's `deriveActions`.
- **Focus:** an `AXFocused` TextField can be typed into. `type` with
  `focus: true` performs a guarded tap on the field, waits for focus, then types;
  stop if focus moves to a different field. The first slice can require an
  already-focused field.
- **Improvement over AXe:** include `snapshotStatus` and `lastAction` in the
  capture/response so the TypeScript layer never has to guess whether a
  replacement snapshot exists. Include `sentInput` on every error.

### 4.5 Coordinate spaces

Define one `DisplayContext` shape and use it everywhere:

```rust
struct DisplayContext {
    boot_id: String,
    screen_id: u32,
    screen_uuid: String,
    logical_width: f64,
    logical_height: f64,
    rotation_degrees: u16,   // 0/90/180/270
    native_pixel_width: f64,
    native_pixel_height: f64,
    scale: f64,
    pose_revision: String,
}
```

- Tool coordinates and AX frames are logical points in the current orientation.
- `simctl` screenshots are native pixels; validate `pixel = point × scale` and
  swap width/height for 90°/270°.
- AX point hit tests may need native panel coordinates. For 90°/270°, use the
  inverse transform from AXe's `FBAXPanelFrameTransform`:

  ```text
  rot90:  native (x, y) → logical (nativeHeight - y, x)
  rot270: native (x, y) → logical (y, nativeWidth - x)
  ```

  and the corresponding frame transform. Do not apply this to already-oriented
  windows.
- iPhone Duo: reject in the first slice with `unsupportedDevice` when more than
  one screen is present. AXe remains responsible for active-panel selection,
  inactive-panel window filtering, and hinge geometry.
- Switch controls: activation point is the right side (AXe uses
  `frame.x + frame.width - 52` for wide switches), not always the center.
  Otherwise use the rounded center.

### 4.6 Backend interface and migration

In TypeScript, keep `SimulatorManager`'s public methods and introduce:

```ts
interface AxBackend {
  status(): Promise<AxStatus>;
  describe(mode: "agent" | "tree"): Promise<AxDescribeResult>;
  tap(target: AxTapTarget): Promise<AxActionResult>;
  type(text: string, options?: AxTypeOptions): Promise<AxActionResult>;
  screenshot(path: string): Promise<AxScreenshot>;
  displays(): Promise<AxDisplay>;
  dispose(): void;
}
```

Two implementations:

- `RustAxBackend` — new `sim-protocol` client. It stores `snapshotID`, `context`, and
  `expiresAt` from every describe/action response. `tapTarget` uses the stored
  snapshot; a successful action updates it from the replacement capture.
- `AxeBackend` — wraps the existing `src/axe.ts` code. Keep it as the fallback
  and for unsupported capabilities.

Selection: `OPENCODE_IOS_AX_BACKEND=auto|rust|axe` (default `axe` until the slice
passes, then `auto`). `auto` calls `hello`; if the helper reports the required
capabilities and `RustAxBackend` is installed, use Rust; otherwise AXe. Fallback
is allowed only before input. After `sentInput: true`, never replay.

`manager.describe` should return a typed result, not a raw JSON string. The tool
layer can still `JSON.stringify` it, but the manager needs the capture object and
snapshot ID. This is the fix for the current one-level unwrap bug.

### 4.7 Build and packaging

`03-packaging-android.md` owns the final artifact, signing, notarization, and
version handshake. For this slice:

- Build the accessibility crates with
  `cargo build --release --manifest-path native/rust/Cargo.toml`.
- Either copy a dev-only `target/release/ios-sim-ax` to `bin/ios-sim-ax`, or
  expose `opencode-sim-native accessibility` once the multi-call binary exists.
- `codesign -f -s -` the development binary for local use.
- Keep the protocol/capability handshake identical to 03's `protocol: 1`; do not
  invent a second versioning scheme for the accessibility payloads.
- Do not build private frameworks. Load them at runtime; the build must succeed
  on a Mac without Xcode, with `doctor` reporting what is missing.
- The helper can be optional in package distribution: if `bin/ios-sim-ax` is
  absent or fails its handshake, use AXe. This keeps npm installs working.
- Vendor only MIT-licensed headers/source. Do not copy AXe GPL implementation
  into this MIT repository. IDBKit private headers are MIT and can be vendored
  with attribution; Apple private frameworks are not redistributed.

## 5. Wire protocol

`03-packaging-android.md` owns the shared `sim-protocol` JSONL envelope, `hello`,
protocol versioning, capability strings, exit codes, and the
`bin/opencode-sim-native` handshake. This section defines only the accessibility
ops and payloads. Do not add a second envelope.

### 5.1 Transports

Two modes, same messages:

1. **stdio (first slice):** the plugin spawns
   `opencode-sim-native accessibility serve --udid <udid> --stdio` (or the
   dev-only `ios-sim-ax serve --udid <udid> --stdio`). One JSON object per line
   on stdout; logs on stderr. This is the easiest to test and has no stale-socket
   lifecycle.
2. **Unix socket (shared/daemon):** the same command with `--socket`. Listen at:

   ```text
   $TMPDIR/opencode-ios-sim/ax-<uid>/<fnv1a(udid)>-v1.sock
   ```

   Create the directory with mode 0700, the socket with mode 0600, check
   `getpeereid` UID, and unlink only if the inode matches. Use `flock` to prevent
   two helpers for the same UDID. The socket lets a CLI or a second plugin
   session share the warm connection and snapshot table; stdio remains the
   fallback.

`--protocol-version` from 03 is a metadata query and must not touch
CoreSimulator. The long-lived helper also accepts an explicit `hello` first.

### 5.2 Framing and handshake

One JSON object per line. Fields shared with 03:

- `id` — request/response correlation (u64 or string).
- `op` — operation name.
- `protocol` — integer, currently `1`.
- `ok` — true on success, false on failure.
- `result` — success payload.
- `error` — `{code, message, retryable, sentInput, capture?, recovery?}`.
- `type`/`event` — server-initiated event lines.

Handshake:

```json
{"id":1,"op":"hello","protocol":1,"client":"opencode-ios-simulator/0.2.0","udid":"…"}
```

```json
{"id":1,"ok":true,"protocol":1,"minProtocol":1,"version":"0.2.0","udid":"…","bootId":"…","display":{…},"features":["accessibility.ax","accessibility.snapshot","accessibility.ref","accessibility.type","accessibility.screenshot"],"frameworks":{"axp":"ok","coreSimulator":"ok","bootstrap":"unavailable"}}
```

The helper validates the UDID and boot state before reporting ready. A failed
hello is a normal error; the client falls back to AXe. Capability strings are
additive and unknown ones are ignored, per 03. `accessibility.ax` is the base
feature; the others let the TypeScript client select a narrower fallback.

### 5.3 Ops

| `op` | Params | Result |
| --- | --- | --- |
| `hello` | protocol, client, udid | capabilities, versions, boot/display |
| `doctor` | — | framework/TCC/boot/bootstrap report |
| `ping` | — | `{pong:true}` |
| `accessibility.describe` | mode `agent` or `tree`, point?, expectedPid?, sinceHash?, rowOffset?, rowLimit?, includeWeb? | `{capture, tree?, snapshotStatus}` |
| `accessibility.readRef` | snapshotID, ref, field `label`, `value`, `id`, or `customActions`, offset?, limit? | `{text,totalLength,nextOffset,frame,actions}` |
| `accessibility.tap` | snapshotID?, ref?, label?, id?, value?, elementType?, point?, hold?, count?, touches?, tapStyle?, expectedPid? | `{action, capture?, snapshotStatus, sentInput}` |
| `accessibility.type` | text, snapshotID?, ref?, focus?, layout?, expectedPid? | `{action, capture?, sentInput}` |
| `accessibility.swipe` | snapshotID?, ref?, point?, start/end?, direction?, duration? | `{action, capture?, sentInput}` |
| `accessibility.key` | keycode, snapshotID?, ref? | `{action, sentInput}` |
| `accessibility.keyCombo` | modifiers[], keycode, snapshotID?, ref? | `{action, sentInput}` |
| `accessibility.button` | button, duration? | `{action, sentInput}` |
| `accessibility.rotate` | direction | `{display, sentInput}` (or `unsupported`) |
| `accessibility.screenshot` | path?, embed?, screenID?, screenUUID? | `{path,pixelWidth,pixelHeight,sha256}` |
| `accessibility.watch` | intervalMs?, includeRows?, sinceHash? | `{subscriptionID}` then events |
| `accessibility.cancel` | id | `{cancelled}` |
| `accessibility.shutdown` | — | `{ok}` |

Method semantics:

- `accessibility.describe` agent mode returns an AXe-compatible capture:
  `snapshotID`, `expiresInSeconds`, `pid`, `rows`, `screen`,
  `screenHash`, `count`, `targets`, `scroll`, `text`, `truncated`,
  `nextRowOffset`, `context`. The plugin can keep its existing rendering.
- `accessibility.describe` tree mode returns the legacy nested tree in `tree`
  and, for convenience, a `capture` if agent data was also requested.
- `accessibility.tap` with `ref` requires `snapshotID`; with `label`/`id` it
  performs a fresh exact match. With `point` it requires a current snapshot in
  agent mode; a plain coordinate tap may omit it for parity with the existing
  tool.
- `accessibility.type` accepts the text as a JSON string, so it does not need
  stdin and can share the warm connection. `focus: true` is allowed only with
  `ref`.
- `accessibility.screenshot` writes to `path` and returns metadata. If
  `embed: true`, add `pngBase64` only when the encoded size is below a configured
  limit (for example 8 MiB); otherwise return `responseTooLarge`.
- `accessibility.watch` is optional for the first slice. It polls a minimal
  read, compares `screenHash`/`visibleFingerprint`, and emits a snapshot event
  only on change.

### 5.4 Errors

Use 03's structured error object:

```json
{
  "id": 7,
  "ok": false,
  "error": {
    "code": "screenChanged",
    "message": "The screen changed after this snapshot was taken, so nothing was sent.",
    "retryable": true,
    "sentInput": false,
    "capture": { "snapshotID": "…", "rows": ["…"] },
    "recovery": "actFromCapture"
  }
}
```

Codes (align with AXe where possible):

| Code | Meaning | Retry? | Input sent? |
| --- | --- | --- | --- |
| `helperUnavailable` | binary missing/failed handshake | yes, via AXe | no |
| `protocolError` | malformed request/version | no | no |
| `frameworkUnavailable` | private framework/class/selector missing | fallback AXe | no |
| `simulatorNotBooted` | UDID missing or not booted | after boot | no |
| `accessibilityNotReady` | translator/bridge not ready; bootstrap failed | maybe | no |
| `accessibilityNotAuthorized` | TCC/host permission (future host AX) | user action | no |
| `treeUnavailable` | empty/incomplete tree | maybe | no |
| `observationFailed` | couldn't read frontmost app | maybe | no |
| `snapshotMissing` | ID unknown/replaced | new describe | no |
| `snapshotExpired` | older than 60 s | new describe | no |
| `screenChanged` | fingerprint/context mismatch | from fresh capture | no |
| `targetMissing` | selector/ref found nothing | new describe | no |
| `targetAmbiguous` | multiple matches | narrow selector | no |
| `targetCovered` | hit test finds another element | scroll/close | no |
| `unsupportedAction` | ref doesn't advertise action | choose another | no |
| `unsupportedDevice` | Duo/web/physical in v1 | fallback AXe | no |
| `busy` | another action owns the device | wait | no |
| `timeout` | operation deadline | maybe | maybe |
| `inputFailed` | HID delivery failed | no automatic retry | maybe |
| `inputIncomplete` | input started but cleanup/response unclear | no replay | yes/unknown |
| `responseTooLarge` | tree/screenshot exceeds limit | page/omit embed | maybe |
| `internal` | bug/exception | report | unknown |

Per 03, fallback to the legacy backend is allowed for `unsupported_op`,
`unsupported_feature`, `not_implemented`, `helperUnavailable`,
`frameworkUnavailable`, and `unsupportedDevice`. Do not fallback for a user
error such as `targetAmbiguous`, and never fallback after `sentInput: true`.

Every error includes `sentInput` (false by default) and, when a capture is
available, the fresh `capture`. That is what lets the agent replan without
another `describe`.

### 5.5 Events and streaming changes

`accessibility.watch` returns a subscription and emits server lines:

```json
{"type":"event","event":"accessibility.snapshot.changed","subscriptionID":"…","seq":42,"snapshotID":"…","screenHash":"…","pid":123,"screen":[1,402,874,0],"changed":true}
```

- `accessibility.snapshot.changed` — new screen hash; include rows only if
  `includeRows` was requested.
- `accessibility.snapshot.invalidated` — app/display/boot change or helper
  shutdown.
- `accessibility.log` — structured log line (debug).
- Coalesce events: bounded queue of 32; drop oldest and add `droppedEvents` to
  the next event. Never block input on a slow subscriber.
- `seq` is monotonic per helper. Snapshot IDs remain the authority; events are
  hints, not action authorization.

### 5.6 Connection lifecycle and security

- Spawn on first use, after `attach` and UDID selection. One helper per UDID.
- Handshake timeout 3 s (03's metadata budget); normal op timeout 8 s, with
  operation-specific values for describe, type, and screenshot.
- Heartbeat every 10 s (`ping`); idle shutdown after 60 s with no clients
  (socket mode) or on stdin close (stdio).
- `SIGTERM`/`SIGINT`: stop accepting, cancel reads, release held HID contacts,
  unlink only the socket inode it owns.
- Client crash: helper detects EOF, cancels in-flight work if no input was sent,
  and exits. If input was sent, it logs `inputIncomplete` and refuses to replay.
- Exit codes follow 03: 0 clean stop, 2 usage, 3 protocol mismatch, 4 unsupported
  platform/feature, 5 initialization failed, 75 temporary failure.
- Security:
  - Never execute shell commands from protocol fields.
  - Validate screenshot paths against an allowlist (plugin temp dir, Desktop
    save dir) and create parent directories only within that allowlist.
  - Max control message 16 MiB; max tree depth 64; max nodes 4096; max text
    64 KiB; max screenshot 64 MiB.
  - Socket directory 0700, socket 0600, peer UID check, `flock` singleton.
  - No network listener; Unix socket only.

## 6. First vertical slice

### 6.1 Scope

One booted iPhone simulator, portrait, one screen, no web content, no Duo, no
physical device. The slice proves the hard part: native guest tree reading,
snapshot/ref semantics, and a reference tap that actually changes the UI.

In scope:

- `ios-sim-ax doctor --udid <udid>`
- `ios-sim-ax describe --udid <udid> --mode tree`
- `ios-sim-ax describe --udid <udid> --mode agent`
- `ios-sim-ax tap --udid <udid> --snapshot-id <id> --ref eN`
- `ios-sim-ax tap --udid <udid> --label "Settings"`
- `ios-sim-ax type --udid <udid> --text "general"` (US ASCII)
- `ios-sim-ax screenshot --udid <udid> --output <path>`
- A `serve --stdio` mode speaking `sim-protocol` for the TypeScript client.

Out of scope: Duo, web, sliders, gestures, semantic press, non-US layouts,
physical devices, live watch events, screenshot embedding, and a production
daemon.

### 6.2 Implementation sequence

1. **Skeleton and protocol.** Create the workspace, `sim-protocol` JSONL
   framing, `hello`, `doctor`, and a fake backend. Unit-test parsing and error
   mapping.
2. **Private AX probe.** `sim-accessibility::sys`: `dlopen`
   AccessibilityPlatformTranslation
   and CoreSimulator, get `AXPTranslator.sharedInstance`, get `SimDevice` for the
   UDID, call `sendAccessibilityRequestAsync` with a trivial request. Prove the
   callback returns a response. If this fails, stop and keep AXe.
3. **Tree read.** Implement `frontmostApplication` + `macPlatformElement` +
   recursive attribute read with a 5 s per-request timeout, 4096-node/64-depth
   cap, and owned DTO conversion. Emit the legacy tree shape.
4. **Snapshot and agent rows.** Normalize roles/actions, assign `eN` refs,
   compute `screenHash`, store snapshot, emit AXe-compatible capture. Add
   `sinceHash` and expiry.
5. **Ref tap.** Resolve ref, validate fresh fingerprint and activation point,
   send touch via the existing `bin/ios-sim-hid` sidecar (spawn once; JSON lines
   with request IDs). Return `action` plus replacement capture. Verify on Home
   → Settings. A small input trait isolates this call so the `sim-hid` Rust
   replacement from `01-hid-video.md` can drop in without changing the
   accessibility protocol.
6. **Label tap.** Fresh exact match over the normalized tree; ambiguity and
   missing errors; same touch path.
7. **Type.** US ASCII mapping to HID keycodes/modifiers; send key down/up through
   the sidecar. First version types into the current focus; add `focus: true`
   after the slice passes. Non-ASCII returns `unsupportedText` and the TypeScript
   side falls back to AXe.
8. **Screenshot.** `simctl io <udid> screenshot --type=png --mask=black <path>`;
   validate PNG signature and dimensions; return path/metadata.
9. **Wire the TypeScript client behind a flag.** Add `RustAxBackend` and keep
   `AxeBackend`. Fix the capture unwrap and snapshot storage in the Rust client
   only; do not change the tool schema.

### 6.3 Test strategy

**Unit tests (no simulator):**

- `sim-protocol` framing, IDs, cancellation, error mapping, `sentInput`
  propagation.
- Snapshot expiry, replacement, LRU, `sinceHash`.
- Preorder ref assignment, role/action derivation, display-text pipe
  replacement, frame rounding.
- Selector exact/ambiguous/missing; stale ref by index and identity.
- Coordinate transform for 0/90/180/270 and scale; switch activation point.
- Fake backend: tap ref two times with a replacement capture; second tap must use
  the new snapshot, not the old one.

**Live tests (macOS, ignored by default):**

- Gate on `IOS_SIM_AX_UDID`. Set up with an existing booted simulator or create
  one:

  ```sh
  UDID=$(xcrun simctl create "AX Rust Test" \
    com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro \
    com.apple.CoreSimulator.SimRuntime.iOS-27-2)
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b
  OPENCODE_SIM_UDID="$UDID" cargo test -p sim-accessibility --test live -- --ignored
  ```

- `doctor` returns `axp: ok`, `coreSimulator: ok`, booted state.
- Tree read returns non-empty, contains a known Home/Settings label.
- Agent capture has a `snapshotID`, rows, `screen`, `screenHash`; two captures
  of an unchanged screen have the same `screenHash`; refs are valid for 60 s.
- Ref tap: describe Home, tap the Settings row, then verify the Settings app is
  frontmost (bundle/PID or a Settings-only label).
- Label tap: exact `Settings` works; a bogus label returns `targetMissing`; two
  matching labels return `targetAmbiguous`.
- Type: open Settings search, type `general`, verify the search text appears in
  the AX tree or a screenshot.
- Screenshot: valid PNG, dimensions match `xcrun simctl io`/AXe, `sha256`
  stable for an unchanged screen except status-bar clock.
- Error cases: expired snapshot returns `snapshotExpired` and `sentInput:false`;
  a changed screen returns `screenChanged` with a fresh capture.

**Comparison with AXe:**

Write a `compare-axe` harness that runs both backends against the same simulator
state, sequentially, and normalizes volatile data:

- Remove `snapshotID`, `expiresInSeconds`, `seq`, timestamps, status-bar text.
- Compare tree nodes by path: role/type, label, identifier, value, enabled,
  frame within 0.5 pt. Allow a small count difference for transient system rows;
  fail on missing known control labels.
- Compare agent rows as semantic tuples `(role,label,value,id,actions)` rather
  than ref strings; refs may differ if traversal differs.
- For taps, reset to a known screen between backends (relaunch app or press
  Home), perform the same target tap, and compare the resulting frontmost
  PID/bundle and a cropped screenshot hash.
- For type, use the same field and text, then compare the field value from the
  AX tree.
- For screenshots, compare dimensions exactly and a perceptual hash of the
  region below the status bar; the clock and animations make exact pixel
  equality unreliable.

**Acceptance for the slice:**

- 20/20 tree reads succeed on a warm simulator; no crashes or stuck sessions.
- 10/10 ref taps and 10/10 label taps reach the expected screen.
- 5/5 type runs produce the expected field text.
- 5/5 screenshots are valid PNGs with correct dimensions.
- AXe/Rust semantic tree diff is empty for the known control set on Home and
  Settings (volatile system rows excluded).
- No regression in the existing TypeScript tests.

## 7. Risks and mitigations

| Risk | Why it is hard | Mitigation |
| --- | --- | --- |
| Private framework ABI drift | `AXPTranslator`, `AXPTranslatorRequest`, `AXPMacPlatformElement`, and `SimDevice` selectors are undocumented and can change across macOS/Xcode | Load with `dlopen`; check classes/selectors with `respondsToSelector`; `doctor` reports exact missing capability; fallback to AXe; pin/test Xcode 26 and 27 |
| iOS 27 bootstrap | XCUIAutomation remote session + `loadAccessibilityWithTimeout` is fragile; observed “Timed out creating the simulator remote automation session” | Direct read first; bootstrap only on empty/`noTranslationObject`; 5 s budget; one retry; explicit `accessibilityNotReady`; fallback AXe |
| SpringBoard/testmanagerd recovery | Restarting `com.apple.CoreSimulator.bridge` or `testmanagerd` can disrupt input and other clients | Never do it silently during an action; expose `doctor --recover`; refuse if input may be in flight |
| TCC / permissions | Guest AX generally avoids macOS Accessibility TCC, but host `AXUIElement` and physical devices do not; automation sessions can require guest developer/automation state | Keep guest AX path free of `AXUIElement`; probe host trust only for host features; clear `accessibilityNotAuthorized`; document manual grants |
| Ref staleness / TOCTOU | A ref can name the right index but a different node after layout changes; validation and input are separate OS operations | Snapshot fingerprint + native identity; fresh read immediately before input; point hit test; return fresh capture; never coordinate-fallback; never replay after `sentInput` |
| Performance | One AX attribute is one XPC round-trip; naive reads can take seconds; AXe one-shot cold startup measured ~1.8 s on this Mac, warm ~0.3–0.5 s | Long-lived helper; batched `accessibilityMultipleAttributes`; minimal keys for selectors; 4096/64 caps; snapshot cache; paging; measure p50/p95 |
| Code signing / distribution | Loading private/Xcode frameworks under hardened runtime/library validation can fail; universal binary and notarization add work | Ad-hoc sign locally like `build-hid.mjs`; `com.apple.security.cs.disable-library-validation` only if distributing a hardened helper; test Gatekeeper; allow AXe fallback if helper cannot load |
| Licensing | AXe is GPL-3.0; the plugin is MIT; IDBKit is MIT; Apple frameworks are not redistributable | Clean-room implementation from private headers/behavior; do not copy AXe source; vendor only MIT headers with attribution; legal review before shipping |
| Hidden AXe dependency | The Swift HID/stream helpers link FBSimulatorControl frameworks resolved from the AXe Homebrew install (`hid.ts:20-37`, `build-hid.mjs:13-43`) | First slice may keep that for HID; to remove AXe fully, vendor/build MIT FBSimulatorControl or implement HID in Rust; make the dependency explicit in `doctor` |
| Duo/web/physical scope | Multi-display transforms, web-process controls, and physical trust are large separate projects | Reject with `unsupportedDevice` in v1; route those capabilities to AXe; design the protocol so they can be added later |
| Multiple sessions / devices | `AXPTranslator` has one delegate slot; two helpers for one UDID would fight over input/snapshots | One helper per UDID; socket singleton with `flock`; serialize actions; a session registry can share the client |

## 8. What must remain AXe/simctl-based in the first iteration

Keep these because they are either outside the accessibility slice or carry
disproportionate private-API risk:

| Capability | Keep using | Why |
| --- | --- | --- |
| Device lifecycle: create, boot, shutdown, erase, delete, rename | `simctl` | Stable public CLI; no reason to reimplement |
| Install, launch, terminate, open URL | `simctl` | Stable; existing code already uses it |
| Logs, crash reports, clipboard, appearance, status bar | `simctl` | Stable public surfaces |
| Screenshots on Duo / non-standard displays | `simctl io` / AXe | Active-panel selection and multi-display geometry are out of v1 |
| Video recording | `axe record-video` | Separate media pipeline; not needed for AX |
| Web content (`--web`, `wN` refs) | AXe | Requires hosted web-process controls and extra point reads |
| Sliders, semantic press, drag/draw/pinch/gestures | AXe | Large action-validation surface; risk of changing app state |
| Advanced agent selectors (regex, contains, frame, batch) | AXe | Not required by the current tool schema; add after ref parity |
| iPhone Duo multi-display and hinge | AXe + existing Duo helpers | Private panel catalogs, frame transforms, and lit-screen behavior |
| Physical devices | AXe | Trust/pairing/DTX path is separate from simulator bridge |
| Non-US keyboard layouts and `--focus` typing | AXe | `TypingLayout` and guest keyboard settings are complex; first slice uses US ASCII |
| Coordinate taps, swipes, buttons, keys, rotate | Existing `bin/ios-sim-hid` | Already native and working; no need to replace in the AX slice |
| Fallback for any private-API failure | AXe | Preserves user workflows while the Rust helper matures |

Why this split: the first slice proves the highest-value, highest-risk new
capability (guest tree + refs) without also replacing input, media, multi-display,
and web. The TypeScript tool API stays stable; users see no change when the Rust
backend is unavailable.

## 9. Open decisions

1. **Daemon vs per-session helper.** Recommendation: one socket helper per UDID,
   with stdio as the test/embedded mode. This shares snapshots across tool calls
   and sessions, but requires careful input ownership.
2. **Pure `objc2` delegate vs narrow ObjC shim.** Prototype pure Rust first; keep
   the shim behind a feature flag. The shim is acceptable if it is C-only and
   small.
3. **How much of FBSimulatorControl to keep.** First slice uses the existing
   Swift HID sidecar. To remove AXe entirely, decide between vendoring MIT
   FBSimulatorControl or writing a Rust HID layer over CoreSimulator/SimulatorKit.
4. **Snapshot lifetime.** Match AXe's 60 s for compatibility. If agent loops are
   slower, consider 120 s, but never renew on read; make it a capability field.
5. **License posture.** Clean-room MIT implementation is the goal. Any code
   derived from AXe's GPL implementation must live in a separate GPL helper, not
   in this MIT repository.

## Implementation notes (2026-12-07)

- **`clientType = 2` is required.** The first implementation omitted it and
  received only a small direct projection (13 Home rows). AXe sets it on every
  non-point `AXPTranslatorRequest`; with it, the guest tree matches AXe exactly:
  243/243 Home nodes and 136/136 General nodes, with only `AXLabel` null-versus-
  empty differences on General.
- **Cold boot is slow.** The first `describe` after boot can take 15–35 s while
  Accessibility initializes; later captures take ~2 s. The helper waits for a
  15 s boot age and retries the bootstrap for up to 24 s. The TypeScript client
  allows 60 s for the first handshake and 90 s for a describe.
- **Replacement captures are bounded.** A tap on an app that is still launching
  may not produce a stable tree. The helper now caps the whole settle loop at
  15 s and reports `snapshotStatus:"stale"` rather than blocking for minutes.
  The first implementation retried 25 times without a wall-clock deadline and
  could take >200 s.
- **TypeScript canary.** `src/rust-ax.ts` is a long-lived `serve --stdio`
  client with request IDs and structured errors. `IOS_SIM_AX_BIN` selects it;
  AXe stays the default and fallback. Ref taps use the Rust snapshot only when
  that backend produced it; label taps, typing, and describe can fall back to
  AXe only when no input was sent.
- **Live manager test.** The real `SimulatorManager` attached to a throwaway
  iPhone 17 Pro, described Home through the Rust backend, and tapped the
  Settings ref successfully in 51.65 s including the cold bootstrap.

## References

Plugin:

- `src/axe.ts` — CLI wrappers, JSON unwrap, serve lifecycle.
- `src/manager.ts` — attach/serve lifecycle, describe/tap/type/screenshot routing.
- `src/tool.ts` — tool schema and action dispatch.
- `src/read-screen.ts` — stabilized read and volatile comparison.
- `src/hid.ts`, `src/keys.ts` — existing native HID sidecar and key map.
- `scripts/build-hid.mjs` — how native helpers find AXe's frameworks.

AXe v2.1.1 (upstream source used for behavior, not copied):

- `Sources/AXe/Commands/DescribeUI.swift`, `Tap.swift`, `Type.swift`,
  `Screenshot.swift`, `Rotate.swift`, `KeyCombo.swift`, `Serve.swift`.
- `Sources/AXe/Utilities/AccessibilityFetcher.swift`,
  `CLIOutput.swift`, `AgentModeProtocol.swift`, `AgentModeSnapshot+Capture.swift`,
  `SelectedHIDBroker.swift`, `HIDBroker.swift`.
- `Sources/AXeCore/RuntimeSnapshot.swift`.
- `Packages/IDBKit/FBSimulatorControl/Commands/FBSimulatorAccessibilityCommands.swift`,
  `FBAXTranslationDispatcher.swift`, `FBAXPlatformElement.swift`,
  `FBSimulatorAccessibilitySerializer.swift`, `FBAXInactivePanelWindowFilter.swift`.
- `Packages/IDBKit/FBSimulatorControl/Utility/FBSimulatorControlFrameworkLoader.m`.
- `Packages/IDBKit/FBControlCore/Utility/FBWeakFramework+ApplePrivateFrameworks.swift`.
- `Packages/IDBKit/PrivateHeaders/AccessibilityPlatformTranslation/*.h`.
- `Packages/IDBKit/PrivateHeaders/CoreSimulator/SimDevice.h`.
