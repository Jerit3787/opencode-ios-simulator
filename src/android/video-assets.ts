import { fileURLToPath } from "node:url"

export const SCRCPY_VERSION = "4.0"
export const SCRCPY_SERVER_SHA256 =
  "84924bd564a1eb6089c872c7521f968058977f91f5ff02514a8c74aff3210f3a"

export function scrcpyServerPath(): string {
  return fileURLToPath(
    new URL("../../vendor/scrcpy/scrcpy-server-v4.0", import.meta.url),
  )
}
