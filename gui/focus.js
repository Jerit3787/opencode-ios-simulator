// Modal focus helpers kept from the old GUI's src/focus.ts. New dialogs are
// hosted by the native Dialog service, which owns focus trapping; these pure
// helpers remain for keyboard logic and tests.

/**
 * @param {number} current
 * @param {number} count
 * @param {boolean} backwards
 */
function nextFocusIndex(current, count, backwards) {
  if (count <= 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return backwards ? (current - 1 + count) % count : (current + 1) % count
}

/** @typedef {"close" | "block" | "focus"} ModalKeyAction */

/**
 * @param {string} key
 * @param {boolean} submitting
 * @returns {ModalKeyAction | undefined}
 */
function modalKeyAction(key, submitting) {
  if (key === "Escape") return submitting ? "block" : "close"
  if (key === "Tab") return "focus"
  return undefined
}

module.exports = { modalKeyAction, nextFocusIndex }
