// Add simulator dialog: creates an iOS simulator or Android AVD through the
// server plugin's deviceCreationOptions / createDevice / addSimulator RPCs.

const ui = require("@opencode/ui")
const creation = require("./creation")
const { errorText } = require("./errors")
const { createAddDialogState } = require("./state")

const ALERT_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "status-danger",
  role: "alert",
  wrap: true,
})

const LABEL_TEXT = Object.freeze({
  size: 12,
  weight: "medium",
  lineHeight: 16,
  color: "text-weak",
})

const HINT_TEXT = Object.freeze({
  size: 11,
  lineHeight: 16,
  color: "status-danger",
  wrap: true,
})

const NOTE_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "text-muted",
  wrap: true,
})

function alertBox(key, message) {
  return ui.box(
    {
      key,
      w: "full",
      px: 10,
      py: 8,
      radius: 6,
      fill: "status-danger-bg",
      border: "status-danger",
      borderWidth: 0.5,
    },
    [ui.text(message, ALERT_TEXT)],
  )
}

function fieldLabel(key, text) {
  return ui.text(text, LABEL_TEXT, { key })
}

function create(env) {
  const state = createAddDialogState()
  const editor = env.editors.addName

  editor.Changed.Connect(() => {
    if (!state.open) return
    state.nameTouched = editor.Text() !== state.autoName
    env.redraw()
  })

  function version() {
    return `${env.changed.Version()}|${editor.Version()}`
  }

  function setEditorName(name) {
    state.autoName = name
    state.nameTouched = false
    editor.SetText(name)
  }

  function applyDefaults() {
    if (!state.choices) return
    if (state.platform === "ios") {
      const defaults = creation.iosSelectionDefaults(state.choices.ios)
      state.runtimeId = defaults ? defaults.runtimeId : ""
      state.deviceTypeId = defaults ? defaults.deviceTypeId : ""
      setEditorName(defaults ? defaults.name : "")
    } else {
      const defaults = creation.androidSelectionDefaults(
        state.choices.android.images,
        state.choices.android.devices,
        state.existingNames,
      )
      state.image = defaults ? defaults.image : ""
      state.deviceId = defaults ? defaults.deviceId : ""
      setEditorName(defaults ? defaults.name : "")
    }
  }

  async function loadChoices(platform) {
    const request = ++state.requestId
    state.loading = true
    state.error = undefined
    env.redraw()
    try {
      const rpc = env.rpcFor(state.sessionID)
      const choices = await rpc("deviceCreationOptions", { platform })
      if (!state.open || request !== state.requestId) return
      state.choices = creation.mergeCreationChoices(state.choices, platform, choices)
      state.loading = false
      if (state.platform === platform) applyDefaults()
      env.redraw()
    } catch (cause) {
      if (request !== state.requestId) return
      state.loading = false
      state.error = errorText(cause)
      env.redraw()
    }
  }

  function open(data) {
    const sessionID = data && typeof data.sessionID === "string" ? data.sessionID : ""
    if (!sessionID) return
    state.generation += 1
    state.open = true
    state.sessionID = sessionID
    state.platform = data.platform === "android" ? "android" : "ios"
    state.choices = undefined
    state.loading = false
    state.submitting = false
    state.error = undefined
    state.existingNames = Array.isArray(data.existingNames)
      ? data.existingNames.filter((name) => typeof name === "string")
      : []
    state.runtimeId = ""
    state.deviceTypeId = ""
    state.image = ""
    state.deviceId = ""
    state.autoName = ""
    state.nameTouched = false
    state.requestId += 1
    editor.SetText("")
    env.Dialog.Open("add-simulator", {
      sessionID,
      platform: state.platform,
      existingNames: [...state.existingNames],
    })
    env.redraw()
    void loadChoices(state.platform)
  }

  function close() {
    if (state.submitting) return
    state.open = false
    state.requestId += 1
    state.generation += 1
    env.Dialog.Close()
    env.redraw()
  }

  function dismiss() {
    if (state.submitting) return
    state.open = false
    state.requestId += 1
    state.generation += 1
    env.redraw()
  }

  function setPlatform(next) {
    if (state.submitting) return
    if (next !== "ios" && next !== "android") return
    if (state.platform === next && state.choices && state.loading) return
    state.platform = next
    state.error = undefined
    state.runtimeId = ""
    state.deviceTypeId = ""
    state.image = ""
    state.deviceId = ""
    state.autoName = ""
    state.nameTouched = false
    editor.SetText("")
    env.redraw()
    void loadChoices(next)
  }

  function chooseRuntime(next) {
    if (!state.choices) return
    state.runtimeId = next
    const types = creation.deviceTypesForRuntime(next, state.choices.ios)
    const first = types[0]
    state.deviceTypeId = first ? first.id : ""
    if (!state.nameTouched) {
      setEditorName(
        first && first.name
          ? first.name
          : creation.defaultIosName(state.choices.ios, next, ""),
      )
    }
    env.redraw()
  }

  function chooseDeviceType(next) {
    if (!state.choices) return
    state.deviceTypeId = next
    if (!state.nameTouched) {
      const types = creation.deviceTypesForRuntime(state.runtimeId, state.choices.ios)
      const found = types.find((deviceType) => deviceType.id === next)
      setEditorName(found ? found.name : "")
    }
    env.redraw()
  }

  function chooseAndroidDevice(next) {
    if (!state.choices) return
    state.deviceId = next
    if (!state.nameTouched) {
      const found = state.choices.android.devices.find((device) => device.id === next)
      setEditorName(
        found ? creation.defaultAndroidName(found, state.existingNames) : "",
      )
    }
    env.redraw()
  }

  function chooseAndroidImage(next) {
    state.image = next
    env.redraw()
  }

  async function submit() {
    if (state.submitting || state.loading || !state.choices) return
    const platform = state.platform
    const trimmed = editor.Text().trim()
    const input = /** @type {any} */ (
      platform === "ios"
        ? {
            platform: "ios",
            name: trimmed,
            runtimeId: state.runtimeId,
            deviceTypeId: state.deviceTypeId,
          }
        : {
            platform: "android",
            name: trimmed,
            image: state.image,
            deviceId: state.deviceId,
          }
    )
    const validName = creation.isCreationNameValid(trimmed)
    const ready =
      validName &&
      (platform === "ios"
        ? creation.isIosCreationReady(
            state.choices.ios,
            state.runtimeId,
            state.deviceTypeId,
          )
        : creation.isAndroidCreationReady(
            state.choices.android.images,
            state.choices.android.devices,
            state.image,
            state.deviceId,
          ))
    if (!ready) {
      if (!validName) state.nameTouched = true
      env.redraw()
      return
    }
    const invalid = creation.validateCreateDeviceInput(input, state.choices)
    if (invalid) {
      state.error = invalid
      env.redraw()
      return
    }
    state.submitting = true
    state.error = undefined
    env.redraw()
    const sessionID = state.sessionID
    try {
      await env.rpcFor(sessionID)("createDevice", input)
      state.submitting = false
      state.open = false
      state.requestId += 1
      state.generation += 1
      env.Dialog.Close()
      env.Toast.Show({
        title: platform === "ios" ? "Simulator created" : "Emulator created",
        description: `Booting and attaching ${trimmed}…`,
      })
      if (typeof env.refreshAfterDeviceChange === "function") {
        env.refreshAfterDeviceChange(sessionID)
      }
      env.redraw()
    } catch (cause) {
      state.submitting = false
      state.error = errorText(cause)
      env.redraw()
      if (typeof env.refreshDevicesOnly === "function") {
        env.refreshDevicesOnly(sessionID)
      }
    }
  }

  async function openSimulatorApp() {
    if (state.submitting) return
    state.submitting = true
    state.error = undefined
    env.redraw()
    const sessionID = state.sessionID
    try {
      await env.rpcFor(sessionID)("addSimulator", {})
      state.submitting = false
      state.open = false
      state.requestId += 1
      state.generation += 1
      env.Dialog.Close()
      env.Toast.Show({
        title: "Simulator app opened",
        description: "Use File > New Simulator to add a device.",
      })
      if (typeof env.refreshAfterDeviceChange === "function") {
        env.refreshAfterDeviceChange(sessionID)
      }
      env.redraw()
    } catch (cause) {
      state.submitting = false
      state.error = errorText(cause)
      env.redraw()
    }
  }

  function openStudio() {
    env.System.OpenExternal("https://developer.android.com/studio")
  }

  function render(view) {
    if (!state.open) return null
    const platform = state.platform
    const choices = state.choices
    const name = editor.Text()
    const nameValid = creation.isCreationNameValid(name)
    const status = creation.creationChoicesStatus(state.loading, choices, platform)
    const ready =
      nameValid &&
      !!choices &&
      (platform === "ios"
        ? creation.isIosCreationReady(choices.ios, state.runtimeId, state.deviceTypeId)
        : creation.isAndroidCreationReady(
            choices.android.images,
            choices.android.devices,
            state.image,
            state.deviceId,
          ))
    const deviceTypes = creation.deviceTypesForRuntime(
      state.runtimeId,
      choices ? choices.ios : [],
    )
    const deviceOptions = choices
      ? choices.android.devices.map((device) => ({
          value: device.id,
          label: device.name,
        }))
      : []
    const imageOptions = choices
      ? choices.android.images.map((entry) => ({
          value: entry,
          label: creation.systemImageLabel(entry),
        }))
      : []

    const body = []
    body.push(
      ui.row({ key: "add-platform-row", w: "full", gap: 6, align: "center" }, [
        ui.button({
          key: "add-platform-ios",
          text: "iOS",
          size: "small",
          variant: platform === "ios" ? "neutral" : "ghost-muted",
          pressed: platform === "ios",
          disabled: state.submitting,
          onPress: () => setPlatform("ios"),
        }),
        ui.button({
          key: "add-platform-android",
          text: "Android",
          size: "small",
          variant: platform === "android" ? "neutral" : "ghost-muted",
          pressed: platform === "android",
          disabled: state.submitting,
          onPress: () => setPlatform("android"),
        }),
      ]),
    )
    if (state.error) body.push(alertBox("add-error", state.error))

    if (status === "loading") {
      if (!state.error) {
        body.push(
          ui.row({ key: "add-loading", gap: 8, align: "center", py: 6 }, [
            ui.loader({ key: "add-loading-spinner", size: 14 }),
            ui.text("Loading simulator choices…", { size: 13, color: "text-muted" }),
          ]),
        )
      }
      body.push(
        ui.row({ key: "add-loading-actions", w: "full", justify: "end", gap: 8, pt: 4 }, [
          ui.button({
            key: "add-loading-close",
            text: "Close",
            variant: "neutral",
            disabled: state.submitting,
            onPress: close,
          }),
        ]),
      )
    } else if (status === "error") {
      const message =
        platform === "ios"
          ? (choices && choices.iosError) || "Couldn’t list iOS simulators."
          : (choices && choices.android && choices.android.error) ||
            "Couldn’t list Android emulators."
      body.push(alertBox("add-choices-error", message))
      const actions = [
        ui.button({
          key: "add-error-close",
          text: "Close",
          variant: "neutral",
          onPress: close,
        }),
      ]
      if (platform === "android") {
        actions.push(
          ui.button({
            key: "add-error-studio",
            text: "Open Android Studio setup",
            variant: "contrast",
            onPress: openStudio,
          }),
        )
      }
      body.push(
        ui.row({ key: "add-error-actions", w: "full", justify: "end", gap: 8 }, actions),
      )
    } else if (status === "empty") {
      if (platform === "ios") {
        body.push(
          ui.text(
            "No available iOS runtime. Install one in Xcode, then reopen this dialog.",
            NOTE_TEXT,
            { key: "add-ios-empty" },
          ),
        )
        body.push(
          ui.row({ key: "add-ios-empty-actions", w: "full", justify: "end", gap: 8 }, [
            ui.button({
              key: "add-empty-close",
              text: "Close",
              variant: "neutral",
              onPress: close,
            }),
            ui.button({
              key: "add-open-simulator",
              text: "Open Simulator app",
              variant: "contrast",
              loading: state.submitting,
              disabled: state.submitting,
              onPress: () => void openSimulatorApp(),
            }),
          ]),
        )
      } else {
        body.push(
          ui.col({ key: "add-android-empty", w: "full", gap: 6 }, [
            ui.text("No Android system images installed. Run:", NOTE_TEXT),
            ui.box(
              {
                key: "add-android-sdkmanager",
                w: "full",
                px: 8,
                py: 6,
                radius: 4,
                fill: "surface-2",
              },
              [
                ui.text(
                  'sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"',
                  { size: 12, mono: true, selectable: true, color: "text-base", wrap: true },
                ),
              ],
            ),
            ui.text("Then reopen this dialog.", NOTE_TEXT),
          ]),
        )
        body.push(
          ui.row({ key: "add-android-empty-actions", w: "full", justify: "end", gap: 8 }, [
            ui.button({
              key: "add-empty-close",
              text: "Close",
              variant: "neutral",
              onPress: close,
            }),
            ui.button({
              key: "add-open-studio",
              text: "Open Android Studio setup",
              variant: "contrast",
              onPress: openStudio,
            }),
          ]),
        )
      }
    } else {
      const form = []
      if (platform === "android" && choices && choices.android.devices.length === 0) {
        form.push(
          ui.text(
            "No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog.",
            NOTE_TEXT,
            { key: "add-no-profiles", w: "full" },
          ),
        )
      }
      form.push(
        ui.col({ key: "add-name-field", w: "full", gap: 4 }, [
          fieldLabel("add-name-label", "Name"),
          ui.field({
            key: "add-name-input",
            editor,
            w: "full",
            label: "Name",
            placeholder: "Name",
            disabled: state.submitting,
            invalid: state.nameTouched && !nameValid,
            onSubmit: () => {
              void submit()
            },
          }),
          ...(state.nameTouched && !nameValid
            ? [
                ui.text("Use between 1 and 64 characters.", HINT_TEXT, {
                  key: "add-name-hint",
                }),
              ]
            : []),
        ]),
      )
      if (platform === "ios") {
        form.push(
          ui.col({ key: "add-ios-device-type", w: "full", gap: 4 }, [
            fieldLabel("add-ios-device-label", "Device type"),
            ui.select({
              key: "add-ios-device-select",
              label: "Device type",
              value: state.deviceTypeId,
              options: deviceTypes.map((entry) => ({
                value: entry.id,
                label: entry.name,
              })),
              disabled: state.submitting || deviceTypes.length === 0,
              placeholder: "Device type",
              onChange: (event) => {
                if (event && typeof event.value === "string") {
                  chooseDeviceType(event.value)
                }
              },
            }),
          ]),
          ui.col({ key: "add-ios-runtime", w: "full", gap: 4 }, [
            fieldLabel("add-ios-runtime-label", "iOS version"),
            ui.select({
              key: "add-ios-runtime-select",
              label: "iOS version",
              value: state.runtimeId,
              options: (choices ? choices.ios : []).map((entry) => ({
                value: entry.id,
                label: `${entry.name}${entry.build ? ` (${entry.build})` : ""}`,
              })),
              disabled: state.submitting,
              placeholder: "iOS version",
              onChange: (event) => {
                if (event && typeof event.value === "string") {
                  chooseRuntime(event.value)
                }
              },
            }),
          ]),
        )
      } else {
        form.push(
          ui.col({ key: "add-android-device", w: "full", gap: 4 }, [
            fieldLabel("add-android-device-label", "Device"),
            ui.select({
              key: "add-android-device-select",
              label: "Device",
              value: state.deviceId,
              options: deviceOptions,
              disabled: state.submitting || deviceOptions.length === 0,
              placeholder: "Device",
              onChange: (event) => {
                if (event && typeof event.value === "string") {
                  chooseAndroidDevice(event.value)
                }
              },
            }),
          ]),
          ui.col({ key: "add-android-image", w: "full", gap: 4 }, [
            fieldLabel("add-android-image-label", "System image"),
            ui.select({
              key: "add-android-image-select",
              label: "System image",
              value: state.image,
              options: imageOptions,
              disabled: state.submitting || imageOptions.length === 0,
              placeholder: "System image",
              onChange: (event) => {
                if (event && typeof event.value === "string") {
                  chooseAndroidImage(event.value)
                }
              },
            }),
          ]),
        )
      }
      form.push(
        ui.row({ key: "add-actions", w: "full", justify: "end", gap: 8, pt: 4 }, [
          ui.button({
            key: "add-cancel",
            text: "Cancel",
            variant: "neutral",
            disabled: state.submitting,
            onPress: close,
          }),
          ui.button({
            key: "add-submit",
            text: state.submitting ? "Adding…" : "Add",
            variant: "contrast",
            loading: state.submitting,
            disabled: !ready || state.loading || state.submitting,
            onPress: () => {
              void submit()
            },
          }),
        ]),
      )
      body.push(ui.col({ key: "add-form", w: "full", gap: 10 }, form))
    }

    return ui.col({ key: "add-simulator-dialog", w: "full", gap: 0, fill: "bg-base" }, [
      ui.dialogHeader({
        key: "add-header",
        title: "Add simulator",
        wrapTitle: false,
        closeLabel: "Close",
        hideClose: state.submitting,
      }),
      ui.col({ key: "add-body", w: "full", px: 16, pt: 4, pb: 16, gap: 12 }, body),
    ])
  }

  return { close, dismiss, open, render, state, submit, version }
}

module.exports = { create }
