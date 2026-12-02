import type { AndroidVideoKind } from "./android/types"
import type { DeviceKind } from "./rpc"

/**
 * The pane keeps its last frame while the same device restarts its stream
 * (a settings change or a stream reconnect). A different device must start
 * clean, otherwise the previous device's picture is stretched into the new
 * screen and can hide a stream that never starts.
 */
export function sameStreamDevice(
  previous: string | undefined,
  next: string | undefined,
): boolean {
  return previous === next
}

/**
 * Simulator display sizes are in points. Every iPhone is narrower than 600pt;
 * every iPad is wider than 700pt in its short dimension. Checking the short
 * side keeps landscape iPads on the tablet path.
 */
export function isTabletDisplay(display: { width: number; height: number }): boolean {
  return Math.min(display.width, display.height) >= 600
}

export function bezelMaxWidth(tablet: boolean): number {
  return tablet ? 520 : 360
}

/**
 * Phone frames need deep corner radii to look like an iPhone. The same radius
 * on a 360-520px wide iPad removes a large part of the screen, so tablet
 * chrome follows the iPad's much shallower physical corners (about 2.2% of
 * the screen width) and keeps the bezel ring thin.
 */
export function screenChrome(
  width: number,
  tablet: boolean,
): { padding: number; screenRadius: number; bezelRadius: number } {
  const padding = tablet ? Math.max(6, Math.min(10, width * 0.012)) : 7
  const screenRadius = tablet
    ? Math.max(6, Math.min(18, width * 0.022))
    : Math.max(20, Math.min(37, width * 0.115))
  return {
    padding,
    screenRadius,
    bezelRadius: screenRadius + (tablet ? 5 : 7),
  }
}

/**
 * The Android stream is change-driven: an idle screen sends no frames, and
 * `live` goes stale after a few seconds. Once the canvas has painted a frame,
 * the placeholder must stay away so the last frame remains visible.
 */
export function showsScreenPlaceholder(input: {
  hasFrame: boolean
  live: boolean
  painted: boolean
}): boolean {
  return !input.hasFrame && !input.live && !input.painted
}

export function usesAndroidVideo(video: AndroidVideoKind | undefined): boolean {
  return video === "scrcpy" || video === "screenrecord"
}

export function shouldFallbackAndroidVideo(errors: number): boolean {
  return errors >= 3
}


export const ANDROID_PAINT_TIMEOUT_MS = 10_000

export function shouldFallbackAndroidPaint(
  elapsedMs: number,
  painted: boolean,
): boolean {
  return !painted && elapsedMs >= ANDROID_PAINT_TIMEOUT_MS
}

/** Every booted simulator and emulator can rotate. */
export function supportsRotation(
  kind: "ios" | "android" | undefined,
  _name?: string,
): boolean {
  return kind === "ios" || kind === "android"
}

export type PaneMenu = "edit" | "device" | "view"

export type PanePopover = {
  menu?: PaneMenu
  pickerOpen: boolean
}

/** Opening a menu closes the attach picker so the two never overlap. */
export function togglePaneMenu(
  state: PanePopover,
  next: PaneMenu,
): PanePopover {
  return {
    menu: state.menu === next ? undefined : next,
    pickerOpen: false,
  }
}

/** Opening the attach picker closes any open menu. */
export function toggleDevicePicker(state: PanePopover): PanePopover {
  return {
    menu: undefined,
    pickerOpen: !state.pickerOpen,
  }
}

/** Splits a platform's devices into running/booted and available groups. */
export function groupDevices<T extends { kind: DeviceKind; booted: boolean }>(
  devices: readonly T[],
  kind: DeviceKind,
): { booted: T[]; available: T[] } {
  const filtered = devices.filter((device) => device.kind === kind)
  return {
    booted: filtered.filter((device) => device.booted),
    available: filtered.filter((device) => !device.booted),
  }
}
