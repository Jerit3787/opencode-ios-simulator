import type { AndroidDisplay } from "./types"

export type AndroidRotation = 0 | 1 | 2 | 3

/** Reads `wm user-rotation` output such as `lock 1` or `free 0`. */
export function parseAndroidRotation(output: string): AndroidRotation {
  const match = /(?:lock|free)\s+([0-3])/.exec(output)
  return (match ? Number(match[1]) : 0) as AndroidRotation
}

export function nextAndroidRotation(
  current: AndroidRotation,
  direction: "left" | "right",
): AndroidRotation {
  return ((current + (direction === "left" ? 3 : 1)) % 4) as AndroidRotation
}

/** Landscape rotations swap the physical short and long sides. */
export function orientAndroidDisplay(
  display: AndroidDisplay,
  rotation: AndroidRotation,
): AndroidDisplay {
  return rotation === 1 || rotation === 3
    ? { ...display, width: display.height, height: display.width }
    : { ...display }
}
