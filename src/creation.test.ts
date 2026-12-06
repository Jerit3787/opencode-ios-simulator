import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  androidSelectionDefaults,
  creationChoicesStatus,
  defaultAndroidName,
  defaultIosName,
  deviceTypesForRuntime,
  iosSelectionDefaults,
  isAndroidCreationReady,
  isCreationNameValid,
  isIosCreationReady,
  systemImageLabel,
  mergeCreationChoices,
  validateCreateDeviceInput,
  type DeviceCreationOptions,
  type IosRuntimeOption,
} from "./creation"
import {
  CreateDeviceInputSchema,
  DeviceCreationOptionsInputSchema,
  DeviceCreationOptionsSchema,
} from "./rpc"

const RUNTIMES: IosRuntimeOption[] = [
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
      {
        id: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
        name: "iPhone Duo",
      },
    ],
  },
  {
    id: "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
    name: "iOS 27.2",
    version: "27.2",
    build: "24B91014",
    deviceTypes: [
      {
        id: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
        name: "iPhone Duo",
      },
    ],
  },
]

describe("creation helpers", () => {
  it("filters device types to the selected runtime", () => {
    expect(
      deviceTypesForRuntime(
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
        RUNTIMES,
      ).map((deviceType) => deviceType.name),
    ).toEqual(["iPhone Duo"])
  })

  it("defaults the iOS name to the chosen device type", () => {
    expect(
      defaultIosName(
        RUNTIMES,
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      ),
    ).toBe("iPhone 18 Pro")
  })

  it("classifies loading, form, error, and empty choices", () => {
    expect(creationChoicesStatus(true, OPTIONS, "ios")).toBe("loading")
    expect(creationChoicesStatus(false, undefined, "ios")).toBe("loading")
    expect(creationChoicesStatus(false, OPTIONS, "ios")).toBe("form")
    expect(creationChoicesStatus(false, OPTIONS, "android")).toBe("form")
    expect(
      creationChoicesStatus(
        false,
        {
          ios: [],
          android: { images: [], devices: [] },
          iosError: "simctl missing",
        },
        "ios",
      ),
    ).toBe("error")
    expect(
      creationChoicesStatus(
        false,
        {
          ios: [],
          android: { images: [], devices: [], error: "SDK missing" },
        },
        "android",
      ),
    ).toBe("error")
    expect(
      creationChoicesStatus(
        false,
        { ios: [], android: { images: [], devices: [] } },
        "ios",
      ),
    ).toBe("empty")
    expect(
      creationChoicesStatus(
        false,
        { ios: [], android: { images: [], devices: [] } },
        "android",
      ),
    ).toBe("empty")
  })

  it("formats system-image ids for display", () => {
    expect(
      systemImageLabel(
        "system-images;android-37.0;google_apis_playstore;arm64-v8a",
      ),
    ).toBe("Android 37.0 · Play Store · arm64-v8a")
    expect(
      systemImageLabel("system-images;android-36;google_apis;x86_64"),
    ).toBe("Android 36 · Google APIs · x86_64")
    expect(
      systemImageLabel("system-images;android-35;default;arm64-v8a"),
    ).toBe("Android 35 · AOSP · arm64-v8a")
    expect(systemImageLabel("system-images;android-35;custom_tag;x86_64")).toBe(
      "Android 35 · custom tag · x86_64",
    )
    expect(systemImageLabel("not-an-image")).toBe("not-an-image")
  })

  it("validates creation names", () => {
    expect(isCreationNameValid("")).toBe(false)
    expect(isCreationNameValid("   ")).toBe(false)
    expect(isCreationNameValid("Phone")).toBe(true)
    expect(isCreationNameValid("x".repeat(64))).toBe(true)
    expect(isCreationNameValid("x".repeat(65))).toBe(false)
  })

  it("merges one platform's choices without dropping the other", () => {
    const previous: DeviceCreationOptions = {
      ios: RUNTIMES,
      android: {
        images: ["system-images;android-36;google_apis;arm64-v8a"],
        devices: [{ id: "pixel_9", name: "Pixel 9" }],
      },
      iosError: "old error",
    }
    const mergedIos = mergeCreationChoices(previous, "ios", {
      ios: [RUNTIMES[0]!],
      android: { images: [], devices: [] },
    })
    expect(mergedIos.ios).toHaveLength(1)
    expect(mergedIos.android.images).toEqual([
      "system-images;android-36;google_apis;arm64-v8a",
    ])
    expect(mergedIos.iosError).toBeUndefined()

    const mergedAndroid = mergeCreationChoices(mergedIos, "android", {
      ios: [],
      android: {
        images: ["system-images;android-37.0;google_apis_playstore;arm64-v8a"],
        devices: [{ id: "pixel_9", name: "Pixel 9" }],
      },
    })
    expect(mergedAndroid.ios).toHaveLength(1)
    expect(mergedAndroid.android.images).toEqual([
      "system-images;android-37.0;google_apis_playstore;arm64-v8a",
    ])
  })

  it("keeps an iOS listing error until an iOS load succeeds", () => {
    const errored = mergeCreationChoices(undefined, "ios", {
      ios: [],
      android: { images: [], devices: [] },
      iosError: "simctl missing",
    })
    expect(errored.iosError).toBe("simctl missing")
    const afterAndroid = mergeCreationChoices(errored, "android", {
      ios: [],
      android: { images: ["image"], devices: [] },
    })
    expect(afterAndroid.iosError).toBe("simctl missing")
    const recovered = mergeCreationChoices(afterAndroid, "ios", {
      ios: RUNTIMES,
      android: { images: [], devices: [] },
    })
    expect(recovered.iosError).toBeUndefined()
  })

  it("makes Android names safe and unique", () => {
    expect(defaultAndroidName({ id: "pixel_9", name: "Pixel 9" }, [])).toBe(
      "Pixel_9",
    )
    expect(
      defaultAndroidName({ id: "pixel_9", name: "Pixel 9" }, ["Pixel_9"]),
    ).toBe("Pixel_9_2")
    expect(defaultAndroidName(undefined, [])).toBe("Android_AVD")
  })
})

const OPTIONS: DeviceCreationOptions = {
  ios: RUNTIMES,
  android: {
    images: ["system-images;android-37.0;google_apis_playstore;arm64-v8a"],
    devices: [{ id: "pixel_9", name: "Pixel 9" }],
  },
}

describe("create-device validation", () => {
  it("accepts a valid iOS choice", () => {
    expect(
      validateCreateDeviceInput(
        {
          platform: "ios",
          name: "My Phone",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId:
            "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        },
        OPTIONS,
      ),
    ).toBeUndefined()
  })

  it("rejects a stale iOS runtime or device type", () => {
    expect(
      validateCreateDeviceInput(
        {
          platform: "ios",
          name: "My Phone",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-99-9",
          deviceTypeId:
            "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        },
        OPTIONS,
      ),
    ).toBe("That iOS runtime or device type is no longer available.")
    expect(
      validateCreateDeviceInput(
        {
          platform: "ios",
          name: "My Phone",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPad",
        },
        OPTIONS,
      ),
    ).toBe("That iOS runtime or device type is no longer available.")
  })

  it("rejects empty or oversized names", () => {
    expect(
      validateCreateDeviceInput(
        {
          platform: "ios",
          name: "   ",
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId:
            "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        },
        OPTIONS,
      ),
    ).toBe("Name must be between 1 and 64 characters.")
    expect(
      validateCreateDeviceInput(
        {
          platform: "ios",
          name: "x".repeat(65),
          runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
          deviceTypeId:
            "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
        },
        OPTIONS,
      ),
    ).toBe("Name must be between 1 and 64 characters.")
  })

  it("accepts a valid Android choice and rejects stale values", () => {
    expect(
      validateCreateDeviceInput(
        {
          platform: "android",
          name: "Pixel_9",
          image:
            "system-images;android-37.0;google_apis_playstore;arm64-v8a",
          deviceId: "pixel_9",
        },
        OPTIONS,
      ),
    ).toBeUndefined()
    expect(
      validateCreateDeviceInput(
        {
          platform: "android",
          name: "Pixel_9",
          image: "system-images;android-99;google_apis;arm64-v8a",
          deviceId: "pixel_9",
        },
        OPTIONS,
      ),
    ).toBe("That Android system image or device profile is no longer available.")
    expect(
      validateCreateDeviceInput(
        {
          platform: "android",
          name: "Pixel_9",
          image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
          deviceId: "pixel_99",
        },
        OPTIONS,
      ),
    ).toBe("That Android system image or device profile is no longer available.")
  })
})

describe("create-device RPC schema", () => {
  const decode = Schema.decodeUnknownSync(CreateDeviceInputSchema)

  it("decodes both platform inputs", () => {
    expect(
      decode({
        platform: "ios",
        name: "Probe",
        runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      }),
    ).toEqual({
      platform: "ios",
      name: "Probe",
      runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
    })
    expect(
      decode({
        platform: "android",
        name: "Pixel_9",
        image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
        deviceId: "pixel_9",
      }),
    ).toEqual({
      platform: "android",
      name: "Pixel_9",
      image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
      deviceId: "pixel_9",
    })
  })

  it("decodes an optional platform scope and both option outputs", () => {
    const decodeInput = Schema.decodeUnknownSync(DeviceCreationOptionsInputSchema)
    expect(decodeInput({ sessionID: "session-1" })).toEqual({
      sessionID: "session-1",
    })
    expect(decodeInput({ sessionID: "session-1", platform: "android" })).toEqual({
      sessionID: "session-1",
      platform: "android",
    })
    expect(() =>
      decodeInput({ sessionID: "session-1", platform: "watchos" }),
    ).toThrow()

    const decodeOptions = Schema.decodeUnknownSync(DeviceCreationOptionsSchema)
    expect(
      decodeOptions({
        ios: [],
        android: { images: ["image"], devices: [{ id: "pixel_9", name: "Pixel 9" }] },
        iosError: "simctl missing",
        platform: "ios",
      }),
    ).toEqual({
      ios: [],
      android: { images: ["image"], devices: [{ id: "pixel_9", name: "Pixel 9" }] },
      iosError: "simctl missing",
      platform: "ios",
    })
  })

  it("rejects incomplete inputs", () => {
    expect(() =>
      decode({
        platform: "ios",
        name: "Probe",
        deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      }),
    ).toThrow()
    expect(() =>
      decode({
        platform: "android",
        name: "Pixel_9",
        deviceId: "pixel_9",
      }),
    ).toThrow()
  })
})

describe("dialog selection defaults", () => {
  it("prefers a generic iOS runtime with the most device types", () => {
    expect(iosSelectionDefaults(RUNTIMES)).toEqual({
      runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      name: "iPhone 18 Pro",
    })
    expect(iosSelectionDefaults([RUNTIMES[1]!, RUNTIMES[0]!])).toEqual({
      runtimeId: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      deviceTypeId: "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      name: "iPhone 18 Pro",
    })
    expect(iosSelectionDefaults([])).toBeUndefined()
  })

  it("selects Android defaults and avoids duplicate names", () => {
    expect(
      androidSelectionDefaults(
        ["system-images;android-37.0;google_apis_playstore;arm64-v8a"],
        [
          { id: "ai_glasses_displayless", name: "Audio Glasses" },
          { id: "pixel", name: "Pixel" },
          { id: "pixel_9", name: "Pixel 9" },
        ],
        ["Pixel_9"],
      ),
    ).toEqual({
      image: "system-images;android-37.0;google_apis_playstore;arm64-v8a",
      deviceId: "pixel_9",
      name: "Pixel_9_2",
    })
    expect(androidSelectionDefaults([], [], [])).toBeUndefined()
  })

  it("checks whether the current selections can be created", () => {
    expect(
      isIosCreationReady(
        RUNTIMES,
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro",
      ),
    ).toBe(true)
    expect(
      isIosCreationReady(
        RUNTIMES,
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
        "com.apple.CoreSimulator.SimDeviceType.iPad",
      ),
    ).toBe(false)
    expect(
      isAndroidCreationReady(
        ["system-images;android-37.0;google_apis_playstore;arm64-v8a"],
        [{ id: "pixel_9", name: "Pixel 9" }],
        "system-images;android-37.0;google_apis_playstore;arm64-v8a",
        "pixel_9",
      ),
    ).toBe(true)
    expect(isAndroidCreationReady([], [], "", "")).toBe(false)
  })
})
