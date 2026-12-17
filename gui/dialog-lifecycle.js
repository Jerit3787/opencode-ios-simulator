// Device lifecycle dialog: rename, erase/delete iOS simulators and rename,
// wipe, delete Android AVDs, using the lifecycle copy from the old pane.

const ui = require("@opencode/ui")
const creation = require("./creation")
const { errorText } = require("./errors")
const { LIFECYCLE_SUCCESS_TITLES, isRenamingMode, lifecycleDialogCopy } = require("./lifecycle")
const { createLifecycleState } = require("./state")

const BODY_TEXT = Object.freeze({
  size: 13,
  lineHeight: 20,
  color: "text-base",
  wrap: true,
})

const WARNING_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "status-warning",
  wrap: true,
})

const DANGER_WARNING_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "status-danger",
  wrap: true,
})

const HINT_TEXT = Object.freeze({
  size: 11,
  lineHeight: 16,
  color: "status-danger",
  wrap: true,
})

function create(env) {
  const state = createLifecycleState()
  const editor = env.editors.lifecycleName

  editor.Changed.Connect(() => {
    if (!state.open) return
    env.redraw()
  })

  function version() {
    return `${env.changed.Version()}|${editor.Version()}`
  }

  function open(data) {
    if (!data || typeof data.sessionID !== "string" || typeof data.mode !== "string") return
    state.generation += 1
    state.open = true
    state.data = {
      sessionID: data.sessionID,
      mode: data.mode,
      deviceName: typeof data.deviceName === "string" ? data.deviceName : "Simulator",
      id: typeof data.id === "string" ? data.id : "",
      ...(typeof data.udid === "string" && data.udid ? { udid: data.udid } : {}),
    }
    state.submitting = false
    state.error = undefined
    editor.SetText(isRenamingMode(data.mode) ? state.data.deviceName : "")
    env.Dialog.Open("lifecycle", { ...state.data })
    env.redraw()
  }

  function close() {
    if (state.submitting) return
    state.open = false
    state.generation += 1
    state.data = undefined
    env.Dialog.Close()
    env.redraw()
  }

  function dismiss() {
    if (state.submitting) return
    state.open = false
    state.generation += 1
    state.data = undefined
    env.redraw()
  }

  function currentUdid(data) {
    if (data.udid) return data.udid
    if (typeof env.attachedUdidFor === "function") {
      const udid = env.attachedUdidFor(data.sessionID)
      if (udid) return udid
    }
    return undefined
  }

  async function submit() {
    const data = state.data
    if (!data || state.submitting) return
    const copy = lifecycleDialogCopy(data.mode, data.deviceName)
    const renaming = isRenamingMode(data.mode)
    const name = editor.Text().trim()
    if (renaming && !creation.isCreationNameValid(name)) {
      state.error = "Name must be between 1 and 64 characters."
      env.redraw()
      return
    }
    state.submitting = true
    state.error = undefined
    env.redraw()
    const sessionID = data.sessionID
    const udid = currentUdid(data)
    try {
      const rpc = env.rpcFor(sessionID)
      let next
      switch (data.mode) {
        case "rename":
          next = await rpc("rename", { ...(udid ? { udid } : {}), name })
          break
        case "rename_avd":
          next = await rpc("renameAvd", { id: data.id, name })
          break
        case "erase":
          next = await rpc("erase", { ...(udid ? { udid } : {}) })
          break
        case "delete":
          next = await rpc("deleteDevice", { ...(udid ? { udid } : {}) })
          break
        case "wipe_avd":
          next = await rpc("wipeAvd", { id: data.id })
          break
        case "delete_avd":
          next = await rpc("deleteAvd", { name: data.id })
          break
        default:
          throw new Error("Unknown device action.")
      }
      void next
      state.submitting = false
      state.open = false
      state.generation += 1
      const title = LIFECYCLE_SUCCESS_TITLES[data.mode] || copy.title
      const deviceName = data.deviceName
      state.data = undefined
      env.Dialog.Close()
      env.Toast.Show({ title, description: deviceName })
      if (typeof env.clearPanelFrame === "function") {
        env.clearPanelFrame(sessionID)
      }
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

  function render(view) {
    const data = state.data
    if (!state.open || !data) return null
    const copy = lifecycleDialogCopy(data.mode, data.deviceName)
    const renaming = isRenamingMode(data.mode)
    const name = editor.Text()
    const nameValid = creation.isCreationNameValid(name)
    const ready = !renaming || nameValid

    const body = [
      ui.text(copy.description, BODY_TEXT, { key: "lifecycle-description", w: "full" }),
    ]
    if (state.error) {
      body.push(
        ui.box(
          {
            key: "lifecycle-error",
            w: "full",
            px: 10,
            py: 8,
            radius: 6,
            fill: "status-danger-bg",
            border: "status-danger",
            borderWidth: 0.5,
          },
          [
            ui.text(state.error, {
              size: 12,
              lineHeight: 18,
              color: "status-danger",
              role: "alert",
              wrap: true,
            }),
          ],
        ),
      )
    }
    if (renaming) {
      body.push(
        ui.col({ key: "lifecycle-name", w: "full", gap: 4 }, [
          ui.text("Name", {
            size: 12,
            weight: "medium",
            lineHeight: 16,
            color: "text-weak",
          }),
          ui.field({
            key: "lifecycle-name-input",
            editor,
            w: "full",
            label: "Name",
            placeholder: "Name",
            disabled: state.submitting,
            invalid: name.trim().length > 0 && !nameValid,
            onSubmit: () => {
              void submit()
            },
          }),
          ...(name.trim().length > 0 && !nameValid
            ? [
                ui.text("Use between 1 and 64 characters.", HINT_TEXT, {
                  key: "lifecycle-name-hint",
                }),
              ]
            : []),
        ]),
      )
    }
    if (copy.warning) {
      body.push(
        ui.box(
          {
            key: "lifecycle-warning",
            w: "full",
            px: 10,
            py: 8,
            radius: 6,
            fill: copy.destructive ? "status-danger-bg" : "status-warning-bg",
            border: copy.destructive ? "status-danger" : "status-warning",
            borderWidth: 0.5,
          },
          [
            ui.text(
              copy.warning,
              copy.destructive ? DANGER_WARNING_TEXT : WARNING_TEXT,
            ),
          ],
        ),
      )
    }
    body.push(
      ui.row({ key: "lifecycle-actions", w: "full", justify: "end", gap: 8, pt: 4 }, [
        ui.button({
          key: "lifecycle-cancel",
          text: "Cancel",
          variant: "neutral",
          disabled: state.submitting,
          onPress: close,
        }),
        ui.button({
          key: "lifecycle-submit",
          text: state.submitting ? copy.busy : copy.action,
          variant: copy.destructive ? "danger" : "contrast",
          loading: state.submitting,
          disabled: !ready || state.submitting,
          onPress: () => {
            void submit()
          },
        }),
      ]),
    )

    return ui.col({ key: "lifecycle-dialog", w: "full", gap: 0, fill: "bg-base" }, [
      ui.dialogHeader({
        key: "lifecycle-header",
        title: copy.title,
        wrapTitle: false,
        closeLabel: "Close",
        hideClose: state.submitting,
      }),
      ui.col({ key: "lifecycle-body", w: "full", px: 16, pt: 4, pb: 16, gap: 12 }, body),
    ])
  }

  return { close, dismiss, open, render, state, submit, version }
}

module.exports = { create }
