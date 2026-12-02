# Stream settings design

## Intent

Expose the two H.264 stream knobs — resolution scale and bitrate — in OpenCode's global Settings, so the user can trade sharpness against bandwidth without editing code. The values persist across sessions and devices.

## Why now

The pane is smooth at the current hardcoded 0.5 scale and 4 Mbps. Those values were only tunable in source, and the user wants to adjust them from the app.

## Goals

- A dedicated **iOS Simulator** page under global Settings.
- Resolution presets: 25%, 35%, 50% (default), 75%, 100%.
- Bitrate presets: 2, 4 (default), 6, 8, 12 Mbps.
- A reset-to-defaults action.
- Changes persist server-side and apply to the next live stream immediately.
- A link from the pane's **View** menu to the same settings page.

## Non-goals

- FPS control (stays 60).
- Per-device profiles.
- A pane-local popover.
- Touch or recording settings.

## Constraints

- The stream helper is spawned per pane, so applying a setting restarts that helper. The pane keeps its last frame until the new keyframe arrives.
- The server manager needs the values before the pane opens and before `attach` generates a stream URL.
- Changing the RPC state shape requires a `SHARED_VERSION` bump.

## Approaches

1. **Pane gear popover** — fastest to reach, but the user chose global settings and it duplicates the global page.
2. **Global Settings page with server storage** — chosen. `ctx.storage` in the server plugin is shared by every window and available before the pane mounts. The settings page talks to the manager over the existing RPC.
3. **Global Settings page with GUI window storage** — rejected. The value would only reach the server after a window mounted, and it would need an extra startup RPC.

## Design

### Settings model

`StreamSettings = { scale: number; bitrate: number }`, with bitrate in bits per second.

Defaults: `scale: 0.5`, `bitrate: 4_000_000`.

Clamp on read/write: scale `0.25–1`, bitrate `1–12 Mbps`. The UI only writes preset values.

### Server

- `src/settings.ts` holds defaults, presets, and normalization shared by the manager and the settings UI.
- `SimulatorManager.init()` loads the saved value through an injected `loadSettings` callback before creating the stream server.
- `setSettings(scale, bitrate)` normalizes, stores in memory, bumps `streamEpoch`, persists through `saveSettings`, notifies, and returns state.
- If persistence fails, the setting still applies and the error is shown.
- `state()` exposes `settings`.
- `SHARED_VERSION` is bumped.

### Streaming

- `SimulatorStream.url` and `fallbackUrl` include `scale` and `bitrate` query parameters.
- The HTTP handler clamps them, passes `--scale` and `--bitrate` to the helper.
- `native/stream-helper.swift` accepts `--bitrate` (default 4,000,000) and uses it for `FBVideoStreamRateControl`.

### RPC

- `StreamSettingsSchema` added to `StateSchema`.
- New `setSettings` method with `{ scale, bitrate }` input and state output.
- `src/index.ts` wires `ctx.storage.get/set` under the key `stream.settings`.

### Settings UI

- A `SettingsPage` with id `ios-simulator`, title **iOS Simulator**, icon `monitor`.
- Streaming section:
  - **Resolution** — `Ui.Select`, 5 presets.
  - **Bitrate** — `Ui.Select`, 5 presets.
  - **Reset to defaults** — `Ui.Button`.
  - Footer note that changing a value restarts the live stream.
- The page reads current values with `state()` and follows `changed` events.
- Changing a select calls `setSettings`; the control is disabled while the call runs.
- A command opens the page, and the pane's View menu gets **Stream settings…** calling `ctx.layout.settings("ios-simulator")`.

## Verification

- Unit tests for normalization/clamping.
- `npm run typecheck`, `npm test`, `npm run build`, `npm run build:hid`.
- Manager harness: set settings, confirm state and persisted JSON; confirm stream URL carries them.
- Helper probe: `--bitrate` changes the encoder configuration.
- Open Settings, change resolution, confirm the pane restarts and the canvas size changes.
