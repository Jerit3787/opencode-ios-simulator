# Android H.264 video mirroring — design

Date: 2026-11-23
Status: implemented (2026-11-23)

## Intent and why

The Android pane currently mirrors the emulator with change-driven PNG frames from
the emulator's gRPC `streamScreenshot` call. The emulator encodes every frame as
PNG, which is CPU-heavy: measured on `planner_phone`, a swipe runs at about 7 fps
at 540 px, 10 fps at 360 px, and 2 fps at 1080 px. The pane already has a mature
H.264 path for iOS: the native helper emits whole-NAL frames, the local stream
serves them, and `H264CanvasPlayer` decodes with WebCodecs.

The goal is to give Android the same smooth motion by using H.264, with two
video backends for redundancy and the current PNG path as the final fallback.

## Goals

- Smooth Android mirroring (target 30–60 fps during motion at 540 px) without
  changing touch, typing, screenshots, or the agent tool.
- No new user-installed dependency on the Mac.
- Automatic fallback: scrcpy H.264 → screenrecord H.264 → current PNG stream.
- Keep one attached device, one pane, and the existing settings/lifecycle.
- Keep the scrcpy token/localhost security model: the video server only listens
  on loopback behind the existing token-gated stream.

## Non-goals

- Audio, clipboard sync, scrcpy's control protocol, physical devices, rotation
  buttons, screen recording, or multi-device mirroring.
- Replacing the PNG screenshot/tool path; screenshots stay gRPC PNG.
- Supporting every scrcpy release. The vendored server is pinned to 4.0.

## Constraints

- macOS host and Android emulators only, as before.
- The scrcpy client and server versions must match exactly. The protocol is
  internal and changes between releases.
- The official `scrcpy-server-v4.0` asset is ~732 KB and Apache-2.0 licensed.
- `screenrecord` stops after at most 180 seconds; a fallback must restart it.
- `raw_stream=true` removes frame boundaries, so the scrcpy path keeps frame
  metadata (`send_frame_meta=true`) instead of using raw mode.
- The existing PNG stream class adds a 4-byte length prefix per payload. Both
  H.264 backends fit that framing because the renderer already has
  `FramedReader` and `AnnexBParser`.

## Approaches considered

1. **scrcpy H.264 only.** Best sustained frame rate and a mature encoder, but a
   single failure mode and a vendored binary that may not start on every AVD.
   Rejected as the only backend.
2. **screenrecord H.264 only.** No extra binary, but a 180-second limit,
   possible encoder/quality differences, and no sustained 60 fps guarantee.
   Rejected as the only backend.
3. **scrcpy primary, screenrecord secondary, PNG final fallback.** Chosen. It
   gives the best path when scrcpy works, a no-binary path when it does not, and
   the known-reliable PNG path last.

## Architecture

```text
AndroidRuntime
  ├─ scrcpy.ts       vendored server → adb forward → H.264 packets
  ├─ screenrecord.ts adb exec-out screenrecord → Annex B NALs
  ├─ png (today)     gRPC streamScreenshot → PNG
  └─ video.ts        backend order, first-frame detection, fallback
        │ length-prefixed payloads
        ▼
  AndroidFrameStream (token-gated localhost HTTP)
        │
        ├─ H.264 → H264CanvasPlayer (WebCodecs)
        └─ PNG   → PngFrameReader + createImageBitmap
```

### Vendored scrcpy server

- Add `vendor/scrcpy/scrcpy-server-v4.0` from the official release and
  `vendor/scrcpy/LICENSE` (Apache-2.0). Add `vendor` to the package `files`.
- Resolve it relative to `import.meta.url`; do not download at runtime.
- On each attach, push it to `/data/local/tmp/scrcpy-server.jar`. The server is
  started with `cleanup=true`, so the push is repeated after a clean stop.

### scrcpy lifecycle

1. Generate a random 31-bit `scid` and pick a free loopback TCP port.
2. `adb push <vendor server> /data/local/tmp/scrcpy-server.jar`.
3. `adb forward tcp:<port> localabstract:scrcpy_<scid>`.
4. Spawn:
   ```text
   adb -s <serial> shell CLASSPATH=/data/local/tmp/scrcpy-server.jar \
     app_process / com.genymobile.scrcpy.Server 4.0 \
     scid=<hex> log_level=error audio=false control=false cleanup=true \
     tunnel_forward=true send_device_meta=false send_dummy_byte=false \
     max_size=<long-side> video_bit_rate=<bps> max_fps=60
   ```
5. Connect to `127.0.0.1:<port>` with retries for up to 8 seconds.
6. Read the stream metadata:
   - `u32` codec id; require `h264` (`0x68323634`).
   - 12-byte packets. If the first bit is set it is a session packet; read
     width/height and ignore it for rendering.
   - Otherwise it is a media packet: bit 62 is the config flag, bit 61 is the
     key-frame flag, the low 61 bits are PTS, and bytes 8–11 are the payload
     size. Read the payload and emit it as one whole access unit.
7. On stop: close the socket, kill the adb child, run
   `adb forward --remove tcp:<port>`, and let `cleanup=true` remove the jar.

A new pane HTTP client after zero clients must trigger a source restart so the
client receives SPS/PPS and an IDR. A source restart is cheaper and more robust
than caching every frame since the last keyframe.

### screenrecord fallback

```text
adb -s <serial> exec-out screenrecord --output-format=h264 \
  --size <width>x<height> --bit-rate <bps> --time-limit 170 -
```

- Incrementally split Annex B start codes into NAL units and forward each NAL
  as a length-prefixed frame. The existing `AnnexBParser` groups SPS/PPS with
  the next slice.
- `screenrecord` exits after 170 seconds; restart it automatically. Stop the
  adb child on detach.
- Split Annex B into access units, not bare NALs: buffer parameter-set/SEI/AUD
  NALs and start a new unit when a slice has `first_mb_in_slice == 0`. This
  keeps multi-slice frames together. The scrcpy path does not need this because
  its frame metadata already marks access units.
- If it exits with a non-zero status or produces no frame within 8 seconds,
  count a consecutive failure and fall back to PNG after three consecutive
  failures. A session that stays live for 10 seconds resets the counter.

### Streaming and pane

- `AndroidFrameStream` stays the single loopback fan-out server. It remains
  payload-agnostic (length-prefixed bytes) and keeps the token gate/CORS.
- Add `AndroidStreamKind = "scrcpy" | "screenrecord" | "png"` to `AndroidState`
  and `AndroidStatusSchema` as `android.video`.
- The pane picks its renderer from `android.video`:
  - `scrcpy` / `screenrecord`: a new `AndroidVideoStream` around
    `H264CanvasPlayer`, with `data-painted` retention and a retry on decoder
    error. Do not use the iOS `<video>` fMP4 fallback.
  - `png`: the existing `AndroidStream` canvas.
- `attach` publishes the frame-server `streamUrl` as soon as the loopback
  server is listening; it does not wait for a first frame. The pane shows its
  connecting state until `H264CanvasPlayer` paints. Backend fallback happens
  asynchronously and publishes a new `streamUrl` plus `android.video` when it
  switches.
- On an H.264 URL change the player restarts in place and keeps the last
  canvas frame. When the backend kind changes between H.264 and PNG, the
  renderer changes and the pane resets `androidPainted` so the new renderer
  starts clean.
- The placeholder stays hidden after the first painted frame. Busy/input
  overlays are unchanged.
- If WebCodecs is unavailable, or the H.264 player reports three decoder
  errors, the pane calls a new `setVideo({ kind: "png" })` RPC. The manager
  stops the video source, starts the PNG stream, and updates `android.video`.
  This is the only client-to-server video fallback; source failures are still
  handled server-side.

### Fallback rules

For each attach:

1. Try scrcpy if the vendored server exists.
2. If push/forward/spawn fails, the socket cannot connect within 8 seconds, or
   no frame arrives within 8 seconds, stop it and try screenrecord.
3. If screenrecord fails three times, dispose it and start the existing PNG
   gRPC stream.
4. If scrcpy dies after being live, restart it once. A second failure moves to
   screenrecord.

The first frame is confirmed by the frame source, not by the pane, so a backend
that silently produces nothing is detected server-side. `attach` does not block
on that confirmation: it returns once the loopback server is listening, and a
`changed` event publishes the fallback backend and URL when one is chosen. The
PNG backend has no first-frame gate because a static screen can legitimately
produce no frame.

After an H.264 source has been live, a five-second stretch with no scrcpy frame
counts as a dead source (scrcpy repeats the previous frame, so a healthy static
screen still produces traffic). It gets one restart; a second post-live failure
moves to the next backend. Planned restarts caused by pane reconnect, width, or
bitrate changes reset the watchdog and do not consume the restart budget.
Screenrecord has no no-frame watchdog; its process exit and the three-failure
budget handle failure.

### Settings

- `androidWidth` keeps its existing values and meaning.
- The existing `bitrate` setting is used for Android video too (the iOS range
  already matches 2–12 Mbps). Add a "Video bitrate" row to the Android section
  bound to the same setting; changing either section updates both.
- A width or bitrate change while an H.264 source is live restarts that source
  and increments the stream epoch. PNG ignores bitrate, so a bitrate-only
  change does not restart the PNG stream.
- scrcpy computes `max_size` from the target dimensions: the long side after
  scaling the display to `androidWidth`.
- screenrecord uses the scaled width × height and the same bitrate.

### Agent tool and screenshots

- `android_emulator` is unchanged. `status` also reports the active video
  backend for debugging.
- Screenshots remain a gRPC `getScreenshot` PNG; they do not depend on the
  video stream.

## Security and licensing

- The scrcpy server is the official 4.0 release, vendored with its Apache-2.0
  license and a recorded SHA-256 in the progress ledger.
- The server runs only through adb on the emulator and is removed on stop.
- The loopback video stream keeps the random token, `127.0.0.1` binding, and
  the existing CORS policy.
- No audio, control, or clipboard permissions are requested from scrcpy.

## Testing

Unit tests:

- scrcpy metadata parser: codec id, session packet, config packet, key frame,
  delta frame, truncated header/payload.
- scrcpy launch args: version 4.0, `tunnel_forward`, no audio/control, correct
  `max_size` and bitrate, no raw mode.
- Annex B splitter: start codes across chunks, multiple NALs per chunk.
- screenrecord args/restart and 170-second recycle.
- fallback order with fake sources: scrcpy success, scrcpy failure →
  screenrecord, screenrecord failure → PNG, post-live scrcpy death.
- manager state: `android.video`, stream epoch changes, first-frame gating.
- panel renderer selection for both H.264 and PNG.
- RPC schema accepts the new status field.
- `setVideo({ kind: "png" })` stops the video source, starts PNG, and updates
  state; the pane calls it when WebCodecs is unavailable or after three decode
  errors.
- In-place player restart on an H.264 URL change keeps the last frame; a
  backend-kind change resets the painted state.
- screenrecord access-unit grouping: two slices in one frame emit one frame;
  two frames emit two.
- a 10-second live screenrecord session resets its consecutive-failure count.

Real-device verification on `planner_phone`:

- scrcpy attach; captured frame; tap/swipe; measured fps during a swipe.
- simulate missing scrcpy server → screenrecord path.
- simulate both video servers failing → PNG path.
- width change triggers a new video stream.
- detach leaves the emulator running; reattach works; shutdown stops it.
- pane reconnect after closing/reopening the pane shows a fresh keyframe.

Performance target: at least 30 fps during a 1.2-second swipe at 540 px with
scrcpy, and visibly better motion than the current ~7 fps PNG path.

## Risks

- **Protocol pinning:** scrcpy 4.0 may be replaced later; the parser is tied to
  the 4.0 packet layout and the vendored server must be upgraded together.
- **Emulator encoders:** some AVDs may lack a usable H.264 encoder. The
  screenrecord and PNG fallbacks cover that case.
- **Access units:** scrcpy frame metadata gives explicit packets; screenrecord
  uses Annex B and may split multi-slice frames. The fallback remains usable,
  and the PNG path is still last.
- **Pane reconnect:** a new HTTP client needs SPS/PPS and an IDR; restarting
  the source forces both.
- **Snapshot state:** quick-boot restores the previous guest state; the design
  leaves quick boot enabled, as already implemented.
- **Binary size:** the vendored server adds ~732 KB to the plugin.

## Builder-check resolutions

The fresh-context builder check raised six gaps; these are the settled answers:

1. `attach` does not wait for a first frame. The loopback server publishes its
   URL after `listen`; fallback is asynchronous and notified. PNG has no
   first-frame gate.
2. A shared bitrate change restarts a live H.264 source, just like a width
   change; PNG ignores bitrate.
3. Decoder failure is handled by a `setVideo({ kind: "png" })` RPC from the
   pane, used when WebCodecs is unavailable or after three decoder errors.
4. "Dies" includes process exit, socket close, and five seconds with no scrcpy
   frame after live. One restart; planned restarts do not count.
5. H.264 URL changes restart the player in place and keep the last frame; a
   backend-kind change resets the painted overlay.
6. screenrecord groups NALs into access units using `first_mb_in_slice == 0`;
   the three-failure budget is consecutive and resets after 10 live seconds.

## What the builder owns

- Module names and file boundaries inside `src/android/video/`.
- Exact retry counts beyond the stated first-frame and three-failure rules.
- Whether the pane shows a small backend badge.
- Test fixtures for fake scrcpy packets and fake screenrecord output.

## Implementation note (2026-11-23)

- The vendored server is scrcpy 4.0. Its abstract socket name is `scrcpy_%08x`, so the scid is padded to eight hex digits.
- An adb forward can accept a TCP connection before the device-side server has bound its abstract socket. The client retries connect + codec until the 8 s deadline instead of treating the first early close as fatal.
- A static screen produced no scrcpy frames for 14.5 s on `planner_phone` despite `KEY_REPEAT_PREVIOUS_FRAME_AFTER`, so the no-frame watchdog is disabled by default. Process exit and socket close still trigger the one relaunch; `watchdogMs` remains injectable for tests.
- `AndroidVideoOptions` carries an optional abort signal and an `onFirstFrame` callback. `AndroidStreamLike` can restart its source in place on a pane reconnect.
- screenrecord holds the trailing access unit for a 20 ms flush so a static first frame still appears.
