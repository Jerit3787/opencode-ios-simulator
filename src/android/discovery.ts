import { readdir, readFile, stat } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import type {
  AndroidAvd,
  AndroidDiscovery,
  AndroidDisplay,
  AndroidRunning,
  AndroidToolsStatus,
} from "./types"

export type {
  AndroidAvd,
  AndroidDiscovery,
  AndroidDisplay,
  AndroidRunning,
  AndroidToolsStatus,
}

const MAX_DISCOVERY_BYTES = 64 * 1024

function values(text: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const index = line.indexOf("=")
    if (index <= 0) continue
    map.set(line.slice(0, index).trim(), line.slice(index + 1).trim())
  }
  return map
}

function normalizeSerial(serial: string): string {
  return /^\d+$/.test(serial) ? `emulator-${serial}` : serial
}

export function parseDiscovery(text: string): AndroidDiscovery | undefined {
  const map = values(text)
  const serial = map.get("port.serial")
  const avd = map.get("avd.name")
  const port = Number(map.get("grpc.port"))
  const token = map.get("grpc.token")
  if (!serial || !avd || !token) return undefined
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  return {
    serial: normalizeSerial(serial),
    avd,
    grpcPort: port,
    token,
  }
}

export function parseWmSize(
  output: string,
): { width: number; height: number } | undefined {
  const match =
    /Override size:\s*(\d+)x(\d+)/i.exec(output) ??
    /Physical size:\s*(\d+)x(\d+)/i.exec(output)
  if (!match) return undefined
  const width = Number(match[1])
  const height = Number(match[2])
  return width > 0 && height > 0 ? { width, height } : undefined
}

export function parseWmDensity(output: string): number | undefined {
  const match =
    /Override density:\s*(\d+)/i.exec(output) ??
    /Physical density:\s*(\d+)/i.exec(output)
  if (!match) return undefined
  const density = Number(match[1])
  return density > 0 ? density : undefined
}

export function runningDiscoveryDirs(
  home = homedir(),
  temp = tmpdir(),
): string[] {
  return [
    join(home, "Library", "Caches", "TemporaryItems", "avd", "running"),
    join(temp, "avd", "running"),
    join(home, ".android", "avd", "running"),
  ]
}

type Candidate = { path: string; mtimeMs: number }

async function candidates(directory: string): Promise<Candidate[]> {
  let names: string[]
  try {
    names = await readdir(directory)
  } catch {
    return []
  }
  const out: Candidate[] = []
  for (const name of names) {
    if (!name.endsWith(".ini")) continue
    const path = join(directory, name)
    try {
      const info = await stat(path)
      if (!info.isFile()) continue
      out.push({ path, mtimeMs: info.mtimeMs })
    } catch {
      // Removed while scanning.
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

export async function findDiscovery(
  dirs: string[],
  input: { serial: string; avd?: string },
): Promise<AndroidDiscovery | undefined> {
  const serial = normalizeSerial(input.serial)
  for (const directory of dirs) {
    for (const candidate of await candidates(directory)) {
      try {
        const info = await stat(candidate.path)
        if (!info.isFile() || info.size > MAX_DISCOVERY_BYTES) continue
        if ((info.mode & 0o077) !== 0) continue
        if (typeof process.getuid === "function" && info.uid !== process.getuid()) {
          continue
        }
        const pid = /(?:^|\/)pid_(\d+)\.ini$/.exec(candidate.path)?.[1]
        if (pid) {
          try {
            process.kill(Number(pid), 0)
          } catch (error) {
            // EPERM means the process exists but belongs to another user.
            if ((error as NodeJS.ErrnoException).code !== "EPERM") continue
          }
        }
        const discovery = parseDiscovery(await readFile(candidate.path, "utf8"))
        if (!discovery || discovery.serial !== serial) continue
        if (input.avd && discovery.avd !== input.avd) continue
        return discovery
      } catch {
        // Unreadable or removed while scanning.
      }
    }
  }
  return undefined
}
