import type { SimulatorManager } from "./manager"

const SETTLE_MS = 5_000
const POLL_MS = 250

export function comparisonKey(text: string): string {
  return text
    .replace(/"expiresInSeconds"\s*:\s*\d+/g, '"expiresInSeconds":0')
    .replace(/"snapshotID"\s*:\s*"[^"]*"/g, '"snapshotID":""')
}

/** Reads the accessibility tree twice in a row, waiting for it to stabilize. */
export async function readStableScreen(
  manager: SimulatorManager,
  settleMs = SETTLE_MS,
): Promise<string> {
  const deadline = Date.now() + settleMs
  let current: string | undefined
  let currentKey: string | undefined
  let lastError: Error | undefined
  while (Date.now() < deadline) {
    try {
      const next = await manager.describe(true)
      const key = comparisonKey(next)
      if (currentKey !== undefined && key === currentKey) return next
      current = next
      currentKey = key
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  if (current !== undefined) return current
  throw lastError ?? new Error("The accessibility tree could not be read.")
}

export async function withReadScreen(
  manager: SimulatorManager,
  message: string,
  enabled: boolean | undefined,
  settleMs = SETTLE_MS,
): Promise<string> {
  if (!enabled) return message
  try {
    const tree = await readStableScreen(manager, settleMs)
    return `${message}\n\nAccessibility tree:\n${tree}`
  } catch (error) {
    return `${message}\n\nAccessibility tree unavailable: ${
      error instanceof Error ? error.message : String(error)
    }`
  }
}
