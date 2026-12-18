// Keyboard event mapping for the live simulator screen. Pure helpers so the
// mapping can be tested without a host; `panel.js` queues and sends the
// resulting RPC commands.

const IOS_KEYCODES = Object.freeze({
  return: 40,
  delete: 42,
  forward_delete: 76,
  left: 80,
  right: 79,
  up: 82,
  down: 81,
  home: 74,
  end: 77,
  page_up: 75,
  page_down: 78,
  escape: 41,
  tab: 43,
  space: 44,
})

const ANDROID_KEYCODES = Object.freeze({
  return: 66,
  delete: 67,
  forward_delete: 112,
  left: 21,
  right: 22,
  up: 19,
  down: 20,
  home: 3,
  end: 123,
  page_up: 92,
  page_down: 93,
  escape: 111,
  tab: 61,
  space: 62,
})

const NAMED_KEYS = Object.freeze({
  Enter: "return",
  Backspace: "delete",
  Delete: "forward_delete",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  Home: "home",
  End: "end",
  PageUp: "page_up",
  PageDown: "page_down",
  Escape: "escape",
  Tab: "tab",
  " ": "space",
  Spacebar: "space",
  Space: "space",
})

// Shift modifier usage codes understood by the simulator helper's keyCombo
// RPC: HID keyboard usage on iOS, Android KeyEvent meta state on Android.
const SHIFT_MODIFIERS = Object.freeze({ ios: 225, android: 59 })

// Edit shortcuts mirror `src/keys.ts` (and the pane's Edit menu) so typing
// Cmd/Ctrl+A/C/X/Z in the simulator performs the same key combos.
const EDIT_KEYS = Object.freeze({
  a: {
    ios: { keycode: 4, modifiers: [227] },
    android: { keycode: 29, modifiers: [113] },
  },
  c: {
    ios: { keycode: 6, modifiers: [227] },
    android: { keycode: 31, modifiers: [113] },
  },
  x: {
    ios: { keycode: 27, modifiers: [227] },
    android: { keycode: 52, modifiers: [113] },
  },
  z: {
    undo: {
      ios: { keycode: 29, modifiers: [227] },
      android: { keycode: 54, modifiers: [113] },
    },
    redo: {
      ios: { keycode: 29, modifiers: [227, 225] },
      android: { keycode: 54, modifiers: [113, 59] },
    },
  },
})

/** @param {unknown} platform */
function normalizePlatform(platform) {
  return platform === "android" ? "android" : "ios"
}

/** @param {string} text */
function isPrintableText(text) {
  return text.length > 0 && !/[\u0000-\u001f\u007f]/.test(text)
}

/**
 * Maps one `ui.surface` key event to a simulator RPC command.
 *
 * Returns `{ kind: "type", text }`, `{ kind: "key", keycode }`,
 * `{ kind: "keyCombo", modifiers, keycode }`, `{ kind: "paste" }`, or
 * `undefined` when the event should not reach the device.
 *
 * @param {any} event
 * @param {"ios" | "android" | string} [platform]
 * @returns {{ kind: "type", text: string } | { kind: "key", keycode: number } | { kind: "keyCombo", modifiers: number[], keycode: number } | { kind: "paste" } | undefined}
 */
function keyEventCommand(event, platform) {
  if (!event || typeof event !== "object") return undefined
  if (event.kind !== "key-down") return undefined
  const key = typeof event.key === "string" ? event.key : ""
  if (!key) return undefined
  const target = normalizePlatform(platform)
  const shift = event.shift === true
  const shortcut = event.mod === true || event.meta === true
  const ctrl = event.ctrl === true
  const alt = event.alt === true

  if (shortcut) {
    const letter = key.length === 1 ? key.toLowerCase() : ""
    if (letter === "v") {
      if (target === "android") {
        return { kind: "keyCombo", modifiers: [113], keycode: 50 }
      }
      // Use the paste RPC on iOS so the "Use Mac clipboard" setting applies.
      return { kind: "paste" }
    }
    if (letter === "a" || letter === "c" || letter === "x") {
      const mapped = EDIT_KEYS[letter][target]
      return {
        kind: "keyCombo",
        modifiers: [...mapped.modifiers],
        keycode: mapped.keycode,
      }
    }
    if (letter === "z") {
      const mapped = EDIT_KEYS.z[shift ? "redo" : "undo"][target]
      return {
        kind: "keyCombo",
        modifiers: [...mapped.modifiers],
        keycode: mapped.keycode,
      }
    }
    return undefined
  }

  const text = typeof event.text === "string" ? event.text : ""
  if (text && !ctrl && isPrintableText(text)) {
    return { kind: "type", text }
  }
  if (ctrl || alt) return undefined

  const named = Object.prototype.hasOwnProperty.call(NAMED_KEYS, key)
    ? NAMED_KEYS[key]
    : undefined
  if (!named) return undefined
  const keycodes = target === "android" ? ANDROID_KEYCODES : IOS_KEYCODES
  const keycode = keycodes[named]
  if (typeof keycode !== "number") return undefined
  if (shift && named !== "space") {
    return {
      kind: "keyCombo",
      modifiers: [target === "android" ? SHIFT_MODIFIERS.android : SHIFT_MODIFIERS.ios],
      keycode,
    }
  }
  return { kind: "key", keycode }
}

module.exports = {
  ANDROID_KEYCODES,
  IOS_KEYCODES,
  NAMED_KEYS,
  keyEventCommand,
}
