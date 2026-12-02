# Add simulator pane (iOS + Android) — design

Date: 2026-11-27
Status: approved and implemented

## Intent

Bring Claude's **Add simulator** flow into the OpenCode simulator pane. A person
can create and boot an iOS simulator or an Android AVD without leaving OpenCode.
One dialog, a platform switch, and the same look as the rest of the pane.

The current pane already matches Claude's Duo layout: Edit/Device/View, the
device name and runtime, zoom controls, and the bottom dock. OpenCode's plugin
API only supports side-region panels (`Panel.region: "side"`), so this work does
not add a separate full-window Simulator tab; the dialog lives inside the
existing pane.

## Goals

- Replace the current "Add simulator…" action (which opens the macOS Simulator
  app) with an in-pane modal for iOS and Android.
- iOS: pick a name, an available runtime, and a device type supported by that
  runtime; create with `simctl create`, then start booting and attaching it.
- Android: pick a name, an installed system image, and a device profile; create
  with `avdmanager create avd`, then start booting and attaching it.
- Refresh the picker after creation and show the new device selected.
- Show actionable empty states when no iOS runtime or Android system image is
  installed.
- Match the existing pane's visual language; no new full-window surface.

## Non-goals

- Downloading runtimes, system images, or SDK packages from the dialog.
- Deleting, erasing, or renaming devices.
- Changing the current device picker or live-stream behavior.
- A full-window simulator page; the plugin API does not provide one.

## Approaches

**A. One unified dialog with two backend calls (chosen).** One form with an
iOS/Android switch. `deviceCreationOptions` returns both platforms' choices;
`createDevice` creates the selected kind and attaches it. Reuses the existing
Android `createAvd` code and keeps creation in one place.

**B. Separate iOS and Android dialogs.** Slightly simpler individually, but
duplicates the form, validation, and creation flow. Rejected.

**C. Keep the external flows.** "Add simulator…" opens the Simulator app;
Android uses Android Studio. No new pane; rejected.

## Backend

Add to `SimulatorRpc`:

- `deviceCreationOptions` (input `{}`) returns:
  - `ios`: available iOS runtimes from `xcrun simctl list runtimes -j`, each
    with `id`, `name`, `version`, `build`, and `deviceTypes` from
    `supportedDeviceTypes` (`id`, `name`). Unavailable runtimes are skipped.
    The Duo runtime is included; its only supported device type is iPhone Duo.
  - `android`: `images` from the existing
    `AndroidTools.listSystemImages()` and `devices` from
    `AndroidTools.listDeviceProfiles()`.
  - `platform`: the currently attached kind, for the dialog's initial tab.
- `createDevice` (input union):
  - `{ platform: "ios", name, runtimeId, deviceTypeId }`
  - `{ platform: "android", name, image, deviceId }`
  - iOS calls `xcrun simctl create <name> <deviceTypeId> <runtimeId>`, reads the
    new UDID, then starts `attach({ kind: "ios", id: udid, boot: true })`.
  - Android calls the existing `createAndroidAvd({ name, image, device })`,
    then starts `attach({ kind: "android", id: name, boot: true })`.
  - Returns the manager state after the device exists. Creation errors
    propagate as text; boot/attach runs in the background and reports through
    the manager state and `changed` events.

Validation:

- iOS name: trimmed, non-empty, up to 64 characters. Runtime and device type
  must exist in the options result.
- Android name/image/device: use the existing `createAvd` validation rules.
- The dialog disables Add until the required fields are valid.

## UI

A modal inside the pane, opened from both current "Add simulator…" entry
points (picker footer and Device menu):

```
Add simulator                         [iOS] [Android]
Name          [ iPhone 18 Pro                     ]
Device type   [ iPhone 18 Pro                   v ]
iOS version   [ iOS 27.2                        v ]
                                          Cancel   Add
```

- Platform defaults to the attached device's kind, else iOS.
- iOS: choosing a runtime filters Device type to that runtime's supported
  device types; the default name follows the chosen device type.
- Android: shows Device and System image selects. The default name follows the
  device profile, made unique against the current device list. If no image is
  installed, show the `sdkmanager` command instead of the selects.
- iOS empty state: explain that no available runtime was found and offer a
  secondary "Open Simulator app" action.
- Add is disabled while loading or submitting; errors show inline in the
  dialog. Escape closes; Enter submits when valid.
- On success: close the dialog, refresh the device list, and keep the newly
  attached device selected. The existing pane header and dock remain.

New styles follow the existing `oc-sim-*` tokens; the dialog is a compact
overlay sized for the current 520 px side panel.

## Tests

- Parser: `simctl list runtimes -j` to options, including unavailable runtimes,
  malformed entries, and the Duo runtime.
- Manager: correct `simctl create` arguments; attach by new UDID; Android
  create then attach by AVD name.
- RPC: schema accepts each platform input and rejects missing/nonexistent IDs.
- Pure UI helpers: runtime-to-device-type filtering, default names, and
  duplicate-name avoidance.
- Live: after the generic iOS 27.2 runtime finishes installing, create an
  iPhone 18 Pro on it and an Android AVD on the installed API 37 image; verify
  both boot and appear in the picker.

## Rollout

Bump `SHARED_VERSION` from 31 to 32, update the README and progress ledger,
rebuild the GUI, and reload OpenCode before the live verification.

## Implementation note (2026-11-27, verified live)

The RPC transport times out at about 10 seconds, while a cold simulator or AVD
boot can take much longer. `createDevice` therefore returns once the device
exists and queues boot/attach on the manager's serialized queue. The pane
shows its existing Working/Booting state and attaches when the device is
ready. Choices are loaded fresh for the selected platform each time the dialog opens,
and installed Android images are read from the SDK's `system-images`
directories (`sdkmanager --list_installed` remains the fallback). Live checks:
iPhone 18 Pro on the generic iOS 27.2 runtime and a Pixel AVD on API 37 both
created, booted, appeared selected, and streamed.
