import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const state = requireGui("../gui/state.js") as any

describe("gui/state helpers", () => {
  it("derives platform, busy, error, and display state", () => {
    const entry = state.createPanelState("s1")
    expect(state.displayFor(entry)).toEqual(state.FALLBACK_DISPLAY)
    expect(state.attachedFor(entry)).toBeUndefined()
    expect(state.isBusyEntry(entry)).toBe(false)
    expect(state.isAndroidEntry(entry)).toBe(false)
    expect(state.shownError(entry)).toBeUndefined()

    entry.state = {
      busy: true,
      attached: { id: "pixel_9", kind: "android", name: "Pixel 9", runtime: "Android" },
      display: { width: 1080, height: 2400, scale: 2.5 },
      liveTouch: true,
      settings: { macClipboard: false },
    }
    expect(state.isAndroidEntry(entry)).toBe(true)
    expect(state.isBusyEntry(entry)).toBe(true)
    expect(state.isTabletEntry(entry)).toBe(false)
    expect(state.displayFor(entry)).toEqual({ width: 1080, height: 2400, scale: 2.5 })
    expect(state.macClipboardEnabled(entry)).toBe(false)
    expect(state.canInteract(entry)).toBe(false)
    entry.state.busy = false
    expect(state.canInteract(entry)).toBe(true)
    expect(state.canRotate(entry)).toBe(true)
    expect(state.liveTouchEnabled(entry)).toBe(true)
  })

  it("detects axe and Android SDK notices and shows local errors first", () => {
    const entry = state.createPanelState("s1")
    entry.state = { busy: false, axe: { installed: false } }
    expect(state.axeMissing(entry)).toBe(true)
    entry.state = { busy: false, android: { adb: false, emulator: true, gRPC: false } }
    expect(state.isAndroidEntry(entry)).toBe(false)
    expect(state.androidMissing(entry)).toBe(true)
    expect(state.axeMissing(entry)).toBe(false)
    entry.state.android.adb = true
    expect(state.androidMissing(entry)).toBe(false)
    entry.frameError = "frame failed"
    entry.state.error = "state failed"
    expect(state.shownError(entry)).toBe("frame failed")
    entry.frameError = undefined
    expect(state.shownError(entry)).toBe("state failed")
    entry.error = "local failed"
    expect(state.shownError(entry)).toBe("local failed")
  })

  it("unwraps event payloads defensively", () => {
    expect(state.unwrapEventPayload({ sessionID: "s1", state: { busy: false } })).toEqual({
      sessionID: "s1",
      state: { busy: false },
    })
    expect(
      state.unwrapEventPayload({ data: { data: { sessionID: "s2", active: true } } }),
    ).toEqual({ sessionID: "s2", active: true })
    expect(state.unwrapEventPayload(null)).toBeNull()
  })

  it("finds sessions directly or in the all-servers list", () => {
    const Sessions = {
      Get: (id: string) => (id === "direct" ? { id: "direct" } : null),
      List: () => [{ id: "remote", directory: "/remote" }],
    }
    expect(state.lookupSession(Sessions, "direct")).toEqual({ id: "direct" })
    expect(state.lookupSession(Sessions, "remote")).toEqual({
      id: "remote",
      directory: "/remote",
    })
    expect(state.lookupSession(Sessions, "missing")).toBeNull()
    expect(state.lookupSession(Sessions, "")).toBeNull()
  })

  it("builds a memo version from signal, theme, locale, and extra", () => {
    const env = {
      changed: { Version: () => 7 },
      I18n: { Locale: () => ({ id: "en" }) },
    }
    expect(state.memoVersion(env, { dark: true }, "extra")).toBe("7|d|en|extra")
    expect(state.memoVersion(env, { dark: false })).toBe("7|l|en")
  })
})
