import { readdir, readFile, stat, writeFile } from "node:fs/promises"
import { basename, join, relative, resolve } from "node:path"

const MAX_PNGS = 200
const MAX_DEPTH = 4
const MAX_PNG_BYTES = 8 * 1024 * 1024
const MAX_TOTAL_BYTES = 32 * 1024 * 1024
const MAX_METADATA_BYTES = 1024 * 1024

export type PreviewMetadata = {
  sourceFilePath?: string
  previewDefinitionIndexInFile?: number
  displayName?: string
  sourceLineNumber?: number
  renderedDestination?: {
    platformName?: string
    systemVersion?: string
    deviceModelName?: string
  }
  previewVariantOverrides?: Record<string, string>
  previewCanvasControlOverrides?: {
    groupItemIndex?: number
    timelineIndex?: number
    toggleState?: boolean
  }
  previewLocalizationOverride?: string
  previewSnapshotPath?: string
}

export type PreviewItem = {
  pngPath: string
  shownPath: string
  metadata?: PreviewMetadata
  title: string
  source?: string
  detail?: string
  dark: boolean
  order: number
  modifiedAt: number
  png?: Buffer
}

type Found = {
  pngPath: string
  modifiedAt: number
}

async function findPngs(folder: string): Promise<Found[]> {
  const found: Found[] = []
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || found.length >= MAX_PNGS) return
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      if (found.length >= MAX_PNGS) return
      if (entry.name.startsWith(".")) continue
      if (entry.isSymbolicLink()) continue
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        await walk(path, depth + 1)
        continue
      }
      if (!entry.isFile() || !/\.png$/i.test(entry.name)) continue
      const info = await stat(path).catch(() => undefined)
      if (!info || info.size <= 0 || info.size > MAX_PNG_BYTES) continue
      found.push({ pngPath: path, modifiedAt: info.mtimeMs })
    }
  }
  await walk(folder, 0)
  return found
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function text(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value !== "" && value.length <= max
    ? value
    : undefined
}

function integer(value: unknown, max: number): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max
    ? value
    : undefined
}

function parseMetadata(value: unknown): PreviewMetadata | undefined {
  const data = record(value)
  const sourceFilePath = text(data.sourceFilePath, 1024)
  if (!sourceFilePath || !sourceFilePath.toLowerCase().endsWith(".swift")) {
    return undefined
  }
  const destination = record(data.renderedDestination)
  const canvas = record(data.previewCanvasControlOverrides)
  const variants = record(data.previewVariantOverrides)
  return {
    sourceFilePath,
    ...(integer(data.previewDefinitionIndexInFile, 9999) === undefined
      ? {}
      : {
          previewDefinitionIndexInFile: integer(
            data.previewDefinitionIndexInFile,
            9999,
          )!,
        }),
    ...(text(data.displayName, 120)
      ? { displayName: text(data.displayName, 120)! }
      : {}),
    ...(integer(data.sourceLineNumber, 999999) === undefined
      ? {}
      : { sourceLineNumber: integer(data.sourceLineNumber, 999999)! }),
    ...(Object.keys(destination).length > 0
      ? {
          renderedDestination: {
            ...(text(destination.platformName, 30)
              ? { platformName: text(destination.platformName, 30)! }
              : {}),
            ...(text(destination.systemVersion, 30)
              ? { systemVersion: text(destination.systemVersion, 30)! }
              : {}),
            ...(text(destination.deviceModelName, 60)
              ? { deviceModelName: text(destination.deviceModelName, 60)! }
              : {}),
          },
        }
      : {}),
    ...(Object.keys(variants).length > 0
      ? {
          previewVariantOverrides: Object.fromEntries(
            Object.entries(variants)
              .filter(
                (entry): entry is [string, string] =>
                  typeof entry[1] === "string" &&
                  entry[0].length <= 40 &&
                  entry[1].length <= 40,
              )
              .slice(0, 6),
          ),
        }
      : {}),
    ...(Object.keys(canvas).length > 0
      ? {
          previewCanvasControlOverrides: {
            ...(integer(canvas.groupItemIndex, 9999) === undefined
              ? {}
              : { groupItemIndex: integer(canvas.groupItemIndex, 9999)! }),
            ...(integer(canvas.timelineIndex, 9999) === undefined
              ? {}
              : { timelineIndex: integer(canvas.timelineIndex, 9999)! }),
            ...(typeof canvas.toggleState === "boolean"
              ? { toggleState: canvas.toggleState }
              : {}),
          },
        }
      : {}),
    ...(text(data.previewLocalizationOverride, 20)
      ? { previewLocalizationOverride: text(data.previewLocalizationOverride, 20)! }
      : {}),
    ...(text(data.previewSnapshotPath, 2048)
      ? { previewSnapshotPath: text(data.previewSnapshotPath, 2048)! }
      : {}),
  }
}

async function readMetadata(pngPath: string): Promise<PreviewMetadata | undefined> {
  const jsonPath = pngPath.replace(/\.png$/i, ".json")
  try {
    const info = await stat(jsonPath)
    if (info.size > MAX_METADATA_BYTES) return undefined
    return parseMetadata(JSON.parse(await readFile(jsonPath, "utf8")))
  } catch {
    return undefined
  }
}

function previewTitle(pngPath: string, metadata?: PreviewMetadata): string {
  return (
    metadata?.displayName ??
    basename(pngPath).replace(/\.png$/i, "")
  )
}

function sourceLabel(metadata?: PreviewMetadata): string | undefined {
  if (!metadata?.sourceFilePath) return undefined
  const file = basename(metadata.sourceFilePath)
  const index = metadata.previewDefinitionIndexInFile
  const line = metadata.sourceLineNumber
  return `${file}${index === undefined ? "" : `:${index}`}${line ? `:${line}` : ""}`
}

function detailLabel(metadata?: PreviewMetadata): string | undefined {
  const parts: string[] = []
  const destination = metadata?.renderedDestination
  if (destination?.deviceModelName) parts.push(destination.deviceModelName)
  const system = [destination?.platformName, destination?.systemVersion]
    .filter(Boolean)
    .join(" ")
  if (system) parts.push(system)
  if (metadata?.previewLocalizationOverride) parts.push(metadata.previewLocalizationOverride)
  const variants = Object.entries(metadata?.previewVariantOverrides ?? {})
    .filter(([key]) => key !== "Color Scheme")
    .map(([key, value]) => `${key}=${value}`)
  parts.push(...variants)
  const canvas = metadata?.previewCanvasControlOverrides
  if (canvas?.groupItemIndex !== undefined) parts.push(`item ${canvas.groupItemIndex}`)
  if (canvas?.timelineIndex !== undefined) parts.push(`timeline ${canvas.timelineIndex}`)
  if (canvas?.toggleState !== undefined) {
    parts.push(canvas.toggleState ? "toggle on" : "toggle off")
  }
  return parts.length > 0 ? parts.join(" · ") : undefined
}

function parseFirst(value: string | undefined): { file: string; index?: number } | undefined {
  if (!value) return undefined
  const match = /^(.+?\.swift)(?::(\d+))?$/i.exec(value.trim())
  if (!match) return undefined
  return {
    file: basename(match[1]!),
    ...(match[2] === undefined ? {} : { index: Number(match[2]) }),
  }
}

function isFirst(item: PreviewItem, first: ReturnType<typeof parseFirst>): boolean {
  if (!first || !item.metadata?.sourceFilePath) return false
  if (basename(item.metadata.sourceFilePath) !== first.file) return false
  if (first.index === undefined) return true
  return item.metadata.previewDefinitionIndexInFile === first.index
}

export async function collectPreviews(
  folder: string,
  first?: string,
): Promise<PreviewItem[]> {
  const root = resolve(folder)
  const found = await findPngs(root)
  const wanted = parseFirst(first)
  const items: PreviewItem[] = []
  let total = 0
  for (const file of found) {
    if (total >= MAX_TOTAL_BYTES) break
    let png: Buffer | undefined
    try {
      png = await readFile(file.pngPath)
    } catch {
      continue
    }
    if (png.length > MAX_PNG_BYTES || total + png.length > MAX_TOTAL_BYTES) continue
    const metadata = await readMetadata(file.pngPath)
    total += png.length
    const dark = /^dark/i.test(metadata?.previewVariantOverrides?.["Color Scheme"] ?? "")
    items.push({
      pngPath: file.pngPath,
      shownPath: relative(root, file.pngPath),
      ...(metadata ? { metadata } : {}),
      title: previewTitle(file.pngPath, metadata),
      ...(sourceLabel(metadata) ? { source: sourceLabel(metadata)! } : {}),
      ...(detailLabel(metadata) ? { detail: detailLabel(metadata)! } : {}),
      dark,
      order: items.length,
      modifiedAt: file.modifiedAt,
      png,
    })
  }
  items.sort((left, right) => {
    const leftFirst = isFirst(left, wanted)
    const rightFirst = isFirst(right, wanted)
    if (leftFirst !== rightFirst) return leftFirst ? -1 : 1
    const leftSource = left.metadata?.sourceFilePath ?? ""
    const rightSource = right.metadata?.sourceFilePath ?? ""
    if (leftSource !== rightSource) return leftSource.localeCompare(rightSource)
    const leftIndex = left.metadata?.previewDefinitionIndexInFile ?? 0
    const rightIndex = right.metadata?.previewDefinitionIndexInFile ?? 0
    if (leftIndex !== rightIndex) return leftIndex - rightIndex
    if (left.modifiedAt !== right.modifiedAt) return right.modifiedAt - left.modifiedAt
    return left.shownPath.localeCompare(right.shownPath)
  })
  return items
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export function renderPreviewsPage(items: PreviewItem[]): string {
  const cards = items
    .map((item) => {
      const png = item.png?.toString("base64") ?? ""
      return `<figure${item.dark ? " class=\"dark\"" : ""}>
  <img src="data:image/png;base64,${png}" alt="${escapeHtml(item.title)}" loading="lazy" />
  <figcaption>
    <strong>${escapeHtml(item.title)}</strong>
    ${item.source ? `<span>${escapeHtml(item.source)}</span>` : ""}
    ${item.detail ? `<span>${escapeHtml(item.detail)}</span>` : ""}
  </figcaption>
</figure>`
    })
    .join("\n")
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="generator" content="opencode-ios-simulator, Xcode previews" />
<title>Xcode previews</title>
<style>
  :root { color-scheme: light dark; --bg:#fbfbfa; --text:#1f1e1d; --soft:#71716e; --line:#e2e2e0; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1f1e1d; --text:#f0efec; --soft:#a3a29c; --line:#3b3a37; } }
  * { box-sizing: border-box; }
  body { margin:0; padding:18px 24px 40px; background:var(--bg); color:var(--text); font:13px/1.45 system-ui,-apple-system,sans-serif; }
  header { display:flex; align-items:baseline; gap:10px; margin-bottom:6px; }
  h1 { margin:0; font-size:16px; }
  header span { color:var(--soft); }
  main { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:20px; margin-top:18px; }
  figure { margin:0; }
  img { display:block; width:100%; height:auto; max-height:70vh; object-fit:contain; border-radius:6px; background:var(--line); box-shadow:0 0 0 1px var(--line); }
  figcaption { display:flex; flex-direction:column; gap:2px; margin-top:8px; }
  figcaption span { color:var(--soft); font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace; overflow-wrap:anywhere; }
  .empty { max-width:70ch; margin-top:18px; color:var(--soft); }
  code { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
</style>
<header><h1>Xcode previews</h1><span>${items.length} render${items.length === 1 ? "" : "s"}</span></header>
${items.length === 0 ? `<p class="empty">No preview PNGs yet. Render each preview with Xcode 27's <code>RenderPreview</code> tool, write the call's JSON beside the PNG, then call <code>previews_page</code> again.</p>` : `<main>${cards}</main>`}
</html>
`
}

export async function writePreviewsPage(options: {
  folder: string
  first?: string
}): Promise<{ path?: string; folder: string; count: number }> {
  const folder = resolve(options.folder)
  const items = await collectPreviews(folder, options.first)
  if (items.length === 0) {
    return { folder, count: 0 }
  }
  const path = join(folder, "index.html")
  await writeFile(path, renderPreviewsPage(items))
  return { path, folder, count: items.length }
}
