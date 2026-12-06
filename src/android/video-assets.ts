import { fileURLToPath } from "node:url"

export const SCRCPY_VERSION = "5.0.1"
export const SCRCPY_SERVER_SHA256 =
  "764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536"

export function scrcpyServerPath(): string {
  return fileURLToPath(
    new URL("../../vendor/scrcpy/scrcpy-server-v5.0.1", import.meta.url),
  )
}
