import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const {
  LIFECYCLE_SUCCESS_TITLES,
  isRenamingMode,
  lifecycleDialogCopy,
} = requireGui("../gui/lifecycle.js") as any

describe("gui/lifecycle copy", () => {
  it("describes rename without a warning", () => {
    expect(lifecycleDialogCopy("rename", "Docs iPhone")).toMatchObject({
      title: "Rename simulator",
      action: "Rename",
      destructive: false,
    })
    expect(lifecycleDialogCopy("rename", "Docs iPhone").warning).toBeUndefined()
  })

  it("describes AVD rename without a warning", () => {
    expect(lifecycleDialogCopy("rename_avd", "planner_phone")).toMatchObject({
      title: "Rename Android emulator",
      action: "Rename",
      destructive: false,
    })
  })

  it("warns that erase, wipe, and delete cannot be undone", () => {
    for (const mode of ["erase", "wipe_avd", "delete", "delete_avd"]) {
      const copy = lifecycleDialogCopy(mode, "Docs iPhone")
      expect(copy.destructive).toBe(true)
      expect(copy.warning).toContain("undo")
    }
  })

  it("keeps the destructive action labels and success toasts", () => {
    expect(lifecycleDialogCopy("erase", "iPhone 17").action).toBe("Erase")
    expect(lifecycleDialogCopy("wipe_avd", "planner_phone")).toMatchObject({
      title: "Wipe Android emulator",
      action: "Wipe data",
    })
    expect(lifecycleDialogCopy("delete_avd", "planner_phone")).toMatchObject({
      title: "Delete Android emulator",
      action: "Delete AVD",
    })
    expect(lifecycleDialogCopy("delete", "iPhone 17").title).toBe("Delete simulator")
    expect(LIFECYCLE_SUCCESS_TITLES).toMatchObject({
      rename: "Simulator renamed",
      rename_avd: "Android emulator renamed",
      erase: "Simulator erased",
      delete: "Simulator deleted",
      wipe_avd: "Android emulator wiped",
      delete_avd: "Android emulator deleted",
    })
    expect(isRenamingMode("rename")).toBe(true)
    expect(isRenamingMode("rename_avd")).toBe(true)
    expect(isRenamingMode("erase")).toBe(false)
  })
})
