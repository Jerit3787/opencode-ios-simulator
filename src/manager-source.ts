import type { SimulatorManager } from "./manager"

export type ManagerSource =
  | SimulatorManager
  | ((sessionID: string) => Promise<SimulatorManager>)

export function resolveManager(
  source: ManagerSource,
  sessionID: string,
): Promise<SimulatorManager> {
  return typeof source === "function"
    ? source(sessionID)
    : Promise.resolve(source)
}
