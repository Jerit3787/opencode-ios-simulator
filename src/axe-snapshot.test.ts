import { describe, expect, it } from "vitest"
import { axeCapture, axeSnapshotID } from "./axe"

const capture = {
  snapshotID: "snapshot-1",
  expiresInSeconds: 60,
  rows: ["e1|tap|button|Settings|"],
  screen: [1, 402, 874, 0],
}

describe("AXe agent capture normalization", () => {
  it("reads a capture returned directly", () => {
    expect(axeCapture(capture)).toBe(capture)
  })

  it("reads a capture nested under capture", () => {
    expect(axeCapture({ capture })).toBe(capture)
  })

  it("reads a capture nested under result", () => {
    expect(axeCapture({ result: { capture } })).toBe(capture)
  })

  it("reads a capture returned as the result", () => {
    expect(axeCapture({ result: capture })).toBe(capture)
  })

  it("reads the replacement capture from an action result", () => {
    expect(axeCapture({ action: { ref: "e1" }, capture })).toBe(capture)
  })

  it("ignores values without a capture", () => {
    expect(axeCapture(undefined)).toBeUndefined()
    expect(axeCapture(null)).toBeUndefined()
    expect(axeCapture("snapshot-1")).toBeUndefined()
    expect(axeCapture({ result: { rows: [] } })).toBeUndefined()
  })

  it("extracts snapshot IDs from every capture shape", () => {
    expect(axeSnapshotID(capture)).toBe("snapshot-1")
    expect(axeSnapshotID({ capture })).toBe("snapshot-1")
    expect(axeSnapshotID({ result: { capture } })).toBe("snapshot-1")
    expect(axeSnapshotID({ result: capture })).toBe("snapshot-1")
    expect(axeSnapshotID({ capture: { snapshotID: 42 } })).toBeUndefined()
    expect(axeSnapshotID({ rows: [] })).toBeUndefined()
  })
})
