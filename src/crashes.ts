import { readdir, readFile, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, join } from "node:path"

export type IpsHeader = {
  app_name?: string
  timestamp?: string
  bundleID?: string
  name?: string
  bug_type?: string
  os_version?: string
  [key: string]: unknown
}

export type IpsFrame = {
  imageIndex?: number
  imageOffset?: number
  symbol?: string
  symbolLocation?: number
  sourceFile?: string
  sourceLine?: number
  [key: string]: unknown
}

export type IpsThread = {
  triggered?: boolean
  id?: number
  queue?: string
  name?: string
  frames?: IpsFrame[]
  [key: string]: unknown
}

export type IpsBody = {
  procName?: string
  pid?: number
  captureTime?: string
  procLaunch?: string
  bundleInfo?: {
    CFBundleIdentifier?: string
    CFBundleExecutable?: string
    CFBundleShortVersionString?: string
    CFBundleVersion?: string
  }
  exception?: {
    type?: string
    signal?: string
    codes?: string
    [key: string]: unknown
  }
  termination?: {
    namespace?: string
    indicator?: string
    byProc?: string
    [key: string]: unknown
  }
  faultingThread?: number
  threads?: IpsThread[]
  usedImages?: Array<{
    name?: string
    path?: string
    base?: number
    [key: string]: unknown
  }>
  [key: string]: unknown
}

export type IpsReport = {
  header: IpsHeader
  body: IpsBody
}

export type CrashReportMatch = IpsReport & {
  path: string
  fileName: string
  modifiedAt: number
  capturedAt?: number
  bundleID?: string
  procName?: string
}

export function parseIps(text: string): IpsReport | undefined {
  const newline = text.indexOf("\n")
  if (newline < 0) return undefined
  let header: unknown
  let body: unknown
  try {
    header = JSON.parse(text.slice(0, newline))
    body = JSON.parse(text.slice(newline + 1))
  } catch {
    return undefined
  }
  if (!isRecord(header) || !isRecord(body)) return undefined
  const typedHeader = header as IpsHeader
  const typedBody = body as IpsBody
  const identifiesApp =
    typeof typedHeader.bundleID === "string" ||
    typeof typedHeader.app_name === "string" ||
    typeof typedBody.procName === "string" ||
    typeof typedBody.bundleInfo?.CFBundleIdentifier === "string"
  return identifiesApp ? { header: typedHeader, body: typedBody } : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function reportBundleID(report: IpsReport): string | undefined {
  const fromHeader = report.header.bundleID
  if (typeof fromHeader === "string" && fromHeader !== "") return fromHeader
  const fromBody = report.body.bundleInfo?.CFBundleIdentifier
  return typeof fromBody === "string" && fromBody !== "" ? fromBody : undefined
}

export function reportProcName(report: IpsReport): string | undefined {
  if (typeof report.body.procName === "string" && report.body.procName !== "") {
    return report.body.procName
  }
  if (typeof report.header.app_name === "string" && report.header.app_name !== "") {
    return report.header.app_name
  }
  return typeof report.header.name === "string" ? report.header.name : undefined
}

export function reportCapturedAt(report: IpsReport): number | undefined {
  for (const value of [report.body.captureTime, report.header.timestamp]) {
    if (typeof value !== "string" || value === "") continue
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function parseTimestamp(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function frameSymbol(
  frame: IpsFrame,
  report: IpsReport,
): { image: string; symbol: string } {
  const image =
    report.body.usedImages?.[frame.imageIndex ?? -1]?.name ??
    (typeof report.body.usedImages?.[frame.imageIndex ?? -1]?.path === "string"
      ? basename(report.body.usedImages[frame.imageIndex ?? -1]!.path!)
      : "???")
  const symbol =
    typeof frame.symbol === "string" && frame.symbol !== ""
      ? frame.symbol
      : typeof frame.imageOffset === "number"
        ? `+0x${frame.imageOffset.toString(16)}`
        : "?"
  const location =
    typeof frame.symbolLocation === "number"
      ? ` + ${frame.symbolLocation}`
      : ""
  const source =
    typeof frame.sourceFile === "string" && frame.sourceFile !== ""
      ? ` (${basename(frame.sourceFile)}${typeof frame.sourceLine === "number" ? `:${frame.sourceLine}` : ""})`
      : ""
  return {
    image: typeof image === "string" ? image : "???",
    symbol: `${symbol}${location}${source}`,
  }
}

export function formatCrashReport(
  report: CrashReportMatch,
  options: { device?: string; previous?: boolean; maxFrames?: number } = {},
): string {
  const bundle = report.bundleID ?? "the app"
  const name = report.procName ? `${report.procName} (${bundle})` : bundle
  const device = options.device ? ` on ${options.device}` : ""
  const previous = options.previous
    ? ", from a PREVIOUS run before this launch"
    : ""
  const exception = report.body.exception
  const exceptionText = exception
    ? [
        exception.type,
        exception.signal ? `(${exception.signal})` : "",
        exception.codes ? `codes ${exception.codes}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "unknown exception"
  const captured = report.capturedAt
    ? new Date(report.capturedAt).toISOString()
    : undefined
  const lines = [
    `Crash report for ${name}${device}${previous}.`,
    `File: ${report.path}`,
    `Captured: ${captured ?? "unknown"}${report.body.pid ? ` — pid ${report.body.pid}` : ""}`,
    `Exception: ${exceptionText}`,
    report.body.termination?.indicator
      ? `Termination: ${report.body.termination.indicator}${report.body.termination.byProc ? ` by ${report.body.termination.byProc}` : ""}`
      : "",
  ].filter(Boolean)

  const threads = Array.isArray(report.body.threads) ? report.body.threads : []
  let index = report.body.faultingThread
  if (typeof index !== "number" || index < 0 || index >= threads.length) {
    index = threads.findIndex((thread) => thread.triggered === true)
  }
  const thread = index >= 0 ? threads[index] : undefined
  if (!thread) {
    lines.push("Crashed thread: not identified in the report.")
    return lines.join("\n")
  }
  const title = thread.name ?? thread.queue
  lines.push(`Crashed thread ${index}${title ? ` (${title})` : ""}:`)
  const frames = Array.isArray(thread.frames) ? thread.frames : []
  const limit = Math.min(frames.length, options.maxFrames ?? 40)
  for (let frameIndex = 0; frameIndex < limit; frameIndex += 1) {
    const frame = frames[frameIndex]!
    const { image, symbol } = frameSymbol(frame, report)
    lines.push(`  #${frameIndex} ${image} ${symbol}`)
  }
  if (frames.length > limit) {
    lines.push(`  (+${frames.length - limit} more frames, see the report file)`)
  }
  return lines.join("\n")
}

export function matchCrashReport(
  report: IpsReport,
  options: { bundleID?: string; procName?: string; since?: number },
): boolean {
  if (options.since !== undefined) {
    const captured = reportCapturedAt(report)
    if (captured !== undefined && captured < options.since - 2_000) return false
  }
  if (options.bundleID) {
    return reportBundleID(report) === options.bundleID
  }
  if (options.procName) {
    return reportProcName(report) === options.procName
  }
  return true
}

export function crashReportDirectory(home = homedir()): string {
  return join(home, "Library", "Logs", "DiagnosticReports")
}

export async function findCrashReport(options: {
  bundleID?: string
  procName?: string
  since?: number
  directory?: string
  limit?: number
}): Promise<CrashReportMatch | undefined> {
  const directory = options.directory ?? crashReportDirectory()
  let entries: string[]
  try {
    entries = await readdir(directory)
  } catch {
    return undefined
  }
  const files = entries
    .filter((name) => name.endsWith(".ips") && !name.includes("/"))
    .slice(0, options.limit ?? 2_000)
  const candidates: Array<{ path: string; fileName: string; modifiedAt: number }> = []
  for (const fileName of files) {
    const path = join(directory, fileName)
    try {
      const info = await stat(path)
      if (!info.isFile() || info.size > 4 * 1024 * 1024) continue
      if (options.since !== undefined && info.mtimeMs < options.since - 120_000) {
        continue
      }
      candidates.push({ path, fileName, modifiedAt: info.mtimeMs })
    } catch {
      continue
    }
  }
  candidates.sort((left, right) => right.modifiedAt - left.modifiedAt)
  for (const candidate of candidates) {
    let text: string
    try {
      text = await readFile(candidate.path, "utf8")
    } catch {
      continue
    }
    const parsed = parseIps(text)
    if (!parsed) continue
    if (!matchCrashReport(parsed, options)) continue
    return {
      ...parsed,
      path: candidate.path,
      fileName: candidate.fileName,
      modifiedAt: candidate.modifiedAt,
      capturedAt: reportCapturedAt(parsed),
      bundleID: reportBundleID(parsed),
      procName: reportProcName(parsed),
    }
  }
  return undefined
}

export function crashReportTimestamp(value: string | undefined): number | undefined {
  return parseTimestamp(value)
}
