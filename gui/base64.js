// Pure base64 decoding for the GUI sandbox, which has no Buffer or atob.
// Accepts plain base64, whitespace, missing padding, and data: URLs.

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

const LOOKUP = new Int16Array(128)
LOOKUP.fill(-1)
for (let index = 0; index < ALPHABET.length; index += 1) {
  LOOKUP[ALPHABET.charCodeAt(index)] = index
}

function decodeChar(code) {
  if (code === 61) return -2 // "="
  if (code < 0 || code >= LOOKUP.length) return -1
  return LOOKUP[code]
}

/**
 * Decodes base64 text into bytes. Returns an empty array for empty input.
 * @param {unknown} value
 * @returns {Uint8Array}
 */
function base64ToBytes(value) {
  if (typeof value !== "string") return new Uint8Array(0)
  let text = value.trim()
  if (text.startsWith("data:")) {
    const comma = text.indexOf(",")
    if (comma >= 0) text = text.slice(comma + 1)
  }
  text = text.replace(/\s+/g, "")
  if (text.length === 0) return new Uint8Array(0)

  let padding = 0
  if (text.endsWith("==")) padding = 2
  else if (text.endsWith("=")) padding = 1
  const usable = text.length - padding
  const output = new Uint8Array(Math.max(0, Math.floor((usable * 3) / 4)))

  let out = 0
  for (let i = 0; i < text.length; i += 4) {
    const c0 = decodeChar(text.charCodeAt(i))
    const c1 = decodeChar(text.charCodeAt(i + 1))
    const c2 = decodeChar(text.charCodeAt(i + 2))
    const c3 = decodeChar(text.charCodeAt(i + 3))
    if (c0 < 0 || c1 < 0) break
    if (out < output.length) output[out++] = (c0 << 2) | (c1 >> 4)
    if (c2 >= 0) {
      if (out < output.length) output[out++] = ((c1 & 15) << 4) | (c2 >> 2)
      if (c3 >= 0 && out < output.length) {
        output[out++] = ((c2 & 3) << 6) | c3
      }
    }
  }
  return out === output.length ? output : output.slice(0, out)
}

module.exports = { base64ToBytes }
