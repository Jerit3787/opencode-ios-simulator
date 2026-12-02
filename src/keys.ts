export type NamedKey =
  | "return"
  | "delete"
  | "forward_delete"
  | "left"
  | "right"
  | "up"
  | "down"
  | "home"
  | "end"
  | "page_up"
  | "page_down"
  | "escape"
  | "tab"
  | "space"
  | "select_all"
  | "cut"
  | "copy"
  | "paste"
  | "undo"
  | "redo"

export type KeyPress = {
  keycode: number
  /** HID modifier usages, e.g. 227 is left GUI (Command). */
  modifiers: number[]
}

const LEFT_GUI = 227
const LEFT_SHIFT = 225

const IOS_KEYS: Record<NamedKey, KeyPress> = {
  return: { keycode: 40, modifiers: [] },
  delete: { keycode: 42, modifiers: [] },
  forward_delete: { keycode: 76, modifiers: [] },
  left: { keycode: 80, modifiers: [] },
  right: { keycode: 79, modifiers: [] },
  up: { keycode: 82, modifiers: [] },
  down: { keycode: 81, modifiers: [] },
  home: { keycode: 74, modifiers: [] },
  end: { keycode: 77, modifiers: [] },
  page_up: { keycode: 75, modifiers: [] },
  page_down: { keycode: 78, modifiers: [] },
  escape: { keycode: 41, modifiers: [] },
  tab: { keycode: 43, modifiers: [] },
  space: { keycode: 44, modifiers: [] },
  select_all: { keycode: 4, modifiers: [LEFT_GUI] },
  cut: { keycode: 27, modifiers: [LEFT_GUI] },
  copy: { keycode: 6, modifiers: [LEFT_GUI] },
  paste: { keycode: 25, modifiers: [LEFT_GUI] },
  undo: { keycode: 29, modifiers: [LEFT_GUI] },
  redo: { keycode: 29, modifiers: [LEFT_GUI, LEFT_SHIFT] },
}

export const namedKeys = Object.keys(IOS_KEYS) as NamedKey[]

export function isNamedKey(value: string): value is NamedKey {
  return Object.hasOwn(IOS_KEYS, value)
}

export function iosKey(name: NamedKey): KeyPress {
  return IOS_KEYS[name]
}

const ANDROID_KEYS: Record<
  Exclude<NamedKey, "select_all" | "cut" | "copy" | "paste" | "undo" | "redo">,
  number
> = {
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
}

const ANDROID_EDIT_KEYS: Record<
  "select_all" | "cut" | "copy" | "paste" | "undo" | "redo",
  { keycode: number; modifiers: number[] }
> = {
  select_all: { keycode: 29, modifiers: [113] },
  cut: { keycode: 52, modifiers: [113] },
  copy: { keycode: 31, modifiers: [113] },
  paste: { keycode: 50, modifiers: [113] },
  undo: { keycode: 54, modifiers: [113] },
  redo: { keycode: 54, modifiers: [113, 59] },
}

export function androidKey(
  name: NamedKey,
): number | { keycode: number; modifiers: number[] } {
  if (Object.hasOwn(ANDROID_KEYS, name)) {
    return ANDROID_KEYS[
      name as keyof typeof ANDROID_KEYS
    ]
  }
  return ANDROID_EDIT_KEYS[name as keyof typeof ANDROID_EDIT_KEYS]
}
