import { describe, expect, it } from "vitest"
import { HidHelper } from "./hid"

const udid = process.env.IOS_SIM_HID_UDID
const binary = process.env.IOS_SIM_HID_BIN

describe.skipIf(!udid || !binary)("Rust HID live", () => {
  it(
    "drives the helper through the TypeScript client",
    async () => {
      const helper = new HidHelper(udid!)
      try {
        await helper.ready()
        expect(helper.liveTouch).toBe(true)

        await helper.ping()
        await helper.button("home")
        await helper.tap(20, 20)
        await helper.swipe(200, 600, 200, 200, 0.2)
        await helper.key(40)
        await helper.keyCombo([227], 40)
        await helper.touchDown(100, 100)
        await helper.touchMove(120, 120)
        await helper.touchUp(120, 120)
        await helper.touchPath([
          { x: 100, y: 100 },
          { x: 140, y: 140, dtMs: 16 },
          { x: 180, y: 180, dtMs: 16 },
        ])
        await helper.touch2Path([
          { x1: 100, y1: 300, x2: 300, y2: 300 },
          { x1: 120, y1: 320, x2: 320, y2: 320, dtMs: 16 },
        ])
        await helper.volume("up")
        await helper.volume("down")
        await helper.orientation("landscapeLeft")
        await helper.orientation("portrait")
        await helper.keyboard(true)
        await helper.slowAnimations(false)

        await expect(helper.posture()).rejects.toThrow(/no hinge/i)
      } finally {
        helper.dispose()
      }
    },
    180_000,
  )
})
