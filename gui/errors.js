// RPC failures arrive as plain objects. Surface their message instead of the
// useless "[object Object]", and fall back to compact JSON when the shape is
// unknown. Ported from the old GUI's src/errors.ts.

const KEYS = ["message", "detail", "defect", "error", "cause"]

/**
 * @param {unknown} value
 * @param {number} [depth]
 * @returns {string}
 */
function errorText(value, depth = 0) {
  if (value instanceof Error) return value.message
  if (typeof value === "string") return value

  if (value && typeof value === "object" && depth < 4) {
    const record = /** @type {Record<string, unknown>} */ (value)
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

module.exports = { errorText }
