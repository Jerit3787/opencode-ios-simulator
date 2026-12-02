import type { SimulatorDisplay } from "./rpc"

const PHONE_FALLBACK: SimulatorDisplay = {
  width: 402,
  height: 874,
  scale: 3,
  orientation: "portrait",
}

const TABLET_FALLBACK: SimulatorDisplay = {
  width: 820,
  height: 1180,
  scale: 2,
  orientation: "portrait",
}

/** A device-aware fallback, used only when AXe cannot report the display. */
export function defaultDisplayFor(name: string): SimulatorDisplay {
  return /iPad/i.test(name) ? { ...TABLET_FALLBACK } : { ...PHONE_FALLBACK }
}

function pixelScale(name: string): number {
  if (/iPad|iPhone SE|iPod/i.test(name)) return 2
  return 3
}

/**
 * Simctl screenshots carry the real pixel size, so they can repair a display
 * that AXe reported late (or not at all) during attach. Returns undefined when
 * the cached display already matches the screenshot.
 */
export function displayFromPixels(
  name: string,
  pixelWidth: number,
  pixelHeight: number,
  current?: SimulatorDisplay,
): SimulatorDisplay | undefined {
  if (pixelWidth <= 0 || pixelHeight <= 0) return undefined
  if (current) {
    const widthDelta = Math.abs(current.width * current.scale - pixelWidth)
    const heightDelta = Math.abs(current.height * current.scale - pixelHeight)
    if (widthDelta <= 2 && heightDelta <= 2) return undefined
  }
  const scale = pixelScale(name)
  return {
    width: Math.round(pixelWidth / scale),
    height: Math.round(pixelHeight / scale),
    scale,
    orientation: pixelWidth >= pixelHeight ? "landscape" : "portrait",
  }
}

export type QuarterTurns = 0 | 1 | 2 | 3

/** A landscape display is one clockwise quarter turn from portrait. */
export function turnsForDisplay(display: SimulatorDisplay): QuarterTurns {
  return display.orientation === "landscape" ? 1 : 0
}

export function nextTurns(
  turns: number,
  direction: "left" | "right",
): QuarterTurns {
  const step = direction === "right" ? 1 : 3
  const next = ((((turns % 4) + step) % 4) + 4) % 4
  return next as QuarterTurns
}

/** The frame shape at a turn, independent of what the foreground app reports. */
export function displayAtTurns(
  display: SimulatorDisplay,
  turns: number,
): SimulatorDisplay {
  const normalized = ((turns % 4) + 4) % 4
  const portrait = normalized % 2 === 0
  const long = Math.max(display.width, display.height)
  const short = Math.min(display.width, display.height)
  return {
    ...display,
    width: portrait ? short : long,
    height: portrait ? long : short,
    orientation: portrait ? "portrait" : "landscape",
  }
}

export type TurnOrientation =
  | "portrait"
  | "portraitUpsideDown"
  | "landscapeLeft"
  | "landscapeRight"

/** The absolute device-orientation event for a turn: 90° clockwise is landscape left. */
export function orientationNameForTurns(turns: number): TurnOrientation {
  const names: TurnOrientation[] = [
    "portrait",
    "landscapeLeft",
    "portraitUpsideDown",
    "landscapeRight",
  ]
  return names[((turns % 4) + 4) % 4]!
}
