import { describe, expect, it } from "vitest"
import { AxeServe, axeSnapshotID, axeTapRef, type AxeCapture } from "./axe"

const udid = process.env.IOS_SIM_AXE_UDID

async function describeWhenReady(serve: AxeServe): Promise<AxeCapture> {
  let lastError: unknown
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      return (await serve.describe(true)) as AxeCapture
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1_000))
    }
  }
  throw lastError
}

describe.skipIf(!udid)("AXe live snapshots", () => {
  it(
    "stores the describe snapshot and refreshes it after a ref tap",
    async () => {
      const serve = new AxeServe(udid!)
      try {
        const described = await describeWhenReady(serve)
        const snapshotID = axeSnapshotID(described)
        expect(snapshotID).toBeTruthy()

        const rows = (described.rows ?? []) as string[]
        const settings = rows.find((row) => row.includes("|Settings|"))
        expect(settings, `Settings row missing from:\n${rows.join("\n")}`).toBeDefined()
        const ref = settings!.split("|")[0]
        expect(ref).toMatch(/^e\d+/)

        const replacement = await axeTapRef(udid!, snapshotID!, ref)
        expect(replacement?.snapshotID).toBeTruthy()
      } finally {
        serve.dispose()
      }
    },
    120_000,
  )
})
