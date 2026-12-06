import { describe, expect, it } from "vitest"
import { RustAx, type RustAxCapture } from "./rust-ax"

const udid = process.env.IOS_SIM_AX_UDID
const binary = process.env.IOS_SIM_AX_BIN

describe.skipIf(!udid || !binary)("RustAx live", () => {
  it(
    "reads the Home tree and taps Settings through the serve client",
    async () => {
      const client = new RustAx(udid!, binary!)
      try {
        await client.ready()
        const doctor = await client.doctor()
        expect(doctor.frameworks).toMatchObject({ axp: "ok", coreSimulator: "ok" })

        const capture = (await client.describe(true)) as RustAxCapture
        expect(capture.snapshotID).toBeTruthy()
        const settings = (capture.rows ?? []).find((row) =>
          /^e\d+\|tap\|button\|Settings\|/.test(row),
        )
        expect(settings, `Settings row missing from:\n${(capture.rows ?? []).join("\n")}`).toBeDefined()

        const result = await client.tapRef(capture.snapshotID!, settings!.split("|")[0]!)
        expect(result.sentInput).toBe(true)
        expect(result.point).toBeTruthy()
      } finally {
        client.dispose()
      }
    },
    180_000,
  )
})
