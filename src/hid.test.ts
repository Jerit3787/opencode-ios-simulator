import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  hidConnectionLost,
  hidHelperArgs,
  hidHelperPath,
  streamBinaryArgs,
  streamBinaryPath,
} from "./hid"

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

  it("selects the Rust Annex-B stream and leaves fMP4 on the bundled helper", () => {
    expect(streamBinaryPath({ IOS_SIM_STREAM_BIN: " /tmp/ios-sim-stream " })).toBe(
      "/tmp/ios-sim-stream",
    )
    expect(streamBinaryPath({}).endsWith(join("bin", "ios-sim-stream"))).toBe(true)
    expect(streamBinaryArgs({ IOS_SIM_STREAM_ARGS: " stream " })).toEqual(["stream"])
    expect(streamBinaryArgs({})).toEqual([])
  })

  it("finds stale or closed HID connections that need a fresh helper", () => {
    expect(hidConnectionLost(new Error("connectionClosed"))).toBe(true)
    expect(hidConnectionLost(new Error("The HID helper exited with 1"))).toBe(true)
    expect(hidConnectionLost(new Error("The HID helper detached."))).toBe(true)
    expect(hidConnectionLost(new Error("unknown op foo"))).toBe(false)
    expect(hidConnectionLost("no active touch")).toBe(false)
  })
})
