// Simulator settings page: iOS stream resolution/bitrate and Android mirror
// width/bitrate, persisted by the server plugin via the "settings" session id.

const ui = require("@opencode/ui")
const { errorText } = require("./errors")
const { sessionRpc } = require("./rpc")
const {
  DEFAULT_STREAM_SETTINGS,
  androidWidthSelectOptions,
  bitrateSelectOptions,
  normalizeStreamSettings,
  scaleSelectOptions,
} = require("./settings")
const { SETTINGS_SESSION, createSettingsState, memoVersion } = require("./state")

const NOTE_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "text-muted",
  wrap: true,
})

const ERROR_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "status-danger",
  role: "alert",
  wrap: true,
})

function sameSettings(a, b) {
  if (!a || !b) return false
  return (
    a.scale === b.scale &&
    a.bitrate === b.bitrate &&
    a.androidWidth === b.androidWidth &&
    a.macClipboard === b.macClipboard
  )
}

function create(env) {
  const state = createSettingsState()
  state.settings = { ...DEFAULT_STREAM_SETTINGS }
  const rpc = sessionRpc(env.rpc, SETTINGS_SESSION)

  async function load() {
    const version = ++state.loadVersion
    state.loading = true
    env.redraw()
    try {
      const result = await rpc("state", {})
      if (version !== state.loadVersion) return
      state.settings = normalizeStreamSettings(result && result.settings)
      state.loaded = true
      state.error = undefined
    } catch (cause) {
      if (version !== state.loadVersion) return
      state.loaded = false
      state.error = errorText(cause)
    } finally {
      if (version === state.loadVersion) {
        state.loading = false
        env.redraw()
      }
    }
  }

  function ensure() {
    if (state.started) return
    state.started = true
    task.delay(0, () => {
      if (!env.disposed) void load()
    })
  }

  async function apply(patch) {
    if (!state.loaded || state.saving) return
    const previous = state.settings
    state.settings = { ...state.settings, ...patch }
    state.saving = true
    state.error = undefined
    env.redraw()
    try {
      const result = await rpc("setSettings", patch)
      state.settings = normalizeStreamSettings(result && result.settings)
      state.error = result && typeof result.error === "string" ? result.error : undefined
    } catch (cause) {
      state.settings = previous
      state.error = errorText(cause)
    } finally {
      state.saving = false
      env.redraw()
    }
  }

  function onChanged(panelState) {
    if (!panelState || typeof panelState !== "object") return
    const settings = panelState.settings
    if (!settings || typeof settings !== "object") return
    const next = normalizeStreamSettings(settings)
    if (sameSettings(state.settings, next)) return
    state.settings = next
    if (!env.disposed) env.redraw()
  }

  function version(view) {
    return memoVersion(env, view)
  }

  function disabled() {
    return !state.loaded || state.saving || state.loading
  }

  function current() {
    return state.settings || DEFAULT_STREAM_SETTINGS
  }

  function build(view) {
    const settings = current()
    const busy = disabled()
    const scaleOptions = scaleSelectOptions(settings.scale)
    const bitrateOptions = bitrateSelectOptions(settings.bitrate)
    const widthOptions = androidWidthSelectOptions(settings.androidWidth)

    const iosRows = [
      ui.settingsRow(
        {
          id: "stream-resolution",
          title: "Resolution",
          description: "Higher values are sharper but use more bandwidth and GPU.",
        },
        ui.select({
          key: "stream-resolution-select",
          label: "Resolution",
          value: String(settings.scale),
          options: scaleOptions,
          disabled: busy,
          onChange: (event) => {
            if (!event || typeof event.value !== "string") return
            const value = Number(event.value)
            if (!Number.isFinite(value) || value === settings.scale) return
            void apply({ scale: value })
          },
        }),
      ),
      ui.settingsRow(
        {
          id: "stream-bitrate",
          title: "Bitrate",
          description:
            "Higher values preserve detail in motion; lower values use less bandwidth.",
        },
        ui.select({
          key: "stream-bitrate-select",
          label: "Bitrate",
          value: String(settings.bitrate),
          options: bitrateOptions,
          disabled: busy,
          onChange: (event) => {
            if (!event || typeof event.value !== "string") return
            const value = Number(event.value)
            if (!Number.isFinite(value) || value === settings.bitrate) return
            void apply({ bitrate: value })
          },
        }),
      ),
      ui.settingsRow(
        {
          id: "stream-reset",
          title: "Reset iOS defaults",
          description: "Return to 50% resolution and 4 Mbps.",
        },
        ui.button({
          key: "stream-reset-button",
          text: "Reset",
          variant: "neutral",
          size: "small",
          disabled: busy,
          onPress: () => {
            void apply({
              scale: DEFAULT_STREAM_SETTINGS.scale,
              bitrate: DEFAULT_STREAM_SETTINGS.bitrate,
            })
          },
        }),
      ),
    ]

    const androidRows = [
      ui.settingsRow(
        {
          id: "android-width",
          title: "Mirror width",
          description:
            "Width of the H.264/PNG mirror. Height follows the emulator display.",
        },
        ui.select({
          key: "android-width-select",
          label: "Android mirror width",
          value: String(settings.androidWidth),
          options: widthOptions,
          disabled: busy,
          onChange: (event) => {
            if (!event || typeof event.value !== "string") return
            const value = Number(event.value)
            if (!Number.isFinite(value) || value === settings.androidWidth) return
            void apply({ androidWidth: value })
          },
        }),
      ),
      ui.settingsRow(
        {
          id: "android-bitrate",
          title: "Video bitrate",
          description:
            "Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",
        },
        ui.select({
          key: "android-bitrate-select",
          label: "Android video bitrate",
          value: String(settings.bitrate),
          options: bitrateOptions,
          disabled: busy,
          onChange: (event) => {
            if (!event || typeof event.value !== "string") return
            const value = Number(event.value)
            if (!Number.isFinite(value) || value === settings.bitrate) return
            void apply({ bitrate: value })
          },
        }),
      ),
      ui.settingsRow(
        {
          id: "android-reset",
          title: "Reset Android defaults",
          description: "Return to a 540px wide mirror.",
        },
        ui.button({
          key: "android-reset-button",
          text: "Reset",
          variant: "neutral",
          size: "small",
          disabled: busy,
          onPress: () => {
            void apply({ androidWidth: DEFAULT_STREAM_SETTINGS.androidWidth })
          },
        }),
      ),
    ]

    const errorNode = (key) =>
      state.error
        ? ui.text(state.error, ERROR_TEXT, { key, w: "full" })
        : null
    const retryNode =
      !state.loaded && state.error
        ? ui.row({ key: "settings-retry-row", w: "full", align: "center" }, [
            ui.button({
              key: "settings-retry",
              text: "Retry",
              variant: "neutral",
              size: "small",
              loading: state.loading,
              disabled: state.loading,
              onPress: () => {
                void load()
              },
            }),
          ])
        : null
    const statusNode =
      state.loading && !state.loaded && !state.error
        ? ui.row({ key: "settings-loading", w: "full", gap: 8, align: "center" }, [
            ui.loader({ key: "settings-loading-spinner", size: 14 }),
            ui.text("Loading settings…", NOTE_TEXT),
          ])
        : state.saving
          ? ui.text("Saving…", NOTE_TEXT, { key: "settings-saving", w: "full" })
          : null

    return ui.col({ key: "simulator-settings-page", w: "full", gap: 16 }, [
      ui.col({ key: "simulator-settings-ios", w: "full", gap: 8 }, [
        ui.settingsList({ key: "simulator-settings-ios-list", title: "iOS streaming" }, iosRows),
        ui.text(
          "Changing a value restarts the iOS stream.",
          NOTE_TEXT,
          { key: "simulator-settings-ios-note", w: "full" },
        ),
        statusNode,
        errorNode("settings-error-ios"),
        retryNode,
      ]),
      ui.col({ key: "simulator-settings-android", w: "full", gap: 8 }, [
        ui.settingsList(
          { key: "simulator-settings-android-list", title: "Android streaming" },
          androidRows,
        ),
        ui.text(
          "Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.",
          NOTE_TEXT,
          { key: "simulator-settings-android-note", w: "full" },
        ),
        errorNode("settings-error-android"),
      ]),
    ])
  }

  function render(view) {
    ensure()
    return view.Memo("simulator-settings-page", version(view), () => build(view))
  }

  function dispose() {
    state.loadVersion += 1
    state.started = false
  }

  return { apply, dispose, ensure, load, onChanged, render, state, version }
}

module.exports = { create }
