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
  planScrollTouch,
  SCROLL_ANCHOR_MAX,
  SCROLL_ANCHOR_MIN,
  SCROLL_TOUCH_GAIN,
  SCROLL_TOUCH_MAX,
  SCROLL_TOUCH_MIN,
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

  it("maps a scroll delta directly to a touch drag", () => {
    const delta = scrollTouchDelta(event)
    expect(delta).toBeDefined()
    expect(delta!.nx).toBeCloseTo(0.4, 5)
    expect(delta!.ny).toBeCloseTo(0.6, 5)
    expect(delta!.dx).toBeCloseTo(0, 5)
    expect(delta!.dy).toBeCloseTo((30 / 600) * SCROLL_TOUCH_GAIN, 5)
  })

  it("maps horizontal scroll and clamps the pointer point", () => {
    const delta = scrollTouchDelta({ ...event, nx: 2, ny: -1, dx: 60, dy: 0 })
    expect(delta!.nx).toBe(1)
    expect(delta!.ny).toBe(0)
    expect(delta!.dx).toBeCloseTo((60 / 300) * SCROLL_TOUCH_GAIN, 5)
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

describe("planScrollTouch", () => {
  const delta = (dx: number, dy: number, nx = 0.5, ny = 0.5) => ({
    nx,
    ny,
    dx,
    dy,
  })

  it("starts near the side the drag is moving away from", () => {
    const negative = planScrollTouch(undefined, delta(-0.05, 0))
    expect(negative.events[0]).toEqual({
      phase: "down",
      x: SCROLL_ANCHOR_MAX,
      y: 0.5,
    })
    expect(negative.events[1].phase).toBe("move")
    expect(negative.events[1].x).toBeCloseTo(SCROLL_ANCHOR_MAX - 0.05, 5)

    const positive = planScrollTouch(undefined, delta(0.05, 0))
    expect(positive.events[0].x).toBe(SCROLL_ANCHOR_MIN)
    expect(positive.events[1].x).toBeCloseTo(SCROLL_ANCHOR_MIN + 0.05, 5)
  })

  it("keeps the stationary axis near the pointer inside the safe area", () => {
    const plan = planScrollTouch(undefined, delta(0, -0.05, 0.02, 0.01))
    expect(plan.events[0]).toEqual({
      phase: "down",
      x: SCROLL_ANCHOR_MIN,
      y: SCROLL_ANCHOR_MAX,
    })
    expect(plan.events[1].x).toBe(SCROLL_ANCHOR_MIN)
    expect(plan.events[1].y).toBeCloseTo(SCROLL_ANCHOR_MAX - 0.05, 5)
  })

  it("re-anchors vertical long scrolls only after a long drag", () => {
    let state:
      | { x: number; y: number }
      | undefined
    const events: Array<{
      phase: "down" | "move" | "up"
      x: number
      y: number
    }> = []
    // Fast swipe followed by slow nudges in the same direction.
    const deltas = [
      ...Array<number>(20).fill(-0.06),
      ...Array<number>(20).fill(-0.006),
    ]
    for (const dy of deltas) {
      const plan = planScrollTouch(state, delta(0, dy, 0.5, 0.5))
      state = { x: plan.x, y: plan.y }
      events.push(...plan.events)
    }

    // Track how far each contact dragged before it lifted.
    let downY = 0
    let upCount = 0
    let travel = 0
    for (const event of events) {
      if (event.phase === "down") {
        downY = event.y
        continue
      }
      if (event.phase === "move") {
        const dy = event.y - downY
        expect(dy).toBeLessThanOrEqual(1e-6)
        travel -= dy
        downY = event.y
        continue
      }
      upCount += 1
      // A lift partway through a paged view makes iOS snap back.
      expect(travel).toBeGreaterThanOrEqual(0.5)
      travel = 0
    }
    expect(upCount).toBeGreaterThan(0)
    // Every re-anchor restarts near the opposite safe side, never mid-screen.
    for (const event of events) {
      if (event.phase !== "down") continue
      expect(event.y).toBeCloseTo(SCROLL_ANCHOR_MAX, 5)
      expect(event.x).toBeCloseTo(0.5, 5)
    }
    // Net drag equals the requested scroll distance (minus nothing).
    const total = deltas.reduce((sum, dy) => sum + dy, 0)
    let last = events[0].y
    let net = 0
    for (const event of events) {
      if (event.phase === "move") {
        net += event.y - last
        last = event.y
      } else if (event.phase === "down") {
        last = event.y
      }
    }
    expect(net).toBeCloseTo(total, 5)
    expect(state!.y).toBeGreaterThanOrEqual(SCROLL_TOUCH_MIN)
    expect(state!.y).toBeLessThanOrEqual(SCROLL_TOUCH_MAX)
  })

  it("rests a horizontal virtual finger at the edge instead of lifting mid-drag", () => {
    let state:
      | { x: number; y: number }
      | undefined
    const phases: string[] = []
    const deltas = [
      ...Array<number>(20).fill(-0.06),
      ...Array<number>(20).fill(-0.006),
    ]
    for (const dx of deltas) {
      const plan = planScrollTouch(state, delta(dx, 0))
      state = { x: plan.x, y: plan.y }
      phases.push(...plan.events.map((event: any) => event.phase))
    }
    // One contact from start to finish: no up/down bounce that paging snaps on.
    expect(phases[0]).toBe("down")
    expect(phases).not.toContain("up")
    expect(phases.filter((phase) => phase === "down")).toHaveLength(1)
    expect(state!.x).toBe(SCROLL_TOUCH_MIN)
  })

  it("keeps a continuous scroll within one screen in a single contact", () => {
    let state = planScrollTouch(undefined, delta(0.05, 0))
    state = planScrollTouch({ x: state.x, y: state.y }, delta(0.02, 0))
    let state2 = planScrollTouch({ x: state.x, y: state.y }, delta(-0.03, 0))
    let state3 = planScrollTouch({ x: state2.x, y: state2.y }, delta(-0.01, 0))
    expect(state.events.every((event: any) => event.phase === "move")).toBe(true)
    expect(state2.events.every((event: any) => event.phase === "move")).toBe(true)
    expect(state3.events.every((event: any) => event.phase === "move")).toBe(true)
  })

  it("crosses a full screen vertically in one continuous re-anchor pair", () => {
    const plan = planScrollTouch(undefined, delta(0, 1))
    expect(plan.events.map((event: any) => event.phase)).toEqual([
      "down",
      "move",
      "up",
      "down",
      "move",
    ])
    expect(plan.events[2].y).toBe(SCROLL_TOUCH_MAX)
    expect(plan.events[3].y).toBe(SCROLL_ANCHOR_MIN)
    expect(plan.events[4].y).toBeCloseTo(
      SCROLL_ANCHOR_MIN + (1 - (SCROLL_TOUCH_MAX - SCROLL_ANCHOR_MIN)),
      5,
    )
  })

  it("stops a full-screen horizontal swipe at the edge without lifting", () => {
    const plan = planScrollTouch(undefined, delta(1, 0))
    expect(plan.events.map((event: any) => event.phase)).toEqual([
      "down",
      "move",
    ])
    expect(plan.events[1].x).toBe(SCROLL_TOUCH_MAX)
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
