import { describe, expect, it } from "vitest"
import {
  nextAndroidRotation,
  orientAndroidDisplay,
  parseAndroidRotation,
} from "./rotation"

describe("parseAndroidRotation", () => {
  it("reads locked and free rotations", () => {
    expect(parseAndroidRotation("lock 1")).toBe(1)
    expect(parseAndroidRotation("free 0")).toBe(0)
    expect(parseAndroidRotation("lock 3\n")).toBe(3)
  })

  it("defaults to portrait for unreadable output", () => {
    expect(parseAndroidRotation("garbage")).toBe(0)
  })
})

describe("nextAndroidRotation", () => {
  it("rotates right and wraps", () => {
    expect(nextAndroidRotation(0, "right")).toBe(1)
    expect(nextAndroidRotation(3, "right")).toBe(0)
  })

  it("rotates left and wraps", () => {
    expect(nextAndroidRotation(0, "left")).toBe(3)
    expect(nextAndroidRotation(1, "left")).toBe(0)
  })
})

describe("orientAndroidDisplay", () => {
  it("swaps the short and long sides for landscape rotations", () => {
    expect(
      orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 1),
    ).toEqual({ width: 2400, height: 1080, density: 420 })
    expect(
      orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 3),
    ).toEqual({ width: 2400, height: 1080, density: 420 })
  })

  it("keeps portrait rotations unchanged", () => {
    expect(
      orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 0),
    ).toEqual({ width: 1080, height: 2400, density: 420 })
    expect(
      orientAndroidDisplay({ width: 1080, height: 2400, density: 420 }, 2),
    ).toEqual({ width: 1080, height: 2400, density: 420 })
  })
})
