import { describe, expect, it } from "vitest"
import {
  defaultDisplayFor,
  displayAtTurns,
  displayFromPixels,
  nextTurns,
  orientationNameForTurns,
  turnsForDisplay,
} from "./display"

describe("defaultDisplayFor", () => {
  it("uses tablet dimensions for iPads", () => {
    expect(defaultDisplayFor("iPad (A16)")).toEqual({
      width: 820,
      height: 1180,
      scale: 2,
      orientation: "portrait",
    })
  })

  it("uses phone dimensions for iPhones", () => {
    expect(defaultDisplayFor("iPhone 16 Pro")).toEqual({
      width: 402,
      height: 874,
      scale: 3,
      orientation: "portrait",
    })
  })
})

describe("displayFromPixels", () => {
  it("repairs a phone fallback on an iPad", () => {
    expect(
      displayFromPixels("iPad (A16)", 1640, 2360, {
        width: 402,
        height: 874,
        scale: 3,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 820,
      height: 1180,
      scale: 2,
      orientation: "portrait",
    })
  })

  it("leaves a matching display alone", () => {
    expect(
      displayFromPixels("iPad (A16)", 1640, 2360, {
        width: 820,
        height: 1180,
        scale: 2,
        orientation: "portrait",
      }),
    ).toBeUndefined()
  })

  it("repairs a phone fallback on a larger iPhone", () => {
    expect(
      displayFromPixels("iPhone 16 Pro Max", 1290, 2796, {
        width: 402,
        height: 874,
        scale: 3,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 430,
      height: 932,
      scale: 3,
      orientation: "portrait",
    })
  })

  it("uses 2x for an iPhone SE", () => {
    expect(
      displayFromPixels("iPhone SE (3rd generation)", 750, 1334, {
        width: 402,
        height: 874,
        scale: 3,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 375,
      height: 667,
      scale: 2,
      orientation: "portrait",
    })
  })

  it("tracks a landscape screenshot", () => {
    expect(
      displayFromPixels("iPad (A16)", 2360, 1640, {
        width: 820,
        height: 1180,
        scale: 2,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 1180,
      height: 820,
      scale: 2,
      orientation: "landscape",
    })
  })

  it("uses the Duo panel's 3x scale for both screens", () => {
    expect(
      displayFromPixels("iPhone Duo", 1398, 2034, {
        width: 951,
        height: 669,
        scale: 3,
        orientation: "landscape",
      }),
    ).toEqual({
      width: 466,
      height: 678,
      scale: 3,
      orientation: "portrait",
    })
    expect(
      displayFromPixels("iPhone Duo", 2007, 2853, {
        width: 466,
        height: 678,
        scale: 3,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 669,
      height: 951,
      scale: 3,
      orientation: "portrait",
    })
    expect(
      displayFromPixels("iPhone Duo", 2853, 2007, {
        width: 669,
        height: 951,
        scale: 3,
        orientation: "portrait",
      }),
    ).toEqual({
      width: 951,
      height: 669,
      scale: 3,
      orientation: "landscape",
    })
  })

  it("ignores empty pixel sizes", () => {
    expect(displayFromPixels("iPad (A16)", 0, 0, undefined)).toBeUndefined()
  })
})

describe("quarter turns", () => {
  it("reads the starting turn from the display", () => {
    expect(turnsForDisplay({ width: 402, height: 874, scale: 3, orientation: "portrait" })).toBe(0)
    expect(turnsForDisplay({ width: 874, height: 402, scale: 3, orientation: "landscape" })).toBe(1)
  })

  it("cycles clockwise and counter-clockwise", () => {
    expect(nextTurns(0, "right")).toBe(1)
    expect(nextTurns(1, "right")).toBe(2)
    expect(nextTurns(3, "right")).toBe(0)
    expect(nextTurns(0, "left")).toBe(3)
    expect(nextTurns(2, "left")).toBe(1)
  })

  it("swaps the display through landscape and back", () => {
    const portrait = { width: 820, height: 1180, scale: 2, orientation: "portrait" as const }
    expect(displayAtTurns(portrait, 1)).toMatchObject({ width: 1180, height: 820, orientation: "landscape" })
    expect(displayAtTurns(portrait, 2)).toMatchObject({ width: 820, height: 1180, orientation: "portrait" })
    expect(displayAtTurns(portrait, 3)).toMatchObject({ width: 1180, height: 820, orientation: "landscape" })
    expect(displayAtTurns(portrait, 0)).toMatchObject({ width: 820, height: 1180, orientation: "portrait" })
  })

  it("names the orientation event for each turn", () => {
    expect(orientationNameForTurns(0)).toBe("portrait")
    expect(orientationNameForTurns(1)).toBe("landscapeLeft")
    expect(orientationNameForTurns(2)).toBe("portraitUpsideDown")
    expect(orientationNameForTurns(3)).toBe("landscapeRight")
  })
})
