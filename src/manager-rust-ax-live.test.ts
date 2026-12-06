import { describe, expect, it } from "vitest"
import { SimulatorManager } from "./manager"

const udid = process.env.IOS_SIM_AX_UDID
const binary = process.env.IOS_SIM_AX_BIN

describe.skipIf(!udid || !binary)("SimulatorManager Rust AX live", () => {
  it(
    "describes and taps a ref through the manager",
    async () => {
      const manager = new SimulatorManager()
      try {
        await manager.attach({ udid: udid!, boot: false })

        const text = await manager.describe(true)
        const capture = JSON.parse(text) as {
          snapshotID?: string
          rows?: string[]
        }
        expect(capture.snapshotID).toBeTruthy()
        const settings = (capture.rows ?? []).find((row) =>
          /^e\d+\|tap\|button\|Settings\|/.test(row),
        )
        expect(
          settings,
          `Settings row missing from:\n${(capture.rows ?? []).join("\n")}`,
        ).toBeDefined()

        const result = (await manager.tapTarget({
          ref: settings!.split("|")[0]!,
        })) as { sentInput?: boolean; point?: { x: number; y: number } }
        expect(result.sentInput).toBe(true)
        expect(result.point).toBeTruthy()
      } finally {
        manager.dispose()
      }
    },
    240_000,
  )
})
