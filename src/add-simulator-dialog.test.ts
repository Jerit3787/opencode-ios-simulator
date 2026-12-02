import { createComponent } from "solid-js"
import { renderToString } from "solid-js/web"
import { describe, expect, it } from "vitest"
import { AddSimulatorDialog } from "./add-simulator-dialog"
import type { DeviceCreationOptions } from "./creation"

const handlers = {
  onClose: () => {},
  onPlatformChange: () => {},
  onCreate: () => {},
  onOpenSimulatorApp: () => {},
}

function render(
  platform: "ios" | "android",
  choices: DeviceCreationOptions,
): string {
  return renderToString(() =>
    createComponent(AddSimulatorDialog, {
      open: true,
      platform,
      choices,
      existingNames: [],
      loading: false,
      submitting: false,
      ...handlers,
    }),
  )
}

describe("AddSimulatorDialog states", () => {
  it("shows an Android SDK error instead of the no-images guidance", () => {
    const html = render("android", {
      ios: [],
      android: { images: [], devices: [], error: "SDK missing" },
    })
    expect(html).toContain("SDK missing")
    expect(html).not.toContain("No Android system images installed")
    expect(html).toContain("Close")
  })

  it("shows the no-images guidance with a close action when Android is empty", () => {
    const html = render("android", {
      ios: [],
      android: { images: [], devices: [] },
    })
    expect(html).toContain("No Android system images installed")
    expect(html).toContain("sdkmanager")
    expect(html).toContain("Close")
  })

  it("shows an iOS listing error without the install-runtime guidance", () => {
    const html = render("ios", {
      ios: [],
      android: { images: [], devices: [] },
      iosError: "simctl missing",
    })
    expect(html).toContain("simctl missing")
    expect(html).not.toContain("Install one in Xcode")
    expect(html).toContain("Close")
  })

  it("disables Add when the name is empty", () => {
    const html = render("ios", {
      ios: [
        {
          id: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          name: "iOS 27.2",
          version: "27.2",
          build: "24B8117",
          deviceTypes: [
            {
              id: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
              name: "iPhone 18 Pro",
            },
          ],
        },
      ],
      android: { images: [], devices: [] },
    })
    const add = /<button[^>]*>Add<\/button>/.exec(html)?.[0]
    expect(add).toBeDefined()
    expect(add).toContain("disabled")
  })
})
