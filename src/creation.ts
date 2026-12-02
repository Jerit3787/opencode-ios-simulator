import type { AndroidDeviceProfile } from "./android/types"

export type IosDeviceTypeOption = {
  id: string
  name: string
}

export type IosRuntimeOption = {
  id: string
  name: string
  version: string
  build: string
  deviceTypes: readonly IosDeviceTypeOption[]
}

export type AndroidCreationOptions = {
  images: readonly string[]
  devices: readonly AndroidDeviceProfile[]
  error?: string
}

export type DeviceCreationOptions = {
  ios: readonly IosRuntimeOption[]
  android: AndroidCreationOptions
  iosError?: string
  platform?: "ios" | "android"
}

export type CreateDeviceInput =
  | {
      platform: "ios"
      name: string
      runtimeId: string
      deviceTypeId: string
    }
  | {
      platform: "android"
      name: string
      image: string
      deviceId: string
    }

export function deviceTypesForRuntime(
  runtimeId: string,
  runtimes: readonly IosRuntimeOption[],
): readonly IosDeviceTypeOption[] {
  return runtimes.find((runtime) => runtime.id === runtimeId)?.deviceTypes ?? []
}

export function defaultIosName(
  runtimes: readonly IosRuntimeOption[],
  runtimeId: string,
  deviceTypeId: string,
): string {
  return (
    deviceTypesForRuntime(runtimeId, runtimes).find(
      (deviceType) => deviceType.id === deviceTypeId,
    )?.name ?? "New Simulator"
  )
}

export function iosSelectionDefaults(
  runtimes: readonly IosRuntimeOption[],
): { runtimeId: string; deviceTypeId: string; name: string } | undefined {
  const runtime = runtimes.reduce<IosRuntimeOption | undefined>(
    (best, entry) =>
      entry.deviceTypes.length > 0 &&
      (best === undefined || entry.deviceTypes.length > best.deviceTypes.length)
        ? entry
        : best,
    undefined,
  )
  const deviceType = runtime?.deviceTypes[0]
  if (!runtime || !deviceType) return undefined
  return {
    runtimeId: runtime.id,
    deviceTypeId: deviceType.id,
    name: deviceType.name,
  }
}

export function androidSelectionDefaults(
  images: readonly string[],
  devices: readonly AndroidDeviceProfile[],
  existing: readonly string[],
): { image: string; deviceId: string; name: string } | undefined {
  const image = images[0]
  const device =
    devices.find(
      (entry) => entry.id === "pixel_9" || /^pixel 9$/i.test(entry.name.trim()),
    ) ??
    devices.find((entry) => /pixel/i.test(`${entry.id} ${entry.name}`)) ??
    devices[0]
  if (!image || !device) return undefined
  return {
    image,
    deviceId: device.id,
    name: defaultAndroidName(device, existing),
  }
}

export function isIosCreationReady(
  runtimes: readonly IosRuntimeOption[],
  runtimeId: string,
  deviceTypeId: string,
): boolean {
  return deviceTypesForRuntime(runtimeId, runtimes).some(
    (deviceType) => deviceType.id === deviceTypeId,
  )
}

export function isAndroidCreationReady(
  images: readonly string[],
  devices: readonly AndroidDeviceProfile[],
  image: string,
  deviceId: string,
): boolean {
  return (
    images.includes(image) &&
    devices.some((device) => device.id === deviceId)
  )
}

export type CreationChoicesStatus = "loading" | "form" | "error" | "empty"

export function creationChoicesStatus(
  loading: boolean,
  choices: DeviceCreationOptions | undefined,
  platform: "ios" | "android",
): CreationChoicesStatus {
  if (!choices || loading) return "loading"
  const error = platform === "ios" ? choices.iosError : choices.android.error
  if (error) return "error"
  const count =
    platform === "ios" ? choices.ios.length : choices.android.images.length
  return count === 0 ? "empty" : "form"
}

export function systemImageLabel(id: string): string {
  const parts = id.split(";")
  if (parts[0] !== "system-images" || parts.length < 4) return id
  const [, api, tag, abi] = parts
  const version = api.replace(/^android-/, "")
  const tags: Record<string, string> = {
    default: "AOSP",
    google_apis: "Google APIs",
    google_apis_playstore: "Play Store",
    google_apis_playstore_ps16k: "Play Store (16 KB)",
  }
  const name = tags[tag] ?? tag.replace(/_/g, " ")
  return `Android ${version} · ${name} · ${abi}`
}

export function isCreationNameValid(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= 1 && trimmed.length <= 64
}

export function mergeCreationChoices(
  previous: DeviceCreationOptions | undefined,
  platform: "ios" | "android",
  next: DeviceCreationOptions,
): DeviceCreationOptions {
  const base: DeviceCreationOptions = previous ?? {
    ios: [],
    android: { images: [], devices: [] },
  }
  const kind = next.platform ?? base.platform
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

export function validateCreateDeviceInput(
  input: CreateDeviceInput,
  options: DeviceCreationOptions,
): string | undefined {
  const name = input.name.trim()
  if (name.length < 1 || name.length > 64) {
    return "Name must be between 1 and 64 characters."
  }
  if (input.platform === "ios") {
    const runtime = options.ios.find((entry) => entry.id === input.runtimeId)
    if (
      !runtime ||
      !runtime.deviceTypes.some(
        (deviceType) => deviceType.id === input.deviceTypeId,
      )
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

export function defaultAndroidName(
  device: AndroidDeviceProfile | undefined,
  existing: readonly string[],
): string {
  const cleaned = (device?.name ?? "")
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
