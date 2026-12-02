import { describe, expect, it } from "vitest"
import {
  ANDROID_KEYCODES,
  isAndroidKeyName,
  parseAndroidKey,
} from "./keys"

describe("ANDROID_KEYCODES", () => {
  it("maps the documented names", () => {
    expect(ANDROID_KEYCODES.enter).toBe(66)
    expect(ANDROID_KEYCODES.tab).toBe(61)
    expect(ANDROID_KEYCODES.backspace).toBe(67)
    expect(ANDROID_KEYCODES.delete).toBe(112)
    expect(ANDROID_KEYCODES.up).toBe(19)
    expect(ANDROID_KEYCODES.right).toBe(22)
    expect(ANDROID_KEYCODES.media_play_pause).toBe(85)
  })
})

describe("parseAndroidKey", () => {
  it("accepts a named key", () => {
    expect(parseAndroidKey({ key: "enter" })).toBe(66)
  })

  it("accepts a raw keycode", () => {
    expect(parseAndroidKey({ keycode: 66 })).toBe(66)
  })

  it("normalizes case and whitespace", () => {
    expect(parseAndroidKey({ key: " Enter " })).toBe(66)
  })

  it("requires exactly one input", () => {
    expect(() => parseAndroidKey({})).toThrow("exactly one")
    expect(() => parseAndroidKey({ key: "enter", keycode: 66 })).toThrow(
      "exactly one",
    )
  })

  it("rejects unknown names", () => {
    expect(isAndroidKeyName("nope")).toBe(false)
    expect(() => parseAndroidKey({ key: "nope" })).toThrow("Unknown Android key")
  })

  it("rejects out-of-range and fractional keycodes", () => {
    expect(() => parseAndroidKey({ keycode: 0 })).toThrow("1 and 999")
    expect(() => parseAndroidKey({ keycode: 1000 })).toThrow("1 and 999")
    expect(() => parseAndroidKey({ keycode: 66.5 })).toThrow("1 and 999")
  })
})
