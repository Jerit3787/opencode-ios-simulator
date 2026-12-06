import { createComponent } from "solid-js"
import { renderToString } from "solid-js/web"
import { describe, expect, it } from "vitest"
import {
  DeviceLifecycleDialog,
  lifecycleDialogCopy,
  type DeviceLifecycleMode,
} from "./device-lifecycle-dialog"

const handlers = {
  onClose: () => {},
  onSubmit: () => {},
}

function render(
  mode: DeviceLifecycleMode,
  deviceName = "iPhone 17",
  submitting = false,
  error?: string,
): string {
  return renderToString(() =>
    createComponent(DeviceLifecycleDialog, {
      open: true,
      mode,
      deviceName,
      submitting,
      error,
      ...handlers,
    }),
  )
}

describe("lifecycleDialogCopy", () => {
  it("describes rename without a warning", () => {
    expect(lifecycleDialogCopy("rename", "Docs iPhone")).toMatchObject({
      title: "Rename simulator",
      action: "Rename",
      destructive: false,
    })
    expect(lifecycleDialogCopy("rename", "Docs iPhone").warning).toBeUndefined()
  })

  it("warns that erase, wipe, and delete cannot be undone", () => {
    for (const mode of ["erase", "wipe_avd", "delete", "delete_avd"] as const) {
      const copy = lifecycleDialogCopy(mode, "Docs iPhone")
      expect(copy.destructive).toBe(true)
      expect(copy.warning).toContain("undo")
    }
  })

  it("describes AVD rename without a warning", () => {
    expect(lifecycleDialogCopy("rename_avd", "planner_phone")).toMatchObject({
      title: "Rename Android emulator",
      action: "Rename",
      destructive: false,
    })
  })
})

describe("DeviceLifecycleDialog", () => {
  it("renders a rename form and a disabled action while the name is empty", () => {
    const html = render("rename")
    expect(html).toContain("Rename simulator")
    expect(html).toContain('class="oc-sim-add-input"')
    expect(html).toContain("iPhone 17")
    expect(html).toContain("Rename")
    const rename = /<button[^>]*>Rename<\/button>/.exec(html)?.[0]
    expect(rename).toContain("disabled")
  })

  it("renders erase with a destructive confirmation", () => {
    const html = render("erase")
    expect(html).toContain("Erase simulator")
    expect(html).toContain("every app, file and setting")
    expect(html).toContain("can’t undo this")
    expect(html).toContain('data-destructive="true"')
  })

  it("renders both delete variants with the right action label", () => {
    const ios = render("delete")
    expect(ios).toContain("Delete simulator")
    expect(ios).toContain(">Delete</button>")
    const android = render("delete_avd", "planner_phone")
    expect(android).toContain("Delete Android emulator")
    expect(android).toContain("planner_phone")
    expect(android).toContain(">Delete AVD</button>")
  })

  it("renders AVD rename and wipe with the right controls", () => {
    const rename = render("rename_avd", "planner_phone")
    expect(rename).toContain("Rename Android emulator")
    expect(rename).toContain('class="oc-sim-add-input"')
    expect(rename).toContain("planner_phone")
    expect(rename).toContain(">Rename</button>")
    const wipe = render("wipe_avd", "planner_phone")
    expect(wipe).toContain("Wipe Android emulator")
    expect(wipe).toContain("every app, file and setting")
    expect(wipe).toContain(">Wipe data</button>")
    expect(wipe).toContain('data-destructive="true"')
  })

  it("shows the busy label and an error", () => {
    const html = render("erase", "iPhone 17", true, "shutdown failed")
    expect(html).toContain("Erasing…")
    expect(html).toContain("shutdown failed")
  })
})
