import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { hidHelperPath } from "./hid"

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
})
