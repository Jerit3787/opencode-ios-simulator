import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const { keyEventCommand } = requireGui("../gui/keyboard.js") as any

function keyDown(key: string, extra: Record<string, unknown> = {}) {
  return {
    kind: "key-down",
    key,
    shift: false,
    ctrl: false,
    alt: false,
    meta: false,
    mod: false,
    ...extra,
  }
}

describe("gui/keyboard keyEventCommand", () => {
  it("types printable text, preserving shifted characters", () => {
    expect(keyEventCommand(keyDown("a", { text: "a" }), "ios")).toEqual({
      kind: "type",
      text: "a",
    })
    expect(keyEventCommand(keyDown("A", { text: "A", shift: true }), "android")).toEqual({
      kind: "type",
      text: "A",
    })
    expect(keyEventCommand(keyDown(" ", { text: " " }), "ios")).toEqual({
      kind: "type",
      text: " ",
    })
  })

  it("maps named keys to iOS HID usages", () => {
    expect(keyEventCommand(keyDown("Enter"), "ios")).toEqual({ kind: "key", keycode: 40 })
    expect(keyEventCommand(keyDown("Backspace"), "ios")).toEqual({ kind: "key", keycode: 42 })
    expect(keyEventCommand(keyDown("Delete"), "ios")).toEqual({ kind: "key", keycode: 76 })
    expect(keyEventCommand(keyDown("ArrowLeft"), "ios")).toEqual({ kind: "key", keycode: 80 })
    expect(keyEventCommand(keyDown("ArrowRight"), "ios")).toEqual({ kind: "key", keycode: 79 })
    expect(keyEventCommand(keyDown("ArrowUp"), "ios")).toEqual({ kind: "key", keycode: 82 })
    expect(keyEventCommand(keyDown("ArrowDown"), "ios")).toEqual({ kind: "key", keycode: 81 })
    expect(keyEventCommand(keyDown("Escape"), "ios")).toEqual({ kind: "key", keycode: 41 })
    expect(keyEventCommand(keyDown("Tab"), "ios")).toEqual({ kind: "key", keycode: 43 })
    expect(keyEventCommand(keyDown("PageDown"), "ios")).toEqual({ kind: "key", keycode: 78 })
  })

  it("maps named keys to Android keycodes", () => {
    expect(keyEventCommand(keyDown("Enter"), "android")).toEqual({
      kind: "key",
      keycode: 66,
    })
    expect(keyEventCommand(keyDown("Backspace"), "android")).toEqual({
      kind: "key",
      keycode: 67,
    })
    expect(keyEventCommand(keyDown("ArrowLeft"), "android")).toEqual({
      kind: "key",
      keycode: 21,
    })
    expect(keyEventCommand(keyDown("Escape"), "android")).toEqual({
      kind: "key",
      keycode: 111,
    })
    expect(keyEventCommand(keyDown("Tab"), "android")).toEqual({
      kind: "key",
      keycode: 61,
    })
  })

  it("ignores key-up events, modifiers, and non-printable control input", () => {
    expect(keyEventCommand(keyDown("Enter", { kind: "key-up" }), "ios")).toBeUndefined()
    expect(keyEventCommand(keyDown("Shift"), "ios")).toBeUndefined()
    expect(keyEventCommand(keyDown("Meta"), "ios")).toBeUndefined()
    expect(keyEventCommand(keyDown("a", { text: "a", ctrl: true }), "ios")).toBeUndefined()
    expect(keyEventCommand(keyDown("Unidentified"), "ios")).toBeUndefined()
    expect(keyEventCommand(null, "ios")).toBeUndefined()
  })

  it("maps edit shortcuts to the same combos as the Edit menu", () => {
    expect(keyEventCommand(keyDown("a", { mod: true, meta: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [227],
      keycode: 4,
    })
    expect(keyEventCommand(keyDown("C", { mod: true, meta: true, shift: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [227],
      keycode: 6,
    })
    expect(keyEventCommand(keyDown("x", { mod: true, meta: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [227],
      keycode: 27,
    })
    expect(keyEventCommand(keyDown("z", { mod: true, meta: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [227],
      keycode: 29,
    })
    expect(keyEventCommand(keyDown("z", { mod: true, meta: true, shift: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [227, 225],
      keycode: 29,
    })
    expect(keyEventCommand(keyDown("a", { mod: true, ctrl: true }), "android")).toEqual({
      kind: "keyCombo",
      modifiers: [113],
      keycode: 29,
    })
    expect(keyEventCommand(keyDown("z", { mod: true, ctrl: true, shift: true }), "android")).toEqual({
      kind: "keyCombo",
      modifiers: [113, 59],
      keycode: 54,
    })
  })

  it("uses the paste RPC on iOS and a key combo on Android", () => {
    expect(keyEventCommand(keyDown("v", { mod: true, meta: true }), "ios")).toEqual({
      kind: "paste",
    })
    expect(keyEventCommand(keyDown("v", { mod: true, ctrl: true }), "android")).toEqual({
      kind: "keyCombo",
      modifiers: [113],
      keycode: 50,
    })
  })

  it("keeps Shift for named keys such as Shift+Tab and Shift+Arrow", () => {
    expect(keyEventCommand(keyDown("Tab", { shift: true }), "ios")).toEqual({
      kind: "keyCombo",
      modifiers: [225],
      keycode: 43,
    })
    expect(keyEventCommand(keyDown("Tab", { shift: true }), "android")).toEqual({
      kind: "keyCombo",
      modifiers: [59],
      keycode: 61,
    })
  })

  it("swallows unknown shortcut combinations instead of typing them", () => {
    expect(keyEventCommand(keyDown("k", { mod: true, meta: true }), "ios")).toBeUndefined()
    expect(keyEventCommand(keyDown("v", { alt: true, text: "√" }), "ios")).toEqual({
      kind: "type",
      text: "√",
    })
    expect(keyEventCommand(keyDown("ArrowLeft", { alt: true }), "ios")).toBeUndefined()
  })
})
