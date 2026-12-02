import { describe, expect, it } from "vitest"
import {
  activeDuoDisplay,
  chooseTouchscreenId,
  parseDuoDisplays,
  postureState,
  simulatorDisplayFor,
  toNativePoint,
  type DuoDisplay,
} from "./duo"

const JSON_DISPLAYS = {
  result: {
    displays: [
      {
        name: "LCD",
        active: true,
        displayId: 1,
        uniqueId: "OUTER-UUID",
        pointScale: 3,
        currentOrientation: "rot0",
        primary: true,
        nativeSize: [1398, 2034],
      },
      {
        name: "LCD-1",
        active: false,
        displayId: 3,
        uniqueId: "INNER-UUID",
        pointScale: 3,
        currentOrientation: "rot90",
        primary: false,
        nativeSize: [2007, 2853],
      },
    ],
  },
}

describe("Duo displays", () => {
  it("parses the active display and both panel sizes in points", () => {
    const displays = parseDuoDisplays(JSON_DISPLAYS)
    expect(displays).toHaveLength(2)
    expect(displays[0]).toMatchObject({
      active: true,
      displayId: 1,
      uniqueId: "OUTER-UUID",
      width: 466,
      height: 678,
      pixelWidth: 1398,
      pixelHeight: 2034,
    })
    expect(displays[1]).toMatchObject({
      active: false,
      displayId: 3,
      width: 951,
      height: 669,
      orientation: "rot90",
    })
    expect(activeDuoDisplay(displays).uniqueId).toBe("OUTER-UUID")
  })

  it("fails clearly when no display is active yet", () => {
    const displays = parseDuoDisplays(JSON_DISPLAYS).map((display) => ({
      ...display,
      active: false,
    }))
    expect(() => activeDuoDisplay(displays)).toThrow("active display is not ready")
  })

  it("matches the cover touchscreen and falls back to the inner one", () => {
    const displays = parseDuoDisplays(JSON_DISPLAYS)
    const outer = displays[0]!
    const inner = displays[1]!
    expect(
      chooseTouchscreenId(outer, displays, ["OUTER-UUID", "INNER-HID"]),
    ).toBe("OUTER-UUID")
    expect(
      chooseTouchscreenId(inner, displays, ["OUTER-UUID", "INNER-HID"]),
    ).toBe("INNER-HID")
  })

  it("maps interface points into the panel's native axes", () => {
    const base = { width: 400, height: 800 }
    expect(toNativePoint({ ...base, orientation: "rot0" }, 100, 200)).toEqual({
      nx: 0.25,
      ny: 0.25,
    })
    expect(toNativePoint({ ...base, orientation: "rot90" }, 100, 200)).toEqual({
      nx: 0.25,
      ny: 0.75,
    })
    expect(toNativePoint({ ...base, orientation: "rot180" }, 100, 200)).toEqual({
      nx: 0.75,
      ny: 0.75,
    })
    expect(toNativePoint({ ...base, orientation: "rot270" }, 100, 200)).toEqual({
      nx: 0.75,
      ny: 0.25,
    })
  })

  it("reports posture states at the cover and inner thresholds", () => {
    expect(postureState(0)).toBe("closed")
    expect(postureState(5)).toBe("closed")
    expect(postureState(5.1)).toBe("half_open")
    expect(postureState(174.9)).toBe("half_open")
    expect(postureState(175)).toBe("open")
    expect(postureState(180)).toBe("open")
  })

  it("turns a panel into simulator display points", () => {
    const display = parseDuoDisplays(JSON_DISPLAYS)[1] as DuoDisplay
    expect(simulatorDisplayFor(display)).toEqual({
      width: 951,
      height: 669,
      scale: 3,
      orientation: "landscape",
    })
  })
})
