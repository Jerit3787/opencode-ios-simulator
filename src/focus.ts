export function nextFocusIndex(
  current: number,
  count: number,
  backwards: boolean,
): number {
  if (count <= 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return backwards
    ? (current - 1 + count) % count
    : (current + 1) % count
}

export type ModalKeyAction = "close" | "block" | "focus"

export function modalKeyAction(
  key: string,
  submitting: boolean,
): ModalKeyAction | undefined {
  if (key === "Escape") return submitting ? "block" : "close"
  if (key === "Tab") return "focus"
  return undefined
}
