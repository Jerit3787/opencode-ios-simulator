# sim-android

Android scrcpy session sidecar. It owns the host side of a scrcpy 5.0.1 video
session and leaves device lifecycle, adb, and the emulator to existing tools.

## Binary

```sh
sim-android-scrcpy \
  --adb "$HOME/Library/Android/sdk/platform-tools/adb" \
  --serial emulator-5554 \
  --server vendor/scrcpy/scrcpy-server-v5.0.1 \
  --width 540 \
  --height 1200 \
  --bitrate 4000000 \
  --max-fps 60
```

`--protocol-version` and `--help` never touch adb, the server JAR, or a device.
The sidecar verifies the JAR against the pinned scrcpy 5.0.1 SHA-256, pushes it,
runs `adb forward`, starts `app_process`, reads the scrcpy handshake, and
demuxes video packets.

## Wire format

Stdout is binary and contains only H.264 Annex-B access units:

```text
[u32 big-endian length][H.264 Annex-B access unit]   (default)
Annex-B access units back to back                     (--raw)
```

Codec-config packets (SPS/PPS) are prepended to the next media access unit,
matching scrcpy's own demuxer. Session headers are not written to stdout; they
update rotation/resolution metadata on stderr.

Stderr is NDJSON, one object per line:

```json
{"event":"hello","type":"hello","protocol":1,"minProtocol":1,"version":"0.1.0","commit":"unknown","platform":"darwin","arch":"arm64","features":["android.scrcpy"],"scrcpy":["5.0.1"]}
{"event":"ready","codec":"h264","width":540,"height":1200,"raw":false}
{"event":"video-size","width":1200,"height":540,"clientResize":false}
{"event":"config","bytes":34}
{"event":"first-frame","key":true,"bytes":46}
{"event":"dropped","reason":"packet-too-large","bytes":0}
{"event":"warning","message":"..."}
{"event":"error","code":"socket_closed","message":"..."}
{"event":"stopped","reason":"stdin-eof","frames":2,"dropped":0,"bytes":55}
```

Exit codes: `0` clean stop, `2` usage, `3` native protocol mismatch (not used
yet), `4` unsupported codec/feature, `5` initialization failure, `75`
temporary failure. Stdin EOF, `SIGINT`, `SIGTERM`, and `SIGHUP` request a clean
stop.

## Bounds and cleanup

- Media packets are capped at 32 MiB; larger packets are drained without
  allocation and reported as `dropped`. Codec config is capped at 1 MiB.
- A declared payload over 1 GiB is treated as a protocol failure rather than
  drained.
- Teardown closes the video socket first, then kills the local adb shell child,
  then removes the adb forward and the remote JAR. `Drop` repeats the same
  sequence. Device-side `app_process` exits on the broken video socket and
  scrcpy's `cleanup=true` removes its own state.

## Tests

```sh
cargo test -p sim-android
cargo clippy -p sim-android --all-targets -- -D warnings
cargo fmt --package sim-android
```

`tests/sidecar.rs` uses a fake adb script and a local TCP fixture server, so no
emulator or adb server is required. The fixture is
`tests/fixtures/scrcpy-session.bin`.

## Embedding

`Session::start` installs process signal handlers and watches stdin for EOF.
Use `Session::start_with_stop` when the embedding process owns its own stop
token and stdin. `Session::run` consumes the session and cleans up before
returning.
