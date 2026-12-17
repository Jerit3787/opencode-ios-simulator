// Device-creation helpers, ported from src/creation.ts for the CommonJS GUI.

/** @typedef {{ id: string, name: string }} IosDeviceTypeOption */
/** @typedef {{ id: string, name: string, version: string, build: string, deviceTypes: readonly IosDeviceTypeOption[] }} IosRuntimeOption */
/** @typedef {{ id: string, name: string }} AndroidDeviceProfile */
/** @typedef {{ images: readonly string[], devices: readonly AndroidDeviceProfile[], error?: string }} AndroidCreationOptions */
/** @typedef {{ ios: readonly IosRuntimeOption[], android: AndroidCreationOptions, iosError?: string, platform?: "ios" | "android" }} DeviceCreationOptions */
/**
 * @typedef {{ platform: "ios", name: string, runtimeId: string, deviceTypeId: string } | { platform: "android", name: string, image: string, deviceId: string }} CreateDeviceInput
 */

/**
 * @param {string} runtimeId
 * @param {readonly IosRuntimeOption[]} runtimes
 * @returns {readonly IosDeviceTypeOption[]}
 */
function deviceTypesForRuntime(runtimeId, runtimes) {
  const runtime = runtimes.find((entry) => entry.id === runtimeId)
  return runtime ? runtime.deviceTypes : []
}

/**
 * @param {readonly IosRuntimeOption[]} runtimes
 * @param {string} runtimeId
 * @param {string} deviceTypeId
 */
function defaultIosName(runtimes, runtimeId, deviceTypeId) {
  const deviceType = deviceTypesForRuntime(runtimeId, runtimes).find(
    (entry) => entry.id === deviceTypeId,
  )
  return deviceType ? deviceType.name : "New Simulator"
}

/**
 * @param {readonly IosRuntimeOption[]} runtimes
 * @returns {{ runtimeId: string, deviceTypeId: string, name: string } | undefined}
 */
function iosSelectionDefaults(runtimes) {
  /** @type {IosRuntimeOption | undefined} */
  let runtime
  for (const entry of runtimes) {
    if (entry.deviceTypes.length === 0) continue
    if (runtime === undefined || entry.deviceTypes.length > runtime.deviceTypes.length) {
      runtime = entry
    }
  }
  const deviceType = runtime && runtime.deviceTypes[0]
  if (!runtime || !deviceType) return undefined
  return {
    runtimeId: runtime.id,
    deviceTypeId: deviceType.id,
    name: deviceType.name,
  }
}

/**
 * @param {AndroidDeviceProfile | undefined} device
 * @param {readonly string[]} existing
 */
function defaultAndroidName(device, existing) {
  const cleaned = (device && device.name ? device.name : "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
  const base = cleaned === "" ? "Android_AVD" : cleaned
  if (!existing.includes(base)) return base
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}_${suffix}`
    if (!existing.includes(candidate)) return candidate
  }
}

/**
 * @param {readonly string[]} images
 * @param {readonly AndroidDeviceProfile[]} devices
 * @param {readonly string[]} existing
 * @returns {{ image: string, deviceId: string, name: string } | undefined}
 */
function androidSelectionDefaults(images, devices, existing) {
  const image = images[0]
  const device =
    devices.find(
      (entry) => entry.id === "pixel_9" || /^pixel 9$/i.test(entry.name.trim()),
    ) ||
    devices.find((entry) => /pixel/i.test(`${entry.id} ${entry.name}`)) ||
    devices[0]
  if (!image || !device) return undefined
  return {
    image,
    deviceId: device.id,
    name: defaultAndroidName(device, existing),
  }
}

/**
 * @param {readonly IosRuntimeOption[]} runtimes
 * @param {string} runtimeId
 * @param {string} deviceTypeId
 */
function isIosCreationReady(runtimes, runtimeId, deviceTypeId) {
  return deviceTypesForRuntime(runtimeId, runtimes).some(
    (deviceType) => deviceType.id === deviceTypeId,
  )
}

/**
 * @param {readonly string[]} images
 * @param {readonly AndroidDeviceProfile[]} devices
 * @param {string} image
 * @param {string} deviceId
 */
function isAndroidCreationReady(images, devices, image, deviceId) {
  return (
    images.includes(image) &&
    devices.some((device) => device.id === deviceId)
  )
}

/** @typedef {"loading" | "form" | "error" | "empty"} CreationChoicesStatus */

/**
 * @param {boolean} loading
 * @param {DeviceCreationOptions | undefined} choices
 * @param {"ios" | "android"} platform
 * @returns {CreationChoicesStatus}
 */
function creationChoicesStatus(loading, choices, platform) {
  if (!choices || loading) return "loading"
  const error = platform === "ios" ? choices.iosError : choices.android.error
  if (error) return "error"
  const count = platform === "ios" ? choices.ios.length : choices.android.images.length
  return count === 0 ? "empty" : "form"
}

/** @param {string} id */
function systemImageLabel(id) {
  const parts = id.split(";")
  if (parts[0] !== "system-images" || parts.length < 4) return id
  const api = parts[1]
  const tag = parts[2]
  const abi = parts[3]
  const version = api.replace(/^android-/, "")
  /** @type {Record<string, string>} */
  const tags = {
    default: "AOSP",
    google_apis: "Google APIs",
    google_apis_playstore: "Play Store",
    google_apis_playstore_ps16k: "Play Store (16 KB)",
  }
  const name = tags[tag] || tag.replace(/_/g, " ")
  return `Android ${version} · ${name} · ${abi}`
}

/** @param {string} name */
function isCreationNameValid(name) {
  const trimmed = name.trim()
  return trimmed.length >= 1 && trimmed.length <= 64
}

/**
 * @param {DeviceCreationOptions | undefined} previous
 * @param {"ios" | "android"} platform
 * @param {DeviceCreationOptions} next
 * @returns {DeviceCreationOptions}
 */
function mergeCreationChoices(previous, platform, next) {
  const base = previous || { ios: [], android: { images: [], devices: [] } }
  const kind = next.platform || base.platform
  if (platform === "ios") {
    return {
      ios: next.ios,
      android: base.android,
      ...(kind ? { platform: kind } : {}),
      ...(next.iosError ? { iosError: next.iosError } : {}),
    }
  }
  return {
    ios: base.ios,
    android: next.android,
    ...(base.iosError ? { iosError: base.iosError } : {}),
    ...(kind ? { platform: kind } : {}),
  }
}

/**
 * @param {CreateDeviceInput} input
 * @param {DeviceCreationOptions} options
 * @returns {string | undefined}
 */
function validateCreateDeviceInput(input, options) {
  const name = input.name.trim()
  if (name.length < 1 || name.length > 64) {
    return "Name must be between 1 and 64 characters."
  }
  if (input.platform === "ios") {
    const runtime = options.ios.find((entry) => entry.id === input.runtimeId)
    if (
      !runtime ||
      !runtime.deviceTypes.some((deviceType) => deviceType.id === input.deviceTypeId)
    ) {
      return "That iOS runtime or device type is no longer available."
    }
    return undefined
  }
  if (
    !options.android.images.includes(input.image) ||
    !options.android.devices.some((device) => device.id === input.deviceId)
  ) {
    return "That Android system image or device profile is no longer available."
  }
  return undefined
}

module.exports = {
  androidSelectionDefaults,
  creationChoicesStatus,
  defaultAndroidName,
  defaultIosName,
  deviceTypesForRuntime,
  iosSelectionDefaults,
  isAndroidCreationReady,
  isCreationNameValid,
  isIosCreationReady,
  mergeCreationChoices,
  systemImageLabel,
  validateCreateDeviceInput,
}
