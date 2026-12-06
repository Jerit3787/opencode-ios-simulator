import type { SimulatorManager } from "./manager"
import type { StreamSettings } from "./settings"

export type SessionManagerFactory = (
  sessionID: string,
) => Promise<SimulatorManager>

export type SessionEventSink = (
  sessionID: string,
  name: "changed" | "activity",
  data: unknown,
) => void

/**
 * Owns one SimulatorManager per OpenCode session. Attaching in one session
 * therefore cannot move, detach, or restyle another session's device.
 */
export class SimulatorSessionRegistry {
  private readonly managers = new Map<string, SimulatorManager>()
  private readonly pending = new Map<string, Promise<SimulatorManager>>()
  private sink?: SessionEventSink

  constructor(private readonly create: SessionManagerFactory) {}

  setEventSink(sink: SessionEventSink): void {
    this.sink = sink
  }

  async get(sessionID: string): Promise<SimulatorManager> {
    const key = String(sessionID)
    if (!key) throw new Error("A session id is required for the simulator.")
    const existing = this.managers.get(key)
    if (existing) return existing
    const pending = this.pending.get(key)
    if (pending) return pending

    const created = (async () => {
      const manager = await this.create(key)
      manager.addEmitter((name, data) => this.sink?.(key, name, data))
      this.managers.set(key, manager)
      this.pending.delete(key)
      return manager
    })().catch((error) => {
      this.pending.delete(key)
      throw error
    })
    this.pending.set(key, created)
    return created
  }

  list(): readonly SimulatorManager[] {
    return [...this.managers.values()]
  }

  async applySettings(
    settings: StreamSettings,
    except?: SimulatorManager,
  ): Promise<void> {
    await Promise.allSettled(
      this.list()
        .filter((manager) => manager !== except)
        .map((manager) =>
          manager.setSettings(
            settings.scale,
            settings.bitrate,
            settings.androidWidth,
            settings.macClipboard,
          ),
        ),
    )
  }

  dispose(): void {
    for (const manager of this.managers.values()) manager.dispose()
    this.managers.clear()
    this.pending.clear()
  }
}
