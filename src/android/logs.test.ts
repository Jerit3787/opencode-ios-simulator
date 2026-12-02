import { describe, expect, it } from "vitest"
import {
  filterAndroidLogs,
  findAndroidCrash,
  formatAndroidLogs,
  parseAndroidLogs,
} from "./logs"

const SAMPLE = [
  "11-27 10:00:00.123  1234  1250 D MyApp: debugging detail",
  "11-27 10:00:00.200  1234  1250 I MyApp: started",
  "11-27 10:00:00.300  1234  1250 W MyApp: slow frame",
  "11-27 10:00:00.400  1234  1250 E MyApp: request failed",
  "11-27 10:00:01.000  1234  1250 E AndroidRuntime: FATAL EXCEPTION: main",
  "11-27 10:00:01.001  1234  1250 E AndroidRuntime: Process: com.example.App, PID: 1234",
  "11-27 10:00:01.002  1234  1250 E AndroidRuntime: java.lang.NullPointerException",
  "11-27 10:00:01.003  1234  1250 E AndroidRuntime: \tat com.example.App.main(App.kt:10)",
  "11-27 10:00:01.004  9999  9999 I Other: unrelated",
].join("\n")

describe("Android logcat parsing", () => {
  it("reads threadtime lines and priorities", () => {
    const entries = parseAndroidLogs(SAMPLE, Date.parse("2026-11-27T12:00:00Z"))
    expect(entries).toHaveLength(9)
    expect(entries[0]).toMatchObject({
      pid: 1234,
      tid: 1250,
      level: "debug",
      tag: "MyApp",
      message: "debugging detail",
    })
    expect(entries[3]).toMatchObject({
      level: "error",
      message: "request failed",
    })
  })

  it("filters by minimum level, substring, and tail", () => {
    const entries = parseAndroidLogs(SAMPLE, Date.parse("2026-11-27T12:00:00Z"))
    const errors = filterAndroidLogs(entries, { level: "error" })
    expect(errors.map((entry) => entry.message)).toContain("request failed")
    const filtered = filterAndroidLogs(entries, {
      filter: "FRAME",
      level: "debug",
    })
    expect(filtered.map((entry) => entry.message)).toEqual(["slow frame"])
    const tail = filterAndroidLogs(entries, { level: "debug", tail: 2 })
    expect(tail).toHaveLength(2)
  })

  it("formats entries with level and tag", () => {
    const entries = parseAndroidLogs(SAMPLE, Date.parse("2026-11-27T12:00:00Z"))
    expect(formatAndroidLogs([entries[2]!])).toBe(
      "10:00:00.300 W/MyApp [1234]: slow frame",
    )
  })

  it("extracts a FATAL EXCEPTION block for the app pid", () => {
    const entries = parseAndroidLogs(SAMPLE, Date.parse("2026-11-27T12:00:00Z"))
    const crash = findAndroidCrash(entries, {
      bundleID: "com.example.App",
      pid: 1234,
    })
    expect(crash?.text).toContain("FATAL EXCEPTION: main")
    expect(crash?.text).toContain("java.lang.NullPointerException")
    expect(crash?.text).not.toContain("unrelated")
  })

  it("matches a dead app's fatal block by its Process line", () => {
    const entries = parseAndroidLogs(SAMPLE, Date.parse("2026-11-27T12:00:00Z"))
    const crash = findAndroidCrash(entries, { bundleID: "com.example.App" })
    expect(crash?.text).toContain("Process: com.example.App [1234]")
    expect(crash?.text).toContain("java.lang.NullPointerException")
  })

  it("ignores a newer crash from another app", () => {
    const sample = [
      "11-27 10:00:01.000  1234  1250 E AndroidRuntime: FATAL EXCEPTION: main",
      "11-27 10:00:01.001  1234  1250 E AndroidRuntime: Process: com.example.App, PID: 1234",
      "11-27 10:00:01.002  1234  1250 E AndroidRuntime: java.lang.NullPointerException",
      "11-27 10:00:02.000  9999  9999 E AndroidRuntime: FATAL EXCEPTION: main",
      "11-27 10:00:02.001  9999  9999 E AndroidRuntime: Process: com.other.App, PID: 9999",
      "11-27 10:00:02.002  9999  9999 E AndroidRuntime: java.lang.IllegalStateException",
    ].join("\n")
    const entries = parseAndroidLogs(sample, Date.parse("2026-11-27T12:00:00Z"))
    expect(findAndroidCrash(entries, { bundleID: "com.example.App" })?.text).toContain(
      "java.lang.NullPointerException",
    )
    expect(findAndroidCrash(entries)?.text).toContain(
      "java.lang.IllegalStateException",
    )
  })
})
