import { describe, expect, it } from "vitest"
import { androidKey, iosKey, isNamedKey, namedKeys } from "./keys"

describe("named keys", () => {
  it("exposes the Claude key set", () => {
    expect(namedKeys).toEqual([
      "return",
      "delete",
      "forward_delete",
      "left",
      "right",
      "up",
      "down",
      "home",
      "end",
      "page_up",
      "page_down",
      "escape",
      "tab",
      "space",
      "select_all",
      "cut",
      "copy",
      "paste",
      "undo",
      "redo",
    ])
    expect(isNamedKey("return")).toBe(true)
    expect(isNamedKey("RETURN")).toBe(false)
  })

  it("maps bare iOS keys to HID usages", () => {
    expect(iosKey("return")).toEqual({ keycode: 40, modifiers: [] })
    expect(iosKey("delete")).toEqual({ keycode: 42, modifiers: [] })
    expect(iosKey("left")).toEqual({ keycode: 80, modifiers: [] })
    expect(iosKey("page_down")).toEqual({ keycode: 78, modifiers: [] })
  })

  it("maps edit commands to Command shortcuts", () => {
    expect(iosKey("select_all")).toEqual({ keycode: 4, modifiers: [227] })
    expect(iosKey("copy")).toEqual({ keycode: 6, modifiers: [227] })
    expect(iosKey("redo")).toEqual({ keycode: 29, modifiers: [227, 225] })
  })

  it("maps Android keys and edit combinations", () => {
    expect(androidKey("return")).toBe(66)
    expect(androidKey("backspace" as never)).toBeUndefined()
    expect(androidKey("select_all")).toEqual({
      keycode: 29,
      modifiers: [113],
    })
    expect(androidKey("copy")).toEqual({
      keycode: 31,
      modifiers: [113],
    })
  })
})
