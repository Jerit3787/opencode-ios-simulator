import { createHash } from "node:crypto"
import { readFile, stat } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import {
  SCRCPY_SERVER_SHA256,
  SCRCPY_VERSION,
  scrcpyServerPath,
} from "./video-assets"

describe("scrcpy assets", () => {
  it("vendors the pinned 5.0.1 server", async () => {
    expect(SCRCPY_VERSION).toBe("5.0.1")
    const bytes = await readFile(scrcpyServerPath())
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      SCRCPY_SERVER_SHA256,
    )
    expect((await stat(scrcpyServerPath())).size).toBe(733930)
  })

  it("ships the vendor folder in the package", async () => {
    const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
      files: string[]
    }
    expect(manifest.files).toContain("vendor")
  })
})
