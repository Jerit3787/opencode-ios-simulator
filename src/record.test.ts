import { describe, expect, it } from "vitest"
import { recordVideoArgs } from "./manager"

describe("recordVideoArgs", () => {
  it("follows the active display while recording", () => {
    expect(recordVideoArgs("UDID", "/tmp/duo.mp4")).toEqual([
      "record-video",
      "--udid",
      "UDID",
      "--fps",
      "15",
      "--follow-active-display",
      "--output",
      "/tmp/duo.mp4",
    ])
  })
})
