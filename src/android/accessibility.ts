export type AndroidUiBounds = {
  left: number
  top: number
  right: number
  bottom: number
}

export type AndroidUiNode = {
  text: string
  description: string
  id: string
  className: string
  packageName: string
  clickable: boolean
  enabled: boolean
  focused: boolean
  scrollable: boolean
  password: boolean
  bounds: AndroidUiBounds
}

export type AndroidUiRef = AndroidUiNode & { ref: string }

function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity, body: string) => {
      const key = body.toLowerCase()
      if (key === "amp") return "&"
      if (key === "lt") return "<"
      if (key === "gt") return ">"
      if (key === "quot") return '"'
      if (key === "apos") return "'"
      if (key.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(key.slice(2), 16))
      }
      if (key.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(key.slice(1), 10))
      }
      return entity
    },
  )
}

function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (const match of source.matchAll(/([\w:-]+)="([^"]*)"/g)) {
    attributes[match[1]!] = decodeEntities(match[2]!)
  }
  return attributes
}

function parseBounds(value: string | undefined): AndroidUiBounds | undefined {
  if (!value) return undefined
  const match = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(value)
  if (!match) return undefined
  return {
    left: Number(match[1]),
    top: Number(match[2]),
    right: Number(match[3]),
    bottom: Number(match[4]),
  }
}

/** Parses the flat `<node …>` list from `uiautomator dump`. */
export function parseUiDump(xml: string): AndroidUiNode[] {
  const nodes: AndroidUiNode[] = []
  for (const match of xml.matchAll(/<node\b([^>]*?)\/?>/g)) {
    const attributes = parseAttributes(match[1] ?? "")
    const bounds = parseBounds(attributes.bounds)
    if (!bounds) continue
    nodes.push({
      text: attributes.text ?? "",
      description: attributes["content-desc"] ?? "",
      id: attributes["resource-id"] ?? "",
      className: attributes.class ?? "",
      packageName: attributes.package ?? "",
      clickable: attributes.clickable === "true",
      enabled: attributes.enabled !== "false",
      focused: attributes.focused === "true",
      scrollable: attributes.scrollable === "true",
      password: attributes.password === "true",
      bounds,
    })
  }
  return nodes
}

/**
 * Agent rows keep anything a person could name or focus. Tree mode keeps the
 * containers too, which is useful for diagnosis but noisy for taps.
 */
export function selectUiRows(
  nodes: AndroidUiNode[],
  agent: boolean,
): AndroidUiNode[] {
  if (!agent) return nodes
  return nodes.filter(
    (node) =>
      node.text !== "" ||
      node.description !== "" ||
      node.focused ||
      (node.clickable && node.id !== ""),
  )
}

export function refRows(nodes: AndroidUiNode[]): AndroidUiRef[] {
  return nodes.map((node, index) => ({ ...node, ref: `e${index + 1}` }))
}

export function tapPoint(bounds: AndroidUiBounds): { x: number; y: number } {
  return {
    x: (bounds.left + bounds.right) / 2,
    y: (bounds.top + bounds.bottom) / 2,
  }
}
