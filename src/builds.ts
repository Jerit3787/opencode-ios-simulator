import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdir } from "node:fs/promises"
import {
  buildArguments,
  findBuiltApp,
  parseBuildSettings,
  runCommand,
  type SimulatorBuildOptions,
} from "./simctl"

const MAX_OUTPUT = 120_000
const MAX_ERRORS = 20

export type BuildStatus = "running" | "succeeded" | "failed"

export type BuildRecord = {
  id: string
  status: BuildStatus
  scheme: string
  configuration: string
  startedAt: number
  finishedAt?: number
  durationMs?: number
  appPath?: string
  bundleID?: string
  errors: string[]
  output: string
  exitCode?: number
}

export type BuildChild = {
  stdout: NodeJS.ReadableStream
  stderr: NodeJS.ReadableStream
  on(event: "close", listener: (code: number | null) => void): unknown
  on(event: "error", listener: (error: Error) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}

export type BuildSpawn = (
  command: string,
  args: string[],
  options?: Record<string, unknown>,
) => BuildChild

export type BuildResolveApp = (
  options: SimulatorBuildOptions,
) => Promise<{ appPath: string; bundleID?: string } | undefined>

type InternalRecord = BuildRecord & {
  child?: BuildChild
  waiters: Set<() => void>
}

export function parseBuildErrors(text: string): string[] {
  const errors: string[] = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    const match =
      /^(?:.*?:\d+(?::\d+)?:\s*)?(?:fatal )?error:\s*(.+)$/i.exec(trimmed) ??
      /^(?:[A-Za-z0-9_.-]+:\s*)(?:fatal )?error:\s*(.+)$/i.exec(trimmed)
    if (!match) continue
    const value = match[1]!.trim().slice(0, 2000)
    if (!value || seen.has(value)) continue
    seen.add(value)
    errors.push(value)
    if (errors.length >= MAX_ERRORS) break
  }
  return errors
}

function appendOutput(record: InternalRecord, chunk: string): void {
  const next = `${record.output}${chunk}`
  record.output = next.length > MAX_OUTPUT ? next.slice(-MAX_OUTPUT) : next
  const found = parseBuildErrors(chunk)
  if (found.length === 0) return
  const seen = new Set(record.errors)
  for (const error of found) {
    if (seen.has(error)) continue
    seen.add(error)
    record.errors.push(error)
  }
  if (record.errors.length > MAX_ERRORS) {
    record.errors = record.errors.slice(-MAX_ERRORS)
  }
}

function finish(record: InternalRecord): void {
  record.finishedAt = Date.now()
  record.durationMs = record.finishedAt - record.startedAt
  record.child = undefined
  for (const waiter of record.waiters) waiter()
  record.waiters.clear()
}

function snapshot(record: InternalRecord): BuildRecord {
  return {
    id: record.id,
    status: record.status,
    scheme: record.scheme,
    configuration: record.configuration,
    startedAt: record.startedAt,
    errors: [...record.errors],
    output: record.output,
    ...(record.finishedAt === undefined ? {} : { finishedAt: record.finishedAt }),
    ...(record.durationMs === undefined ? {} : { durationMs: record.durationMs }),
    ...(record.appPath ? { appPath: record.appPath } : {}),
    ...(record.bundleID ? { bundleID: record.bundleID } : {}),
    ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
  }
}

export class BuildManager {
  private readonly records = new Map<string, InternalRecord>()
  private readonly spawn: BuildSpawn
  private readonly resolveApp: BuildResolveApp
  private readonly now: () => number

  constructor(
    private readonly options: {
      directory: string
      spawn?: BuildSpawn
      resolveApp?: BuildResolveApp
      now?: () => number
    },
  ) {
    this.spawn = options.spawn ?? (spawn as unknown as BuildSpawn)
    this.resolveApp = options.resolveApp ?? defaultResolveApp
    this.now = options.now ?? Date.now
  }

  async start(options: SimulatorBuildOptions): Promise<string> {
    const args = buildArguments(options, "build")
    await mkdir(options.derivedDataPath, { recursive: true })
    const id = `build-${this.now().toString(36)}-${randomUUID().slice(0, 8)}`
    const record: InternalRecord = {
      id,
      status: "running",
      scheme: options.scheme,
      configuration: options.configuration ?? "Debug",
      startedAt: this.now(),
      errors: [],
      output: "",
      waiters: new Set(),
    }
    this.records.set(id, record)

    let child: BuildChild
    try {
      child = this.spawn("xcrun", ["xcodebuild", ...args], {
        stdio: ["ignore", "pipe", "pipe"],
      })
    } catch (error) {
      record.status = "failed"
      record.errors.push(error instanceof Error ? error.message : String(error))
      finish(record)
      return id
    }
    record.child = child
    child.stdout.on("data", (chunk: Buffer | string) => {
      appendOutput(record, chunk.toString())
    })
    child.stderr.on("data", (chunk: Buffer | string) => {
      appendOutput(record, chunk.toString())
    })
    child.on("error", (error) => {
      if (record.status !== "running") return
      record.status = "failed"
      record.errors.push(error.message)
      finish(record)
    })
    child.on("close", (code) => {
      if (record.status !== "running") return
      record.exitCode = code ?? -1
      if (code !== 0) {
        record.status = "failed"
        if (record.errors.length === 0) {
          record.errors.push(`xcodebuild failed with exit ${code ?? "unknown"}.`)
        }
        finish(record)
        return
      }
      void this.resolveApp(options)
        .then((found) => {
          if (record.status !== "running") return
          if (!found) {
            record.status = "failed"
            record.errors.push("xcodebuild finished but no .app was found.")
            finish(record)
            return
          }
          record.appPath = found.appPath
          if (found.bundleID) record.bundleID = found.bundleID
          record.status = "succeeded"
          finish(record)
        })
        .catch((error: unknown) => {
          if (record.status !== "running") return
          record.status = "failed"
          record.errors.push(error instanceof Error ? error.message : String(error))
          finish(record)
        })
    })
    return id
  }

  async status(id: string, waitMs = 0): Promise<BuildRecord | undefined> {
    const record = this.records.get(id)
    if (!record) return undefined
    if (record.status === "running" && waitMs > 0) {
      await new Promise<void>((resolve) => {
        let settled = false
        const done = () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          record.waiters.delete(done)
          resolve()
        }
        const timer = setTimeout(done, waitMs)
        record.waiters.add(done)
      })
    }
    return snapshot(record)
  }

  dispose(): void {
    for (const record of this.records.values()) {
      try {
        record.child?.kill("SIGKILL")
      } catch {
        // Already gone.
      }
    }
  }
}

async function defaultResolveApp(
  options: SimulatorBuildOptions,
): Promise<{ appPath: string; bundleID?: string } | undefined> {
  const settings = await runCommand(
    "xcrun",
    ["xcodebuild", ...buildArguments(options, "showBuildSettings")],
    { timeoutMs: 120_000 },
  )
  if (settings.code !== 0) return undefined
  return findBuiltApp(options, parseBuildSettings(settings.stdout.toString()))
}
