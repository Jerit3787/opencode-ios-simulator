// Mini view / popout preview dialog: polls state and the screenshot RPC every
// 800 ms and displays the frame through Images.FromEncoded.

const ui = require("@opencode/ui")
const { errorText } = require("./errors")
const { createPreviewState, PREVIEW_POLL_SECONDS } = require("./state")
const { FRAME_MAX_SIZE, decodePngImage, imageStatus, replaceImage } = require("./stream")

const MUTED_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "text-muted",
})

const SIZE_TEXT = Object.freeze({
  size: 12,
  lineHeight: 18,
  color: "text-weak",
  tabular: true,
})

function create(env) {
  const state = createPreviewState()

  function version() {
    const status = imageStatus(env.Images, state.image)
    return `${env.changed.Version()}|${state.generation}|${state.mode}|${status}`
  }

  function releaseImage() {
    if (!state.image) return
    replaceImage(env.Images, state.image, null)
    state.image = undefined
  }

  function isCurrent(generation) {
    return !env.disposed && state.open && state.generation === generation
  }

  async function refresh(generation) {
    if (!isCurrent(generation) || state.refreshing) return
    state.refreshing = true
    try {
      const rpc = env.rpcFor(state.sessionID)
      const current = await rpc("state", {})
      if (!isCurrent(generation)) return
      let changed = false
      const deviceName =
        current && current.attached && current.attached.name
          ? current.attached.name
          : "Simulator"
      if (state.deviceName !== deviceName) {
        state.deviceName = deviceName
        changed = true
      }
      if (!current || !current.attached) {
        state.frameToken = undefined
        if (state.png) {
          releaseImage()
          state.png = undefined
          state.width = undefined
          state.height = undefined
          changed = true
        }
        if (state.error) {
          state.error = undefined
          changed = true
        }
        if (state.loading) {
          state.loading = false
          changed = true
        }
        if (changed) env.redraw()
        return
      }
      const shot = await rpc("frame", { previous: state.frameToken })
      if (!isCurrent(generation)) return
      if (!shot || typeof shot !== "object") {
        state.loading = false
        if (!state.png) state.error = "The screenshot was empty."
        env.redraw()
        return
      }
      if (typeof shot.token === "string" && shot.unchanged && state.png) {
        state.frameToken = shot.token
      }
      if (shot.unchanged) {
        if (!state.png) state.frameToken = undefined
        if (state.loading || state.error) {
          state.loading = false
          state.error = undefined
          changed = true
        }
        if (changed) env.redraw()
        return
      }
      if (typeof shot.png !== "string" || shot.png.length === 0) {
        state.loading = false
        if (!state.png) state.error = "The screenshot was empty."
        env.redraw()
        return
      }
      if (shot.png !== state.png) {
        const image = decodePngImage(env.Images, shot.png, FRAME_MAX_SIZE)
        if (!image) {
          state.error = "Couldn’t decode the screenshot."
          state.loading = false
          env.redraw()
          return
        }
        const previous = state.image
        state.image = image
        replaceImage(env.Images, previous, image)
        state.png = shot.png
        state.width = shot.width
        state.height = shot.height
        if (typeof shot.token === "string") state.frameToken = shot.token
        changed = true
      }
      if (state.loading || state.error) {
        state.loading = false
        state.error = undefined
        changed = true
      }
      if (changed) env.redraw()
    } catch (cause) {
      if (!isCurrent(generation)) return
      const message = errorText(cause)
      state.loading = false
      if (state.error !== message) {
        state.error = message
        env.redraw()
      }
    } finally {
      state.refreshing = false
    }
  }

  function startLoop(generation) {
    task.spawn(async () => {
      while (isCurrent(generation)) {
        await refresh(generation)
        if (!isCurrent(generation)) break
        await task.wait(PREVIEW_POLL_SECONDS)
        if (!isCurrent(generation)) break
        // The host may publish the dialog's open state with its next commit;
        // only stop after a refresh and a short wait once it reports closed.
        if (!env.Dialog.IsOpen("preview")) break
      }
      if (state.generation === generation && state.open && !env.disposed) {
        if (!env.Dialog.IsOpen("preview")) {
          state.open = false
          state.generation += 1
          releaseImage()
          state.png = undefined
          state.image = undefined
          state.loading = false
          env.redraw()
        }
      }
    })
  }

  function open(data) {
    const sessionID = data && typeof data.sessionID === "string" ? data.sessionID : ""
    if (!sessionID) return
    if (state.open) releaseImage()
    state.generation += 1
    const generation = state.generation
    state.open = true
    state.sessionID = sessionID
    state.mode = data.mode === "popout" ? "popout" : "mini"
    state.png = undefined
    state.image = undefined
    state.width = undefined
    state.height = undefined
    state.deviceName = "Simulator"
    state.loading = true
    state.error = undefined
    state.refreshing = false
    env.Dialog.Open("preview", { sessionID, mode: state.mode })
    env.redraw()
    startLoop(generation)
  }

  function close() {
    state.open = false
    state.generation += 1
    releaseImage()
    state.png = undefined
    state.image = undefined
    state.loading = false
    env.Dialog.Close()
    env.redraw()
  }

  function dismiss() {
    if (!state.open) return
    state.open = false
    state.generation += 1
    releaseImage()
    state.png = undefined
    state.image = undefined
    state.loading = false
    env.redraw()
  }

  function toggleMode() {
    if (!state.open) return
    state.mode = state.mode === "mini" ? "popout" : "mini"
    env.redraw()
  }

  function dispose() {
    state.open = false
    state.generation += 1
    releaseImage()
    state.png = undefined
    state.image = undefined
    state.loading = false
  }

  function openPane() {
    const sessionID = state.sessionID
    if (sessionID) {
      env.Layout.OpenPanel("simulator", { sessionId: sessionID })
    }
    close()
  }

  function render(view) {
    if (!state.open) return null
    const loading = state.loading
    const hasImage = !!state.image
    const stageHeight = state.mode === "mini" ? 280 : 380
    const stageChildren = []
    if (hasImage) {
      stageChildren.push(
        ui.image({
          key: "preview-image",
          image: state.image,
          w: "full",
          h: "full",
          fit: "contain",
          placeholder: "bg-weak",
          label: `Live preview of ${state.deviceName}`,
        }),
      )
    } else {
      stageChildren.push(
        ui.text(
          loading ? "Loading preview…" : "No simulator attached.",
          { ...MUTED_TEXT, key: "preview-placeholder", textAlign: "center" },
        ),
      )
    }
    const footer = [
      ui.text(
        state.width && state.height ? `${state.width}×${state.height}` : "",
        SIZE_TEXT,
        { key: "preview-size" },
      ),
      ui.spacer({ key: "preview-spacer" }),
      ui.button({
        key: "preview-close",
        text: "Close",
        variant: "neutral",
        onPress: close,
      }),
      ui.button({
        key: "preview-toggle",
        text: state.mode === "mini" ? "Pop out" : "Mini view",
        variant: "neutral",
        onPress: toggleMode,
      }),
      ui.button({
        key: "preview-open-pane",
        text: "Open pane",
        variant: "contrast",
        onPress: openPane,
      }),
    ]
    return ui.col({ key: "preview-dialog", w: "full", gap: 0, fill: "bg-base" }, [
      ui.dialogHeader({
        key: "preview-header",
        title: "Simulator",
        description: state.deviceName,
        wrapTitle: false,
        closeLabel: "Close",
      }),
      ui.col({ key: "preview-body", w: "full", px: 16, pt: 4, pb: 12, gap: 10 }, [
        ui.frame(
          {
            key: "preview-stage",
            w: "full",
            h: stageHeight,
            radius: 12,
            fill: "bg-weak",
            border: "border-weak",
            borderWidth: 0.5,
            center: true,
            clip: true,
          },
          stageChildren,
        ),
        ...(state.error
          ? [
              ui.box(
                {
                  key: "preview-error",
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
            ]
          : []),
        ui.row(
          { key: "preview-footer", w: "full", align: "center", gap: 8 },
          footer,
        ),
      ]),
    ])
  }

  return { close, dismiss, dispose, open, openPane, render, state, toggleMode, version }
}

module.exports = { create }
