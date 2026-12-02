# Add simulator pane (iOS + Android) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add a unified Add simulator dialog inside the OpenCode simulator pane that creates and boots an iOS simulator or Android AVD.

**Architecture:** A presentational SolidJS dialog drives two new RPC calls. `deviceCreationOptions` collects available iOS runtimes/device types and Android images/profiles; `createDevice` validates the choice, creates the device with `simctl` or the existing Android `createAvd`, and returns; booting and attaching continue in the background so the RPC stays under the transport timeout. The existing pane header and dock stay unchanged; OpenCode panels are side-region only.

**Tech Stack:** TypeScript, SolidJS, Effect Schema, `xcrun simctl`, Android SDK `sdkmanager`/`avdmanager`, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-27-add-simulator-pane-design.md`

## Global Constraints

- No git repository: do not initialize one or create commits. Checkpoint with tests/typecheck.
- Do not delete or modify `planner_phone_17`, iPhone Duo, or existing devices.
- Do not download runtimes, system images, or SDK packages from the dialog.
- Keep the pane in OpenCode's side region; no full-window surface.
- Reuse existing `oc-sim-*` styling and tokens; add no dependencies.
- `SHARED_VERSION` moves from 31 to 32 at the end.
- All existing 362 tests must keep passing.

## Review Focus

- **No iOS runtime or Android image installed:** the dialog must explain what is missing, disable Add, and never crash. Test in Task 4.
- **Duplicate name:** the dialog stays open with the server's readable error; no silent success. Test in Task 2's validator and Task 5 live.
- **Stale runtime/device choice:** a runtime or device type that disappeared after the dialog loaded is rejected with a readable error, not a raw `simctl` failure. Test in Task 2.
- **Boot failure after creation:** the device is created but cannot attach; the pane's error state says so and the list refreshes so it can be selected manually. Test in Task 5 live.
- **Unsupported or unavailable image/runtime:** unavailable runtimes and missing system images are filtered out or disabled with guidance. Test in Task 1 and Task 4.

---

### Task 1: Creation types and iOS runtime parsing

**Files:**
- Create: `src/creation.ts`
- Modify: `src/simctl.ts`
- Test: `src/creation.test.ts`, `src/simctl.test.ts`

**Interfaces:**
- Produces:
  - `type IosDeviceTypeOption = { id: string; name: string }`
  - `type IosRuntimeOption = { id: string; name: string; version: string; build: string; deviceTypes: IosDeviceTypeOption[] }`
  - `type AndroidCreationOptions = { images: string[]; devices: AndroidDeviceProfile[]; error?: string }`
  - `type DeviceCreationOptions = { ios: IosRuntimeOption[]; android: AndroidCreationOptions; platform?: "ios" | "android" }`
  - `type CreateDeviceInput = { platform: "ios"; name: string; runtimeId: string; deviceTypeId: string } | { platform: "android"; name: string; image: string; deviceId: string }`
  - `deviceTypesForRuntime(runtimeId: string, runtimes: readonly IosRuntimeOption[]): IosDeviceTypeOption[]`
  - `defaultIosName(runtimes: readonly IosRuntimeOption[], runtimeId: string, deviceTypeId: string): string`
  - `defaultAndroidName(device: AndroidDeviceProfile | undefined, existing: readonly string[]): string`
  - `parseIosRuntimes(stdout: string): IosRuntimeOption[]`
  - `listIosRuntimes(): Promise<IosRuntimeOption[]>`
  - `simctlCreateArgs(name: string, deviceTypeId: string, runtimeId: string): string[]`
  - `createSimctlDevice(name: string, deviceTypeId: string, runtimeId: string): Promise<string>`

- [x] **Step 1: Write failing parser tests**

In `src/simctl.test.ts`, add a sample runtime JSON string with:
- an available generic `com.apple.CoreSimulator.SimRuntime.iOS-27-2` runtime with iPhone 18 Pro and iPhone Duo device types,
- an available Duo-specific `com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4` runtime with only iPhone Duo,
- an unavailable runtime.

Assert `parseIosRuntimes(sample)` returns two entries, preserves `name`/`version`/`build`, and the Duo runtime's `deviceTypes` has one entry named `iPhone Duo`.

- [x] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/simctl.test.ts`
Expected: FAIL because `parseIosRuntimes` is not exported.

- [x] **Step 3: Implement the types and parser**

In `src/creation.ts`, define the types above. In `src/simctl.ts`, implement `parseIosRuntimes` to:
- `JSON.parse` and reject a non-array `runtimes` with `simctl's runtime list has an unexpected shape`.
- Skip entries where `isAvailable === false`, `identifier` is not an iOS SimRuntime id, `version` is not a version string, or `supportedDeviceTypes` yields no valid `{id,name}` pairs.
- Keep only `platform === "iOS"` when the field exists.
- Sort by version descending, then name.

- [x] **Step 4: Add helper tests**

In `src/creation.test.ts`, assert:
- `deviceTypesForRuntime` returns the chosen runtime's device types only.
- `defaultIosName` returns the selected device type's name.
- `defaultAndroidName` turns `Pixel 9` into `Pixel_9`, appends `_2` when that name exists, and falls back to `Android_AVD` with no profile.
- `simctlCreateArgs("Probe", "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro", "com.apple.CoreSimulator.SimRuntime.iOS-27-2")` returns `["create","Probe","com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro","com.apple.CoreSimulator.SimRuntime.iOS-27-2"]`.

- [x] **Step 5: Implement the helpers and simctl creation**

Implement the pure helpers in `src/creation.ts`. In `src/simctl.ts`, implement `listIosRuntimes` with `simctl(["list","runtimes","-j"])`, and `createSimctlDevice` using `simctlCreateArgs`, a 60 s timeout, and a UUID-shaped stdout check. Throw `simctl create returned an unexpected device id: <value>` on a bad id.

- [x] **Step 6: Run tests and typecheck**

Run: `npm test -- src/creation.test.ts src/simctl.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 2: Manager creation options and createDevice

**Files:**
- Modify: `src/manager.ts`
- Test: `src/creation.test.ts`, `src/manager-creation.test.ts`

**Interfaces:**
- Consumes: Task 1 types/helpers; existing `this.androidSystemImages()`, `this.androidDeviceProfiles()`, `this.createAndroidAvd()`, `this.attach()`.
- Produces:
  - `deviceCreationOptions(): Promise<DeviceCreationOptions>`
  - `createDevice(input: CreateDeviceInput): Promise<SimulatorState>`
  - `validateCreateDeviceInput(input: CreateDeviceInput, options: DeviceCreationOptions): string | undefined` (in `src/creation.ts`)

- [x] **Step 1: Write failing validation tests**

In `src/creation.test.ts`, assert `validateCreateDeviceInput`:
- returns `undefined` for a valid iOS choice present in the options,
- returns `That iOS runtime or device type is no longer available.` when the runtime or device type is missing,
- returns `Name must be between 1 and 64 characters.` for an empty/whitespace or 65-character name,
- returns `That Android system image or device profile is no longer available.` when the image/device is missing.

- [x] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/creation.test.ts`
Expected: FAIL because `validateCreateDeviceInput` is not exported.

- [x] **Step 3: Implement validation**

In `src/creation.ts`, trim the name once, enforce 1–64 characters, and check the selected ids against `DeviceCreationOptions`. Do not call `simctl`/`avdmanager` here.

- [x] **Step 4: Implement manager methods**

In `src/manager.ts`:
- `deviceCreationOptions()` returns iOS options from `listIosRuntimes()`, Android `images`/`devices` from the existing methods, an `error` string if the Android SDK is missing or listing fails, and `platform` from the current state when attached.
- `createDevice(input)` calls `validateCreateDeviceInput` against a fresh options snapshot. For iOS, call `createSimctlDevice`, then `attach({ kind: "ios", id: udid, boot: true })`. For Android, call `createAndroidAvd({ name, image, device: deviceId })`, then `attach({ kind: "android", id: avd.name, boot: true })`.
- If attach fails after creation, call `this.notify()` and throw `Created <name>, but it could not boot: <message>`. Do not delete the device.

- [x] **Step 5: Test the manager with mocks**

Create `src/manager-creation.test.ts`:
- `vi.mock("./simctl", async (importOriginal) => ({ ...(await importOriginal()), listIosRuntimes: vi.fn(async () => [SAMPLE_RUNTIME]), createSimctlDevice: vi.fn(async () => "11111111-2222-3333-4444-555555555555") }))`.
- Build a fake `AndroidBackend` with `systemImages`/`deviceProfiles`/`createAvd` and pass it as `new SimulatorManager({ android: backend })`.
- Test `deviceCreationOptions()` maps the runtime and Android choices; with a backend whose `systemImages` throws `SDK missing`, assert `android.images`/`devices` are empty and `android.error` contains `SDK missing`.
- Spy on `manager.attach` with `vi.spyOn(manager, "attach").mockResolvedValue(manager.state())`; test `createDevice` iOS calls `createSimctlDevice` and attaches `{ kind: "ios", id: <uuid>, boot: true }`.
- Test Android `createDevice` records `{ name, image, device }`, then attaches `{ kind: "android", id: "Pixel_9", boot: true }`.

- [x] **Step 6: Run tests and typecheck**

Run: `npm test -- src/creation.test.ts src/manager-creation.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 3: RPC schemas and registration

**Files:**
- Modify: `src/rpc.ts`, `src/index.ts`
- Test: `src/creation.test.ts`

**Interfaces:**
- Produces: `DeviceCreationOptionsSchema`, `CreateDeviceInputSchema`, and RPC methods `deviceCreationOptions` / `createDevice` returning `StateSchema`.

- [x] **Step 1: Write failing schema tests**

In `src/creation.test.ts`, import the schemas from `./rpc` and use `Schema.decodeUnknownSync`:
- valid iOS input decodes,
- valid Android input decodes,
- missing `runtimeId` on iOS and missing `image` on Android are rejected.

- [x] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/creation.test.ts`
Expected: FAIL because the schemas are not exported.

- [x] **Step 3: Add the schemas and methods**

In `src/rpc.ts`, add structs matching Task 1's option/input types (optional `android.error`, optional `platform`). Add:
- `deviceCreationOptions: { input: Empty, output: DeviceCreationOptionsSchema }`
- `createDevice: { input: CreateDeviceInputSchema, output: StateSchema }`

In `src/index.ts`, register both with the manager:
- `deviceCreationOptions: async () => manager.deviceCreationOptions()`
- `createDevice: async (input) => { await manager.human("create", () => manager.createDevice(input)); return manager.state() }`

- [x] **Step 4: Run tests and typecheck**

Run: `npm test -- src/creation.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 4: Add simulator dialog and styles

**Files:**
- Create: `src/add-simulator-dialog.tsx`
- Modify: `src/styles.ts`
- Test: `src/creation.test.ts`, `src/styles.test.ts`

**Interfaces:**
- Consumes: `DeviceCreationOptions`, `CreateDeviceInput`, helper functions from Task 1.
- Produces: `AddSimulatorDialog(props: AddSimulatorDialogProps)` where props are:
  - `open: boolean`
  - `platform: "ios" | "android"`
  - `choices?: DeviceCreationOptions`
  - `existingNames: readonly string[]`
  - `loading: boolean`
  - `submitting: boolean`
  - `error?: string`
  - `onClose(): void`
  - `onPlatformChange(platform: "ios" | "android"): void`
  - `onCreate(input: CreateDeviceInput): void`
  - `onOpenSimulatorApp(): void`

- [x] **Step 1: Write failing helper/style tests**

In `src/creation.test.ts`, add:
- `iosSelectionDefaults(runtimes)` returns the first runtime, first supported device type, and that device type's name.
- `androidSelectionDefaults(images, devices, existingNames)` returns the first image, first profile, and a unique name.
- `isIosCreationReady` / `isAndroidCreationReady` are false with empty selections and true with valid ones.

In `src/styles.test.ts`, assert `.oc-sim-add` contains the themed layer/elevation tokens and `.oc-sim-add-backdrop` is absolutely positioned over the pane.

- [x] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/creation.test.ts src/styles.test.ts`
Expected: FAIL because the helpers and styles are missing.

- [x] **Step 3: Implement the dialog component**

Create `src/add-simulator-dialog.tsx` with SolidJS:
- Render nothing unless `open`.
- Backdrop click and Escape close.
- Platform switch with `iOS` / `Android`.
- iOS: Name, Device type, iOS version; version options from `choices.ios`; device type options filtered by the selected runtime; Add disabled while loading/submitting or invalid.
- Android: Name, Device, System image; Add disabled with no image/profile.
- Empty states: `No available iOS runtime. Install one in Xcode, then reopen this dialog.` with an Open Simulator app button; `No Android system images installed. Run: sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"` for Android.
- Inline error text; Add calls `onCreate({ ... })` with trimmed name and ids.
- Focus the name input on open; use `aria-modal="true"` and `role="dialog"`.

- [x] **Step 4: Implement the selection helpers**

Add the pure helpers from Step 1 to `src/creation.ts`; keep default-name behavior consistent with Task 1.

- [x] **Step 5: Add the styles**

Add `.oc-sim-add-backdrop`, `.oc-sim-add`, field/label/select/segment/error styles to `src/styles.ts`. Use `--v2-background-bg-layer-01` and `--v2-elevation-overlay` like the picker/menus; keep the dialog within `calc(100% - 24px)` of the 520 px pane.

- [x] **Step 6: Run tests and typecheck**

Run: `npm test -- src/creation.test.ts src/styles.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 5: Integrate the dialog into the pane

**Files:**
- Modify: `src/panel.tsx`

**Interfaces:**
- Consumes: `AddSimulatorDialog`, `client().deviceCreationOptions`, `client().createDevice`.
- Produces: the picker footer and Device menu open the dialog instead of `openSimulatorApp`.

- [x] **Step 1: Add panel state and loaders**

Add signals: `addOpen`, `addPlatform`, `addChoices`, `addLoading`, `addSubmitting`, `addError`. Add:
- `openAddSimulator()`: choose `state()?.kind ?? "ios"`, reset error, open, and load `client().deviceCreationOptions({})`; on failure set `addError`.
- `submitAddSimulator(input)`: set submitting, call `client().createDevice(input)`, close and `refreshState()`/`loadDevices()` on success, show a toast `Created and booted <name>.`; on error keep the dialog open with the message.

- [x] **Step 2: Replace both entry points**

Change the picker-footer "Add simulator…" and the Device-menu fallback "Add simulator…" to `openAddSimulator`. Keep `openSimulatorApp` only for the dialog's Open Xcode action.

- [x] **Step 3: Render the dialog**

Render `<AddSimulatorDialog open={addOpen()} ... />` near the end of the panel, passing `choices`, `existingNames={devices().map((device) => device.name)}`, callbacks, and `onOpenSimulatorApp={openSimulatorApp}`.

- [x] **Step 4: Run the full checks**

Run: `npm test && npm run typecheck && npm run build`
Expected: 362+ tests pass, typecheck and GUI build pass.

- [x] **Step 5: Manual pane check**

Reload OpenCode, open the Simulator pane, and confirm both Add entry points open the dialog; Cancel and Escape close it; the pane still renders the Duo.

---

### Task 6: Version, docs, and live verification

**Files:**
- Modify: `src/index.ts`, `README.md`, `docs/superpowers/specs/2026-11-24-simulator-controls-design.md`, `.superpowers/sdd/2026-11-23-android-video/progress.md`

- [x] **Step 1: Bump the shared version**

Set `SHARED_VERSION` to 32.

- [x] **Step 2: Document the feature**

Add the Add simulator pane to the README's agent-tool/UI description, the design addendum (both platforms, side-panel constraint, create-and-boot), and the progress ledger.

- [x] **Step 3: Run the full suite**

Run: `npm test && npm run typecheck && npm run build`
Expected: all tests pass, typecheck and build pass.

Observed: 410 tests / 40 files, typecheck and GUI build pass.

- [x] **Step 4: Reload and verify iOS**

After the standard iOS 27.2 runtime download finishes, run `opencode reload`. In the pane, open Add simulator, choose iOS, the generic runtime, iPhone 18 Pro, and Add. Verify it is created, boots, appears selected, and the live preview works.

Observed: the dialog closed in ~1s with the "Simulator created" toast; the pane showed the new device once boot/attach finished, and the live preview worked.

- [x] **Step 5: Verify Android**

Open Add simulator, choose Android, the installed API 37 Play Store image, a Pixel profile, and Add. Verify the AVD is created, boots, and appears selected. Do not modify `planner_phone_17`.

Observed: the AVD "Pixel" was created; the pane showed "Booting the Android emulator…" and then the live Android home screen. The test AVD was deleted afterwards; `planner_phone_17` was untouched.

- [x] **Step 6: Verify empty/error states from the component tests**

Confirm the Task 4 tests cover empty iOS/Android choices (Add disabled and guidance shown) and the Task 2 validator tests cover stale/duplicate input. No runtime or image needs to be uninstalled.
