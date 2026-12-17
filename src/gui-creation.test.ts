import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const guiCreation = requireGui("../gui/creation.js") as any

const RUNTIMES = [
  {
    id: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
    name: "iOS 27.2",
    version: "27.2",
    build: "24B8117",
    deviceTypes: [
      { id: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro", name: "iPhone 18 Pro" },
      { id: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo", name: "iPhone Duo" },
    ],
  },
  {
    id: "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
    name: "iOS 27.2",
    version: "27.2",
    build: "24B91014",
    deviceTypes: [
      { id: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo", name: "iPhone Duo" },
    ],
  },
]

const OPTIONS = {
  ios: RUNTIMES,
  android: {
    images: ["system-images;android-37.0;google_apis_playstore;arm64-v8a"],
    devices: [{ id: "pixel_9", name: "Pixel 9" }],
  },
}

describe("gui/creation helpers", () => {
  it("filters device types, picks defaults, and builds safe names", () => {
    expect(
      guiCreation
        .deviceTypesForRuntime(
          "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
          RUNTIMES,
        )
        .map((entry: any) => entry.name),
    ).toEqual(["iPhone Duo"])
    expect(guiCreation.iosSelectionDefaults(RUNTIMES)).toEqual({
      runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      name: "iPhone 18 Pro",
    })
    expect(
      guiCreation.androidSelectionDefaults(
        OPTIONS.android.images,
        OPTIONS.android.devices,
        ["Pixel_9"],
      ),
    ).toEqual({
      image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
      deviceId: "pixel_9",
      name: "Pixel_9_2",
    })
    expect(guiCreation.defaultAndroidName(undefined, [])).toBe("Android_AVD")
  })

  it("classifies choice states and formats system images", () => {
    expect(guiCreation.creationChoicesStatus(true, OPTIONS, "ios")).toBe("loading")
    expect(guiCreation.creationChoicesStatus(false, undefined, "ios")).toBe("loading")
    expect(guiCreation.creationChoicesStatus(false, OPTIONS, "ios")).toBe("form")
    expect(
      guiCreation.creationChoicesStatus(
        false,
        { ios: [], android: { images: [], devices: [] }, iosError: "simctl missing" },
        "ios",
      ),
    ).toBe("error")
    expect(
      guiCreation.creationChoicesStatus(
        false,
        { ios: [], android: { images: [], devices: [], error: "SDK missing" } },
        "android",
      ),
    ).toBe("error")
    expect(
      guiCreation.creationChoicesStatus(
        false,
        { ios: [], android: { images: [], devices: [] } },
        "ios",
      ),
    ).toBe("empty")
    expect(
      guiCreation.systemImageLabel("system-images;android-37.0;google_apis_playstore;arm64-v8a"),
    ).toBe("Android 37.0 · Play Store · arm64-v8a")
    expect(guiCreation.systemImageLabel("not-an-image")).toBe("not-an-image")
  })

  it("merges choices, validates names, and validates inputs", () => {
    const previous = {
      ios: RUNTIMES,
      android: {
        images: ["system-images;android-36;google_apis;arm64-v8a"],
        devices: [{ id: "pixel_9", name: "Pixel 9" }],
      },
      iosError: "old error",
    }
    const merged = guiCreation.mergeCreationChoices(previous, "android", OPTIONS)
    expect(merged.ios).toHaveLength(2)
    expect(merged.iosError).toBe("old error")
    const recovered = guiCreation.mergeCreationChoices(merged, "ios", OPTIONS)
    expect(recovered.iosError).toBeUndefined()
    expect(guiCreation.isCreationNameValid("")).toBe(false)
    expect(guiCreation.isCreationNameValid("   ")).toBe(false)
    expect(guiCreation.isCreationNameValid("x".repeat(64))).toBe(true)
    expect(guiCreation.isCreationNameValid("x".repeat(65))).toBe(false)
    expect(
      guiCreation.validateCreateDeviceInput(
        {
          platform: "ios",
          name: "My Phone",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        },
        OPTIONS,
      ),
    ).toBeUndefined()
    expect(
      guiCreation.validateCreateDeviceInput(
        {
          platform: "android",
          name: "My AVD",
          image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
          deviceId: "pixel_9",
        },
        OPTIONS,
      ),
    ).toBeUndefined()
    expect(
      guiCreation.validateCreateDeviceInput(
        { platform: "android", name: "My AVD", image: "missing", deviceId: "pixel_9" },
        OPTIONS,
      ),
    ).toContain("no longer available")
  })
})
