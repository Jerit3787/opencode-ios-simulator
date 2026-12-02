# Android Device Management Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Match Claude's Android device-management surface by listing installed system images and device profiles, and creating AVDs from the agent tool.

**Architecture:** Extend `AndroidTools` with `avdmanager`/`sdkmanager` resolution and AVD creation, expose it through `AndroidRuntime`, `AndroidManager`, and `SimulatorManager`, then add `setup`, `list_system_images`, `list_device_profiles`, and `create_avd` actions to `android_emulator`.

**Tech Stack:** TypeScript, Android SDK `avdmanager`/`sdkmanager`, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-simulator-controls-design.md`

## Global Constraints

- Do not kill or modify a running AVD.
- Keep `planner_phone` untouched.
- Creating an AVD must never download a system image silently.
- Honor `ANDROID_HOME`, `ANDROID_SDK_ROOT`, then `~/Library/Android/sdk`.

## Review Focus

- A missing `avdmanager`/`sdkmanager` must produce a clear setup message, not a generic command failure.
- A duplicate AVD name must be refused before `avdmanager` runs.
- An image that is not installed must name the exact `sdkmanager` package to install.
- `avdmanager` must receive only validated names/images/profiles.
- A newly created AVD must appear in the existing AVD list.

### Task 1: SDK tool resolution and parsing

**Files:**
- Modify: `src/android/adb.ts`
- Test: `src/android/adb.test.ts`

**Interfaces:**
- Produces: `parseInstalledSystemImages(output: string): string[]`
- Produces: `parseDeviceProfiles(output: string): AndroidDeviceProfile[]`
- Produces: `AndroidTools.listSystemImages()`, `listDeviceProfiles()`, `createAvd(options)`

- [x] Write failing tests for parsing and create validation.
- [x] Implement `resolveSdkTool` for `avdmanager` and `sdkmanager`.
- [x] Implement the three `AndroidTools` methods with validation.
- [x] Run the focused tests.

### Task 2: Runtime, manager, and tool actions

**Files:**
- Modify: `src/android/types.ts`, `src/android/runtime.ts`, `src/android/manager.ts`, `src/manager.ts`, `src/android-tool.ts`
- Test: existing Android tests

**Interfaces:**
- Produces: `SimulatorManager.androidSystemImages()`, `androidDeviceProfiles()`, `createAndroidAvd()`
- Produces: `android_emulator` actions `setup`, `list_system_images`, `list_device_profiles`, `create_avd`

- [x] Add optional backend methods and delegate in `AndroidRuntime`/`AndroidManager`.
- [x] Add tool inputs/actions and refresh the AVD list after creation.
- [x] Run typecheck and all tests.

### Task 3: Real AVD lifecycle check

- [x] List installed images and device profiles.
- [x] Create `opencode_probe` from the installed Android 37 image.
- [x] Confirm it appears in `manager.list("android")`.
- [x] Delete `opencode_probe` and confirm it is gone.

### Task 4: Docs and final checks

- [x] Document `create_avd` in the README.
- [x] Run typecheck, full tests, and build.
