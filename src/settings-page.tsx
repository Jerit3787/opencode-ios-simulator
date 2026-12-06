import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js"
import { usePlugin } from "@opencode/plugin/gui"
import { errorText } from "./errors"
import { SimulatorRpc } from "./rpc"
import { sessionRpc } from "./session-rpc"
import {
  BITRATE_PRESETS,
  DEFAULT_STREAM_SETTINGS,
  SCALE_PRESETS,
  androidWidthOptionsFor,
  bitrateOptionsFor,
  scaleOptionsFor,
  type StreamSettings,
} from "./settings"

const SETTINGS_SESSION = "settings"

export function SimulatorSettingsPage() {
  const ctx = usePlugin()
  const client = () =>
    sessionRpc(ctx.client.rpc(SimulatorRpc), SETTINGS_SESSION)
  const [settings, setSettings] = createSignal<StreamSettings>(DEFAULT_STREAM_SETTINGS)
  const [saving, setSaving] = createSignal(false)
  const [loading, setLoading] = createSignal(true)
  const [loaded, setLoaded] = createSignal(false)
  const [error, setError] = createSignal<string>()
  let loadVersion = 0

  const scaleOptions = createMemo(() =>
    scaleOptionsFor(settings().scale).map((value) => ({
      value: String(value),
      label: `${Math.round(value * 100)}%${
        SCALE_PRESETS.some((preset) => preset === value) ? "" : " (custom)"
      }`,
    })),
  )

  const bitrateOptions = createMemo(() =>
    bitrateOptionsFor(settings().bitrate).map((value) => ({
      value: String(value),
      label: `${value / 1_000_000} Mbps${
        BITRATE_PRESETS.some((preset) => preset === value) ? "" : " (custom)"
      }`,
    })),
  )

  const widthOptions = createMemo(() =>
    androidWidthOptionsFor(settings().androidWidth).map((value) => ({
      value: String(value),
      label: `${value}px`,
    })),
  )

  async function load(): Promise<void> {
    const version = ++loadVersion
    setLoading(true)
    try {
      const state = await client().state({})
      if (version !== loadVersion) return
      setSettings(state.settings)
      setLoaded(true)
      setError(undefined)
    } catch (cause) {
      if (version !== loadVersion) return
      setLoaded(false)
      setError(errorText(cause))
    } finally {
      if (version === loadVersion) setLoading(false)
    }
  }

  async function apply(patch: Partial<StreamSettings>): Promise<void> {
    if (!loaded() || saving()) return
    const previous = settings()
    setSettings({ ...settings(), ...patch })
    setSaving(true)
    setError(undefined)
    try {
      const state = await client().setSettings(patch)
      setSettings(state.settings)
      setError(state.error)
    } catch (cause) {
      setSettings(previous)
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  onMount(() => {
    void load()
    const off = client().events.on("changed", (event) => {
      setSettings(event.data.state.settings)
    })
    onCleanup(off)
  })

  return (
    <ctx.ui.SettingsLayout
      title="Simulator"
      description="Live screen quality for the iOS and Android simulator pane."
    >
      <ctx.ui.SettingsSection
        title="iOS streaming"
        footer={
          <div>
            <div class="oc-sim-settings-note">
              Changing a value restarts the iOS stream.
            </div>
            <Show when={error()}>
              {(message) => <div class="oc-sim-settings-error">{message()}</div>}
            </Show>
            <Show when={!loaded() && error()}>
              <div class="oc-sim-settings-retry">
                <ctx.ui.Button
                  variant="neutral"
                  size="small"
                  busy={loading()}
                  disabled={loading()}
                  onClick={() => void load()}
                >
                  Retry
                </ctx.ui.Button>
              </div>
            </Show>
          </div>
        }
      >
        <ctx.ui.SettingsRow
          id="stream-resolution"
          title="Resolution"
          description="Higher values are sharper but use more bandwidth and GPU."
        >
          <ctx.ui.Select
            label="Resolution"
            options={scaleOptions()}
            value={String(settings().scale)}
            onChange={(value) => void apply({ scale: Number(value) })}
            disabled={!loaded() || saving()}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow
          id="stream-bitrate"
          title="Bitrate"
          description="Higher values preserve detail in motion; lower values use less bandwidth."
        >
          <ctx.ui.Select
            label="Bitrate"
            options={bitrateOptions()}
            value={String(settings().bitrate)}
            onChange={(value) => void apply({ bitrate: Number(value) })}
            disabled={!loaded() || saving()}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow
          id="stream-reset"
          title="Reset iOS defaults"
          description="Return to 50% resolution and 4 Mbps."
        >
          <ctx.ui.Button
            variant="neutral"
            size="small"
            disabled={!loaded() || saving()}
            onClick={() =>
              void apply({
                scale: DEFAULT_STREAM_SETTINGS.scale,
                bitrate: DEFAULT_STREAM_SETTINGS.bitrate,
              })
            }
          >
            Reset
          </ctx.ui.Button>
        </ctx.ui.SettingsRow>
      </ctx.ui.SettingsSection>

      <ctx.ui.SettingsSection
        title="Android streaming"
        footer={
          <div>
            <div class="oc-sim-settings-note">
              Android mirrors scrcpy H.264 first, then screenrecord H.264, then
              PNG. Lower widths and bitrates are smoother; higher values are
              sharper.
            </div>
            <Show when={error()}>
              {(message) => <div class="oc-sim-settings-error">{message()}</div>}
            </Show>
          </div>
        }
      >
        <ctx.ui.SettingsRow
          id="android-width"
          title="Mirror width"
          description="Width of the H.264/PNG mirror. Height follows the emulator display."
        >
          <ctx.ui.Select
            label="Android mirror width"
            options={widthOptions()}
            value={String(settings().androidWidth)}
            onChange={(value) => void apply({ androidWidth: Number(value) })}
            disabled={!loaded() || saving()}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow
          id="android-bitrate"
          title="Video bitrate"
          description="Bandwidth for scrcpy and screenrecord. Shared with the iOS stream."
        >
          <ctx.ui.Select
            label="Android video bitrate"
            options={bitrateOptions()}
            value={String(settings().bitrate)}
            onChange={(value) => void apply({ bitrate: Number(value) })}
            disabled={!loaded() || saving()}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow
          id="android-reset"
          title="Reset Android defaults"
          description="Return to a 540px wide mirror."
        >
          <ctx.ui.Button
            variant="neutral"
            size="small"
            disabled={!loaded() || saving()}
            onClick={() =>
              void apply({ androidWidth: DEFAULT_STREAM_SETTINGS.androidWidth })
            }
          >
            Reset
          </ctx.ui.Button>
        </ctx.ui.SettingsRow>
      </ctx.ui.SettingsSection>
    </ctx.ui.SettingsLayout>
  )
}
