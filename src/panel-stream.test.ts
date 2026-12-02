import { describe, expect, it } from "vitest"
import {
  bezelMaxWidth,
  groupDevices,
  isTabletDisplay,
  sameStreamDevice,
  screenChrome,
  shouldFallbackAndroidPaint,
  shouldFallbackAndroidVideo,
  showsScreenPlaceholder,
  supportsRotation,
  toggleDevicePicker,
  togglePaneMenu,
  usesAndroidVideo,
} from "./panel-stream"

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
    expect(groups.booted.map((device) => device.name)).toEqual(["iPhone 17"])
    expect(groups.available.map((device) => device.name)).toEqual(["iPad Air"])
  })

  it("keeps the platform's order", () => {
    const devices = [
      { kind: "ios" as const, booted: true, name: "B" },
      { kind: "ios" as const, booted: true, name: "A" },
    ]
    expect(groupDevices(devices, "ios").booted.map((device) => device.name)).toEqual([
      "B",
      "A",
    ])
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
  it("enables rotation for Android and iOS Duo devices", () => {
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
