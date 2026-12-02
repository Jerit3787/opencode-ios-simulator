import { describe, expect, it } from "vitest"
import { simulatorStyles } from "./styles"

function rule(selector: string): string {
  const start = simulatorStyles.indexOf(`${selector} {`)
  expect(start, `${selector} is missing`).toBeGreaterThan(-1)
  const end = simulatorStyles.indexOf("}", start)
  return simulatorStyles.slice(start, end + 1)
}

describe("simulator theme surfaces", () => {
  it("does not use theme tokens OpenCode does not define", () => {
    expect(simulatorStyles).not.toContain("--v2-background-bg-overlay")
  })

  it("gives the device picker the themed popover surface", () => {
    const picker = rule(".oc-sim-picker")
    expect(picker).toContain("var(--v2-background-bg-layer-01")
    expect(picker).toContain("var(--v2-elevation-overlay")
  })

  it("gives menus the themed popover surface", () => {
    const menu = rule(".oc-sim-menu-pop")
    expect(menu).toContain("var(--v2-background-bg-layer-01")
    expect(menu).toContain("var(--v2-elevation-overlay")
  })

  it("anchors the picker directly under the device row", () => {
    expect(rule(".oc-sim-device-row")).toContain("position: relative")
    const picker = rule(".oc-sim-picker")
    expect(picker).toContain("top: calc(100% + 13px)")
    expect(picker).not.toContain("top: 92px")
  })

  it("centers the busy pill over the device", () => {
    const busy = rule(".oc-sim-busy")
    expect(busy).toContain("left: 50%")
    expect(busy).toContain("transform: translateX(-50%)")
  })
})

describe("add simulator dialog", () => {
  it("uses the themed popover surface and sits inside the pane", () => {
    const dialog = rule(".oc-sim-add")
    expect(dialog).toContain("position: absolute")
    expect(dialog).toContain("var(--v2-background-bg-layer-01")
    expect(dialog).toContain("var(--v2-elevation-overlay")
  })

  it("covers the pane with a backdrop", () => {
    const backdrop = rule(".oc-sim-add-backdrop")
    expect(backdrop).toContain("position: absolute")
    expect(backdrop).toContain("inset: 0")
  })
})
