# sim-stream

Rust-native `ios-sim-stream`, a drop-in replacement for the Swift helper that
`src/stream.ts` spawns today.

```sh
cargo build -p sim-stream
target/debug/ios-sim-stream --udid <booted-udid> --fps 60 --scale 0.5 \
  --bitrate 4000000 --format annexb
```

The binary resolves the main simulator display through `SimDevice.io` /
`ioPorts` / `descriptor.framebufferSurface`, wraps the IOSurface in a
`CVPixelBuffer`, scales BGRA to NV12 with `VTPixelTransferSession`, and encodes
H.264 with a low-latency `VTCompressionSession`. It links only system
frameworks: IOSurface, CoreFoundation, CoreVideo, CoreMedia, and VideoToolbox.

## Wire format

Stdout is binary and identical to the Swift helper's Annex-B mode:

```text
[u32 big-endian payload length][00 00 00 01 <NAL>] ...
```

One NAL per chunk: SPS, PPS, then each slice. The first frame is forced to be a
keyframe, and the encoder emits SPS/PPS on every keyframe. Logs go to stderr.
`FramedReader` and `AnnexBParser` in `src/annexb.ts` consume the stream without
changes.

`--format fmp4` is deliberately unsupported and exits 4; the fMP4 fallback
remains on the Swift/ffmpeg path.

## Lifecycle

One process per HTTP stream request. Frames are pushed every `1/fps` tick, like
the Swift helper and `duo-screen-helper`. SIGINT, SIGTERM, a piped stdin EOF,
stdout EPIPE, and simulator shutdown all stop the process with exit 0. A
simulator that isn't booted or can't be found exits 3; initialization failures
exit 5.

## TypeScript wiring

The TypeScript side still uses `bin/ios-sim-stream`. To canary the Rust path,
resolve the environment override at spawn time:

```ts
export function streamHelperPath(env = process.env): string {
  return env.IOS_SIM_STREAM_BIN?.trim() || join(root, "bin", "ios-sim-stream")
}
```

Route only `--format annexb` to this binary until fMP4 is implemented.
