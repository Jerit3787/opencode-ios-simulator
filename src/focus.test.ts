import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const { modalKeyAction, nextFocusIndex } = requireGui("../gui/focus.js") as any

describe("nextFocusIndex (gui/focus.js)", () => {
  it("has nowhere to go without focusable elements", () => {
    expect(nextFocusIndex(0, 0, false)).toBe(-1)
    expect(nextFocusIndex(-1, 0, true)).toBe(-1)
  })

  it("enters at the first element, or the last when going backwards", () => {
    expect(nextFocusIndex(-1, 3, false)).toBe(0)
    expect(nextFocusIndex(-1, 3, true)).toBe(2)
  })

  it("wraps forward from the last and backward from the first", () => {
    expect(nextFocusIndex(2, 3, false)).toBe(0)
    expect(nextFocusIndex(0, 3, true)).toBe(2)
  })

  it("advances normally in both directions", () => {
    expect(nextFocusIndex(0, 3, false)).toBe(1)
    expect(nextFocusIndex(1, 3, false)).toBe(2)
    expect(nextFocusIndex(2, 3, true)).toBe(1)
    expect(nextFocusIndex(1, 3, true)).toBe(0)
  })

  it("stays on a single element", () => {
    expect(nextFocusIndex(0, 1, false)).toBe(0)
    expect(nextFocusIndex(0, 1, true)).toBe(0)
  })
})

describe("modalKeyAction (gui/focus.js)", () => {
  it("closes on Escape unless a submission is in flight", () => {
    expect(modalKeyAction("Escape", false)).toBe("close")
    expect(modalKeyAction("Escape", true)).toBe("block")
  })

  it("traps Tab and ignores other keys", () => {
    expect(modalKeyAction("Tab", false)).toBe("focus")
    expect(modalKeyAction("Tab", true)).toBe("focus")
    expect(modalKeyAction("Enter", false)).toBeUndefined()
    expect(modalKeyAction("a", false)).toBeUndefined()
  })
})
