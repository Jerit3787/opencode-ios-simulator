import { describe, expect, it } from "vitest"
import { comparisonKey, withReadScreen } from "./read-screen"
import type { SimulatorManager } from "./manager"

describe("read_screen", () => {
  it("ignores volatile snapshot ids and countdowns", () => {
    const first = '{"expiresInSeconds":59,"snapshotID":"A","rows":["Home"]}'
    const second = '{"expiresInSeconds":58,"snapshotID":"B","rows":["Home"]}'
    expect(comparisonKey(first)).toBe(comparisonKey(second))
    expect(comparisonKey('{"rows":["Home"]}')).not.toBe(
      comparisonKey('{"rows":["Settings"]}'),
    )
  })

  it("keeps the input result when the tree cannot be read", async () => {
    const manager = {
      describe: async () => {
        throw new Error("AXe is unavailable")
      },
    } as unknown as SimulatorManager
    const text = await withReadScreen(manager, "Tapped.", true, 30)
    expect(text).toContain("Tapped.")
    expect(text).toContain("Accessibility tree unavailable: AXe is unavailable")
  })
})
