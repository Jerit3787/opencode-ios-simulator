const KEYS = ["message", "detail", "defect", "error", "cause"] as const

/**
 * RPC failures arrive as plain objects in the GUI. Surface their message
 * instead of the useless `[object Object]`, and fall back to compact JSON when
 * the shape is unknown.
 */
export function errorText(value: unknown, depth = 0): string {
  if (value instanceof Error) return value.message
  if (typeof value === "string") return value

  if (value && typeof value === "object" && depth < 4) {
    const record = value as Record<string, unknown>
    for (const key of KEYS) {
      const candidate = record[key]
      if (typeof candidate === "string" && candidate.trim()) return candidate
      if (candidate instanceof Error) return candidate.message
      if (candidate && typeof candidate === "object") {
        const nested = errorText(candidate, depth + 1)
        if (nested && nested !== "[object Object]") return nested
      }
    }
    try {
      const json = JSON.stringify(value)
      if (json && json !== "{}") return json
    } catch {
      // Circular or otherwise unserializable.
    }
  }

  return String(value)
}
