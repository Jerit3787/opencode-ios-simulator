import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const {
  bezelMaxWidth,
  dragMoved,
  groupDevices,
  isTabletDisplay,
  pointerGesture,
  pointerPoint,
  sameStreamDevice,
  screenChrome,
  scrollTouchDelta,
  SCROLL_TOUCH_GAIN,
  SCROLL_WHEEL_LINE_SCALE,
  shouldFallbackAndroidPaint,
  shouldFallbackAndroidVideo,
  shouldSendLiveMove,
  showsScreenPlaceholder,
  supportsRotation,
  toggleDevicePicker,
  togglePaneMenu,
  usesAndroidVideo,
} = requireGui("../gui/panel-stream.js") as any

describe("sameStreamDevice", () => {
  it("keeps the last frame when the same device restarts its stream", () => {
    expect(sameStreamDevice("ipad-1", "ipad-1")).toBe(true)
  })

  it("resets when switching devices", () => {
    expect(sameStreamDevice("iphone-1", "ipad-1")).toBe(false)
  })

  it("resets on the first attach and on detach", () => {
    expect(sameStreamDevice(undefined, "ipad-1")).toBe(false)
    expect(sameStreamDevice("ipad-1", undefined)).toBe(false)
  })
})

describe("isTabletDisplay", () => {
  it("detects iPads in both orientations", () => {
    expect(isTabletDisplay({ width: 834, height: 1210 })).toBe(true)
    expect(isTabletDisplay({ width: 1210, height: 834 })).toBe(true)
  })

  it("leaves iPhones on the phone path", () => {
    expect(isTabletDisplay({ width: 402, height: 874 })).toBe(false)
    expect(isTabletDisplay({ width: 956, height: 440 })).toBe(false)
  })
})

describe("screenChrome", () => {
  it("keeps the current rounded phone frame", () => {
    const chrome = screenChrome(320, false)
    expect(chrome.padding).toBe(7)
    expect(chrome.screenRadius).toBeCloseTo(36.8, 5)
    expect(chrome.bezelRadius).toBeCloseTo(43.8, 5)
  })

  it("uses shallow tablet corners so content is not clipped", () => {
    const chrome = screenChrome(400, true)
    expect(chrome.screenRadius).toBeGreaterThanOrEqual(6)
    expect(chrome.screenRadius).toBeLessThan(12)
    expect(chrome.bezelRadius).toBe(chrome.screenRadius + 5)
  })

  it("clamps tiny tablet corners instead of collapsing the frame", () => {
    expect(screenChrome(100, true).screenRadius).toBe(6)
  })
})

describe("scrollTouchDelta", () => {
  const event = {
    inside: true,
    nx: 0.4,
    ny: 0.6,
    width: 300,
    height: 600,
    dx: 0,
    dy: 30,
    precise: true,
  }

  it("maps a scroll delta to an opposite touch drag", () => {
    const delta = scrollTouchDelta(event)
    expect(delta).toBeDefined()
    expect(delta!.nx).toBeCloseTo(0.4, 5)
    expect(delta!.ny).toBeCloseTo(0.6, 5)
    expect(delta!.dx).toBeCloseTo(0, 5)
    expect(delta!.dy).toBeCloseTo(-(30 / 600) * SCROLL_TOUCH_GAIN, 5)
  })

  it("maps horizontal scroll and clamps the pointer point", () => {
    const delta = scrollTouchDelta({ ...event, nx: 2, ny: -1, dx: 60, dy: 0 })
    expect(delta!.nx).toBe(1)
    expect(delta!.ny).toBe(0)
    expect(delta!.dx).toBeCloseTo(-(60 / 300) * SCROLL_TOUCH_GAIN, 5)
    expect(delta!.dy).toBe(0)
  })

  it("boosts coarse wheel lines over pixel-precise trackpad deltas", () => {
    const trackpad = scrollTouchDelta(event)
    const wheel = scrollTouchDelta({ ...event, precise: false })
    expect(wheel!.dy).toBeCloseTo(trackpad!.dy * SCROLL_WHEEL_LINE_SCALE, 5)
  })

  it("ignores events outside the screen, empty deltas, and bad input", () => {
    expect(scrollTouchDelta(null)).toBeUndefined()
    expect(scrollTouchDelta({ ...event, inside: false })).toBeUndefined()
    expect(scrollTouchDelta({ ...event, dx: 0, dy: 0 })).toBeUndefined()
    expect(scrollTouchDelta({ ...event, nx: Number.NaN })).toBeUndefined()
  })
})

describe("usesAndroidVideo", () => {
  it("selects the H.264 renderer for both video backends", () => {
    expect(usesAndroidVideo("scrcpy")).toBe(true)
    expect(usesAndroidVideo("screenrecord")).toBe(true)
    expect(usesAndroidVideo("png")).toBe(false)
    expect(usesAndroidVideo(undefined)).toBe(false)
  })
})

describe("shouldFallbackAndroidVideo", () => {
  it("falls back after three decoder errors", () => {
    expect(shouldFallbackAndroidVideo(2)).toBe(false)
    expect(shouldFallbackAndroidVideo(3)).toBe(true)
  })
})

describe("groupDevices", () => {
  it("splits a platform into booted and available devices", () => {
    const devices = [
      { kind: "ios" as const, booted: true, name: "iPhone 17" },
      { kind: "ios" as const, booted: false, name: "iPad Air" },
      { kind: "android" as const, booted: false, name: "planner_phone" },
    ]
    const groups = groupDevices(devices, "ios")
    expect(groups.booted.map((device: any) => device.name)).toEqual(["iPhone 17"])
    expect(groups.available.map((device: any) => device.name)).toEqual(["iPad Air"])
  })

  it("keeps the platform's order", () => {
    const devices = [
      { kind: "ios" as const, booted: true, name: "B" },
      { kind: "ios" as const, booted: true, name: "A" },
    ]
    expect(
      groupDevices(devices, "ios").booted.map((device: any) => device.name),
    ).toEqual(["B", "A"])
  })
})

describe("pane popovers", () => {
  it("closes the picker when a menu opens", () => {
    expect(togglePaneMenu({ pickerOpen: true }, "device")).toEqual({
      menu: "device",
      pickerOpen: false,
    })
  })

  it("toggles the same menu closed", () => {
    expect(togglePaneMenu({ menu: "device", pickerOpen: false }, "device")).toEqual({
      menu: undefined,
      pickerOpen: false,
    })
  })

  it("switches menus without reopening the picker", () => {
    expect(togglePaneMenu({ menu: "edit", pickerOpen: true }, "view")).toEqual({
      menu: "view",
      pickerOpen: false,
    })
  })

  it("closes the menu when the device picker opens", () => {
    expect(toggleDevicePicker({ menu: "device", pickerOpen: false })).toEqual({
      menu: undefined,
      pickerOpen: true,
    })
  })

  it("toggles the picker closed", () => {
    expect(toggleDevicePicker({ pickerOpen: true })).toEqual({
      menu: undefined,
      pickerOpen: false,
    })
  })
})

describe("supportsRotation", () => {
  it("enables rotation for Android and iOS devices", () => {
    expect(supportsRotation("android", "planner_phone")).toBe(true)
    expect(supportsRotation("ios", "iPhone Duo")).toBe(true)
    expect(supportsRotation("ios", "iPhone 17")).toBe(true)
    expect(supportsRotation(undefined, undefined)).toBe(false)
  })
})

describe("shouldFallbackAndroidPaint", () => {
  it("falls back only when the stream never painted", () => {
    expect(shouldFallbackAndroidPaint(9_999, false)).toBe(false)
    expect(shouldFallbackAndroidPaint(10_000, false)).toBe(true)
    expect(shouldFallbackAndroidPaint(10_000, true)).toBe(false)
  })
})

describe("showsScreenPlaceholder", () => {
  it("keeps a painted Android frame visible after the stream goes idle", () => {
    expect(
      showsScreenPlaceholder({ hasFrame: false, live: false, painted: true }),
    ).toBe(false)
  })

  it("still waits before the first painted frame", () => {
    expect(
      showsScreenPlaceholder({ hasFrame: false, live: false, painted: false }),
    ).toBe(true)
  })

  it("never covers a screenshot or a live stream", () => {
    expect(
      showsScreenPlaceholder({ hasFrame: true, live: false, painted: false }),
    ).toBe(false)
    expect(
      showsScreenPlaceholder({ hasFrame: false, live: true, painted: false }),
    ).toBe(false)
  })
})

describe("bezelMaxWidth", () => {
  it("gives tablets more room than phones", () => {
    expect(bezelMaxWidth(true)).toBeGreaterThan(bezelMaxWidth(false))
  })
})

describe("pointer helpers", () => {
  it("reads normalized coordinates and ignores letterbox margins", () => {
    expect(pointerPoint({ nx: 0.25, ny: 0.5, inside: true })).toEqual({
      x: 0.25,
      y: 0.5,
    })
    expect(pointerPoint({ nx: 0.5, ny: 0.5, inside: false })).toBeUndefined()
    expect(pointerPoint({})).toBeUndefined()
    expect(pointerPoint({ nx: 2, ny: -1 })).toEqual({ x: 1, y: 0 })
  })

  it("uses separate move and tap thresholds", () => {
    expect(dragMoved({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.5 })).toBe(false)
    expect(dragMoved({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 })).toBe(true)
    expect(pointerGesture({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.5 })).toBe("tap")
    expect(pointerGesture({ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 })).toBe("swipe")
  })

  it("throttles live touch moves by delta", () => {
    expect(shouldSendLiveMove(undefined, { x: 0.5, y: 0.5 })).toBe(true)
    expect(
      shouldSendLiveMove({ x: 0.5, y: 0.5 }, { x: 0.5005, y: 0.5 }),
    ).toBe(false)
    expect(
      shouldSendLiveMove({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 }),
    ).toBe(true)
  })
})
