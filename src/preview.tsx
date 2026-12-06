import {
  Show,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js"
import { usePlugin } from "@opencode/plugin/gui"
import { SimulatorRpc } from "./rpc"
import { sessionRpc } from "./session-rpc"

export type PreviewMode = "mini" | "popout"

export type SimulatorPreviewDialogProps = {
  mode: PreviewMode
  png?: string
  deviceName: string
  size?: { width: number; height: number }
  loading: boolean
  error?: string
  onToggleMode: () => void
  onOpenPane: () => void
  onClose: () => void
}

export function SimulatorPreviewDialog(props: SimulatorPreviewDialogProps) {
  return (
    <div class="oc-sim-preview" data-mode={props.mode}>
      <div class="oc-sim-preview-head">
        <div>
          <span class="oc-sim-preview-title">Simulator</span>
          <span class="oc-sim-preview-device">{props.deviceName}</span>
        </div>
        <button
          type="button"
          class="oc-sim-add-button"
          aria-label="Close preview"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>

      <div class="oc-sim-preview-stage">
        <Show
          when={props.png}
          fallback={
            <div class="oc-sim-preview-note">
              {props.loading ? "Loading preview…" : "No simulator attached."}
            </div>
          }
        >
          {(png) => (
            <img
              src={`data:image/png;base64,${png()}`}
              alt={`Live preview of ${props.deviceName}`}
            />
          )}
        </Show>
      </div>

      <Show when={props.error}>
        {(error) => <div class="oc-sim-add-error">{error()}</div>}
      </Show>

      <div class="oc-sim-preview-foot">
        <span class="oc-sim-preview-size">
          {props.size ? `${props.size.width}×${props.size.height}` : ""}
        </span>
        <button
          type="button"
          class="oc-sim-add-button"
          onClick={props.onToggleMode}
        >
          {props.mode === "mini" ? "Pop out" : "Mini view"}
        </button>
        <button
          type="button"
          class="oc-sim-add-button"
          data-primary="true"
          onClick={props.onOpenPane}
        >
          Open pane
        </button>
      </div>
    </div>
  )
}

export type SimulatorPreviewHostProps = {
  dialog: { close: () => void }
  initialMode: PreviewMode
  sessionID: string
}

export function SimulatorPreviewHost(props: SimulatorPreviewHostProps) {
  const ctx = usePlugin()
  const client = () =>
    sessionRpc(ctx.client.rpc(SimulatorRpc), props.sessionID)
  const [mode, setMode] = createSignal<PreviewMode>(props.initialMode)
  const [png, setPng] = createSignal<string>()
  const [deviceName, setDeviceName] = createSignal("Simulator")
  const [size, setSize] = createSignal<{ width: number; height: number }>()
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal<string>()
  let timer: ReturnType<typeof setInterval> | undefined
  let disposed = false
  let refreshing = false

  async function refresh(): Promise<void> {
    if (disposed || refreshing) return
    refreshing = true
    try {
      const state = await client().state({})
      if (disposed) return
      setDeviceName(state.attached?.name ?? "Simulator")
      if (!state.attached) {
        setPng(undefined)
        setError(undefined)
        setLoading(false)
        return
      }
      const shot = await client().screenshot({})
      if (disposed) return
      setPng(shot.png)
      setSize({ width: shot.width, height: shot.height })
      setError(undefined)
    } catch (cause) {
      if (!disposed) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    } finally {
      refreshing = false
      if (!disposed) setLoading(false)
    }
  }

  onMount(() => {
    void refresh()
    timer = setInterval(() => void refresh(), 800)
  })

  onCleanup(() => {
    disposed = true
    if (timer) clearInterval(timer)
  })

  function openPane(): void {
    const session = ctx.sessions.current()
    if (session) {
      ctx.layout.open(`${ctx.id}:simulator`, session, { tab: "select" })
    }
    props.dialog.close()
  }

  return (
    <SimulatorPreviewDialog
      mode={mode()}
      png={png()}
      deviceName={deviceName()}
      size={size()}
      loading={loading()}
      error={error()}
      onToggleMode={() => setMode((current) => (current === "mini" ? "popout" : "mini"))}
      onOpenPane={openPane}
      onClose={() => props.dialog.close()}
    />
  )
}
