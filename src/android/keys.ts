export const ANDROID_KEYCODES = {
  enter: 66,
  tab: 61,
  escape: 111,
  backspace: 67,
  delete: 112,
  space: 62,
  up: 19,
  down: 20,
  left: 21,
  right: 22,
  home: 3,
  back: 4,
  recents: 187,
  menu: 82,
  search: 84,
  volume_up: 24,
  volume_down: 25,
  mute: 164,
  power: 26,
  camera: 27,
  media_play_pause: 85,
  media_next: 87,
  media_previous: 88,
  media_stop: 86,
  page_up: 92,
  page_down: 93,
  move_home: 122,
  move_end: 123,
} as const

export type AndroidKeyName = keyof typeof ANDROID_KEYCODES

const NAMES = new Set<string>(Object.keys(ANDROID_KEYCODES))

export function isAndroidKeyName(value: string): value is AndroidKeyName {
  return NAMES.has(value)
}

/**
 * Resolves a named key or a raw Android keycode. Exactly one input is
 * required; validation happens before adb is touched.
 */
export function parseAndroidKey(input: {
  key?: string
  keycode?: number
}): number {
  const hasKey = input.key !== undefined
  const hasCode = input.keycode !== undefined
  if (hasKey === hasCode) {
    throw new Error("key needs exactly one of key or keycode.")
  }
  if (hasKey) {
    const name = input.key!.trim().toLowerCase()
    if (!isAndroidKeyName(name)) {
      throw new Error(
        `Unknown Android key "${input.key}". Use a named key or keycode.`,
      )
    }
    return ANDROID_KEYCODES[name]
  }
  const code = input.keycode!
  if (!Number.isInteger(code) || code < 1 || code > 999) {
    throw new Error("keycode must be an integer between 1 and 999.")
  }
  return code
}
