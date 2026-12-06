import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { hidHelperArgs, hidHelperPath } from "./hid"

describe("HID helper selection", () => {
  it("defaults to the bundled Swift helper", () => {
    expect(hidHelperPath({}).endsWith(join("bin", "ios-sim-hid"))).toBe(true)
  })

  it("uses IOS_SIM_HID_BIN when set", () => {
    expect(hidHelperPath({ IOS_SIM_HID_BIN: " /tmp/rust-hid " })).toBe("/tmp/rust-hid")
  })

  it("ignores an empty override", () => {
    expect(hidHelperPath({ IOS_SIM_HID_BIN: "  " }).endsWith(join("bin", "ios-sim-hid"))).toBe(
      true,
    )
  })

  it("passes extra argv for a multi-call binary", () => {
    expect(hidHelperArgs({ IOS_SIM_HID_ARGS: " hid " })).toEqual(["hid"])
    expect(hidHelperArgs({ IOS_SIM_HID_ARGS: "hid --verbose" })).toEqual([
      "hid",
      "--verbose",
    ])
    expect(hidHelperArgs({})).toEqual([])
  })
})
