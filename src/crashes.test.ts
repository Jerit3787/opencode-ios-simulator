import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  findCrashReport,
  formatCrashReport,
  matchCrashReport,
  parseIps,
  reportBundleID,
  reportProcName,
} from "./crashes"

const report = {
  header: {
    app_name: "Planner",
    timestamp: "2026-11-24 15:45:25.00 +0800",
    bundleID: "com.example.Planner",
    name: "Planner",
  },
  body: {
    procName: "Planner",
    pid: 4242,
    captureTime: "2026-11-24 15:45:24.0000 +0800",
    bundleInfo: { CFBundleIdentifier: "com.example.Planner" },
    exception: {
      type: "EXC_BAD_ACCESS",
      signal: "SIGSEGV",
      codes: "0x0000000000000001",
    },
    faultingThread: 0,
    usedImages: [{ name: "Planner" }, { name: "libsystem_kernel.dylib" }],
    threads: [
      {
        triggered: true,
        id: 1,
        name: "Main Thread",
        frames: [
          {
            imageIndex: 0,
            imageOffset: 4096,
            symbol: "PlannerApp.body.getter",
            symbolLocation: 12,
            sourceFile: "/tmp/Planner/App.swift",
            sourceLine: 42,
          },
          { imageIndex: 1, imageOffset: 256 },
        ],
      },
    ],
  },
}

function ips(value: unknown): string {
  return `${JSON.stringify((value as typeof report).header)}\n${JSON.stringify((value as typeof report).body)}`
}

describe("crash reports", () => {
  it("parses the header and body of an .ips file", () => {
    const parsed = parseIps(ips(report))
    expect(parsed?.body.pid).toBe(4242)
    expect(parsed && reportBundleID(parsed)).toBe("com.example.Planner")
    expect(parsed && reportProcName(parsed)).toBe("Planner")
  })

  it("rejects malformed reports", () => {
    expect(parseIps("{}")).toBeUndefined()
    expect(parseIps("{}\n{}")).toBeUndefined()
    expect(parseIps("not json")).toBeUndefined()
  })

  it("formats the header and crashed thread backtrace", () => {
    const parsed = parseIps(ips(report))!
    const text = formatCrashReport({
      ...parsed,
      path: "/tmp/Planner.ips",
      fileName: "Planner.ips",
      modifiedAt: 1,
      bundleID: "com.example.Planner",
      procName: "Planner",
    })
    expect(text).toContain("Crash report for Planner (com.example.Planner)")
    expect(text).toContain("EXC_BAD_ACCESS (SIGSEGV)")
    expect(text).toContain("Crashed thread 0 (Main Thread):")
    expect(text).toContain("#0 Planner PlannerApp.body.getter + 12 (App.swift:42)")
  })

  it("matches by bundle id and rejects reports before the capture", () => {
    const parsed = parseIps(ips(report))!
    expect(matchCrashReport(parsed, { bundleID: "com.example.Planner" })).toBe(true)
    expect(matchCrashReport(parsed, { bundleID: "com.example.Other" })).toBe(false)
    expect(
      matchCrashReport(parsed, {
        bundleID: "com.example.Planner",
        since: Date.parse("2026-11-24 16:00:00 +0800"),
      }),
    ).toBe(false)
  })

  it("finds the newest matching report in a directory", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-crash-"))
    await writeFile(join(directory, "Planner-1.ips"), ips(report))
    await writeFile(
      join(directory, "Other-1.ips"),
      ips({
        ...report,
        header: { ...report.header, bundleID: "com.example.Other" },
        body: {
          ...report.body,
          bundleInfo: { CFBundleIdentifier: "com.example.Other" },
        },
      }),
    )
    const found = await findCrashReport({
      bundleID: "com.example.Planner",
      directory,
    })
    expect(found?.fileName).toBe("Planner-1.ips")
    expect(await findCrashReport({ bundleID: "missing", directory })).toBeUndefined()
  })
})
