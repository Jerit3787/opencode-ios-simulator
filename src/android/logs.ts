export type AndroidLogLevel = "debug" | "info" | "default" | "error" | "fault"

export type AndroidLogEntry = {
  ts: number
  time: string
  pid: number
  tid: number
  level: AndroidLogLevel
  tag: string
  message: string
}

export type AndroidLogFilter = {
  tail?: number
  since?: string
  level?: AndroidLogLevel
  filter?: string
  pid?: number
}

const LEVELS: Record<string, AndroidLogLevel> = {
  V: "debug",
  D: "debug",
  I: "info",
  W: "default",
  E: "error",
  F: "fault",
}

const RANK: Record<AndroidLogLevel, number> = {
  debug: 0,
  info: 1,
  default: 2,
  error: 3,
  fault: 4,
}

const LINE =
  /^(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s+(\d+)\s+(\d+)\s+([VDIWEF])\s+([^:]{0,256}?)\s*: ?(.*)$/

export function parseAndroidLogLine(
  line: string,
  now = Date.now(),
): AndroidLogEntry | undefined {
  const match = LINE.exec(line.trimEnd())
  if (!match) return undefined
  const [, month, day, hour, minute, second, ms, pid, tid, priority, tag, message] =
    match
  const nowDate = new Date(now)
  let year = nowDate.getFullYear()
  let date = new Date(
    year,
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(ms),
  )
  if (date.getTime() > now + 86_400_000) {
    year -= 1
    date = new Date(
      year,
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
      Number(ms),
    )
  }
  if (!Number.isFinite(date.getTime())) return undefined
  return {
    ts: date.getTime(),
    time: `${hour}:${minute}:${second}.${ms}`,
    pid: Number(pid),
    tid: Number(tid),
    level: LEVELS[priority] ?? "default",
    tag: tag.trim(),
    message,
  }
}

export function parseAndroidLogs(
  text: string,
  now = Date.now(),
): AndroidLogEntry[] {
  const entries: AndroidLogEntry[] = []
  for (const line of text.split(/\r?\n/)) {
    const entry = parseAndroidLogLine(line, now)
    if (entry) entries.push(entry)
  }
  return entries
}

function parseSince(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function filterAndroidLogs(
  entries: AndroidLogEntry[],
  options: AndroidLogFilter,
): AndroidLogEntry[] {
  const since = parseSince(options.since)
  const min = options.level ? RANK[options.level] : RANK.info
  const filter = options.filter?.trim().toLowerCase()
  const matched = entries.filter((entry) => {
    if (options.pid !== undefined && entry.pid !== options.pid) return false
    if (RANK[entry.level] < min) return false
    if (since !== undefined && entry.ts <= since) return false
    if (filter) {
      const haystack = `${entry.tag}\n${entry.message}`.toLowerCase()
      if (!haystack.includes(filter)) return false
    }
    return true
  })
  const tail = Math.min(1000, Math.max(1, Math.trunc(options.tail ?? 100)))
  return matched.slice(-tail)
}

const LETTER: Record<AndroidLogLevel, string> = {
  debug: "D",
  info: "I",
  default: "W",
  error: "E",
  fault: "F",
}

export function formatAndroidLogs(entries: AndroidLogEntry[]): string {
  return entries
    .map(
      (entry) =>
        `${entry.time} ${LETTER[entry.level]}/${entry.tag || "?"} [${entry.pid}]: ${entry.message}`,
    )
    .join("\n")
}

export type AndroidCrash = {
  bundleID?: string
  pid: number
  capturedAt: number
  text: string
}

function crashProcessName(
  entries: AndroidLogEntry[],
  index: number,
  pid: number,
): string | undefined {
  for (let next = index + 1; next < entries.length; next += 1) {
    const line = entries[next]!
    if (line.pid !== pid) break
    if (line.tag !== "AndroidRuntime") continue
    if (!line.message.startsWith("Process: ")) continue
    return line.message.slice("Process: ".length).split(",")[0]!.trim()
  }
  return undefined
}

export function findAndroidCrash(
  entries: AndroidLogEntry[],
  options: { bundleID?: string; pid?: number } = {},
): AndroidCrash | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!
    if (options.pid !== undefined && entry.pid !== options.pid) continue
    if (
      entry.tag !== "AndroidRuntime" ||
      !entry.message.startsWith("FATAL EXCEPTION")
    ) {
      continue
    }
    if (options.bundleID && options.pid === undefined) {
      const processName = crashProcessName(entries, index, entry.pid)
      if (processName !== options.bundleID) continue
    }
    const lines = [entry.message]
    let other = 0
    for (let next = index + 1; next < entries.length; next += 1) {
      const line = entries[next]!
      if (line.pid !== entry.pid) break
      if (line.tag !== "AndroidRuntime") {
        other += 1
        if (other >= 3) break
        continue
      }
      other = 0
      if (lines.length < 200) lines.push(line.message)
    }
    const header = [
      `Process: ${options.bundleID ?? "the app"}${entry.pid > 0 ? ` [${entry.pid}]` : ""}`,
      "Kind: uncaught exception",
      `Time: ${new Date(entry.ts).toISOString()}`,
      "",
    ]
    return {
      ...(options.bundleID ? { bundleID: options.bundleID } : {}),
      pid: entry.pid,
      capturedAt: entry.ts,
      text: [...header, ...lines].join("\n"),
    }
  }
  return undefined
}
