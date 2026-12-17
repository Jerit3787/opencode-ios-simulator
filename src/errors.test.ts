import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const { errorText } = requireGui("../gui/errors.js") as any

describe("errorText (gui/errors.js)", () => {
  it("uses an Error message", () => {
    expect(errorText(new Error("attach failed"))).toBe("attach failed")
  })

  it("keeps a string error", () => {
    expect(errorText("attach failed")).toBe("attach failed")
  })

  it("reads a plain RPC error object", () => {
    expect(errorText({ message: "Unsupported protobuf wire type 1." })).toBe(
      "Unsupported protobuf wire type 1.",
    )
    expect(
      errorText({ defect: { message: "The emulator stopped sending frames." } }),
    ).toBe("The emulator stopped sending frames.")
  })

  it("falls back to compact JSON for an unknown object", () => {
    expect(errorText({ status: 500, reason: "Screenshot" })).toBe(
      '{"status":500,"reason":"Screenshot"}',
    )
  })

  it("does not loop on a self-referencing cause", () => {
    const error: Record<string, unknown> = {}
    error.cause = error
    expect(errorText(error)).toBe("[object Object]")
  })
})
