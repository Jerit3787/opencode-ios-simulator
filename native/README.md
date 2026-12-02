# Native helpers

`hid-helper.swift` is a small, long-lived sidecar that talks to a booted simulator through Meta's FBSimulatorControl and Apple's CoreSimulator XPC/HID stack. It uses the `dtuhid` transport on Xcode 27 and sends taps, swipes, touches, buttons, and keyboard events without an accessibility automation session.

This mirrors the input path used by Claude's iOS Simulator pane: direct HID delivery, so a tap does not pay the multi-second accessibility-session startup cost.

`stream-helper.swift` streams the simulator framebuffer as H.264. For the primary renderer it writes one length-prefixed whole-NAL access unit per frame, matching the chunks Claude receives over IPC; a raw fMP4 mode remains available for the `<video>` fallback. The first keyframe carries SPS, PPS, and IDR together, and later frames carry a single slice.

## Source

- FBSimulatorControl is part of [facebook/idb](https://github.com/facebook/idb) and is licensed under MIT. AXe vendors and extends it; the framework used here comes from the installed AXe Homebrew package.
- The private CoreSimulator headers under `PrivateHeaders/` are from [AXe's IDBKit](https://github.com/cameroncooke/AXe/tree/main/Packages/IDBKit/PrivateHeaders) (MIT) and originate from Meta's FBSimulatorControl project.
- Build with `npm run build:hid`. It resolves the selected AXe install and compiles against the frameworks bundled with it.

The helpers are only used on macOS with a booted simulator. If they cannot be built or started, the plugin falls back to AXe's slower CLI input path.
