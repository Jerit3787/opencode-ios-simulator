# scrcpy fixture

`scrcpy-session.bin` is a synthetic scrcpy 5.0.1 video stream used by the
integration tests. It contains no device data. Bytes:

| Bytes | Contents |
| --- | --- |
| 4 | codec id `h264` (`0x68323634`) |
| 12 + 34 | session header (540x1200), codec-config packet (SPS+PPS) |
| 12 + 12 | key-frame packet (IDR) |
| 12 | session header (1200x540, rotation) |
| 12 + 9 | delta-frame packet |

The expected stdout stream is two access units:

1. config + IDR (46 bytes), one length-prefixed frame;
2. delta (9 bytes), one length-prefixed frame.

Regenerate with the layout in `docs/rust/03-packaging-android.md` §5.3; the
fixture is intentionally small and deterministic.
