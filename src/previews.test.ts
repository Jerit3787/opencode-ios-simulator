import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { collectPreviews, renderPreviewsPage, writePreviewsPage } from "./previews"

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0kAAAAASUVORK5CYII="

describe("Xcode previews page", () => {
  it("packs PNGs with their JSON and puts the requested preview first", async () => {
    const folder = await mkdtemp(join(tmpdir(), "opencode-previews-"))
    await writeFile(join(folder, "1.png"), Buffer.from(PNG, "base64"))
    await writeFile(
      join(folder, "1.json"),
      JSON.stringify({
        sourceFilePath: "/tmp/App/A.swift",
        previewDefinitionIndexInFile: 0,
        displayName: "A preview",
        sourceLineNumber: 10,
        renderedDestination: { deviceModelName: "iPhone 17" },
      }),
    )
    await writeFile(join(folder, "2.png"), Buffer.from(PNG, "base64"))
    await writeFile(
      join(folder, "2.json"),
      JSON.stringify({
        sourceFilePath: "/tmp/App/B.swift",
        previewDefinitionIndexInFile: 1,
        displayName: "B <script>",
        sourceLineNumber: 20,
      }),
    )

    const result = await writePreviewsPage({ folder, first: "B.swift:1" })
    expect(result).toMatchObject({ folder, count: 2 })
    const html = await readFile(join(folder, "index.html"), "utf8")
    expect(html).toContain("data:image/png;base64,")
    expect(html).toContain("B &lt;script&gt;")
    expect(html).not.toContain("B <script>")
    expect(html.indexOf("B &lt;script&gt;")).toBeLessThan(
      html.indexOf("A preview"),
    )
  })

  it("shows a PNG without JSON under its file name", async () => {
    const folder = await mkdtemp(join(tmpdir(), "opencode-previews-"))
    await writeFile(join(folder, "Orphan.png"), Buffer.from(PNG, "base64"))
    const items = await collectPreviews(folder)
    expect(items).toHaveLength(1)
    expect(items[0]?.title).toBe("Orphan")
    expect(items[0]?.metadata).toBeUndefined()
  })

  it("returns instructions instead of a page when there are no renders", async () => {
    const folder = await mkdtemp(join(tmpdir(), "opencode-previews-"))
    const result = await writePreviewsPage({ folder })
    expect(result).toEqual({ folder, count: 0 })
  })

  it("escapes titles in the standalone page", () => {
    const html = renderPreviewsPage([
      {
        pngPath: "/tmp/x.png",
        shownPath: "x.png",
        title: "<not a tag>",
        dark: false,
        order: 0,
        modifiedAt: 0,
        png: Buffer.from(PNG, "base64"),
      },
    ])
    expect(html).toContain("&lt;not a tag&gt;")
    expect(html).not.toContain("<not a tag>")
  })
})
