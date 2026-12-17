// Screenshot editor dialog. The GUI has no canvas, so strokes and crop previews
// are rendered to a PNG by the server's annotateScreenshot RPC and shown via
// Images.FromEncoded + ui.surface. Save writes the edited PNG through
// saveScreenshot.

const ui = require("@opencode/ui")
const { errorText } = require("./errors")
const {
  EDITOR_COLORS,
  appendStrokePoint,
  normalizeCrop,
  normalizedImagePoint,
  penWidth,
  pngDimensions,
} = require("./screenshot-editor-model")
const { createEditorState } = require("./state")
const { decodePngImage, replaceImage } = require("./stream")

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

function cloneStrokes(strokes) {
  return strokes.map((stroke) => ({
    color: stroke.color,
    width: stroke.width,
    points: stroke.points.map((point) => ({ x: point.x, y: point.y })),
  }))
}

function cloneCrop(crop) {
  return crop
    ? { x: crop.x, y: crop.y, width: crop.width, height: crop.height }
    : undefined
}

function create(env) {
  const state = createEditorState()

  function version() {
    const status = state.image
      ? (() => {
          try {
            const value = env.Images.State(state.image)
            return value && value.status ? value.status : "none"
          } catch {
            return "failed"
          }
        })()
      : "none"
    return `${env.changed.Version()}|${state.generation}|${state.seq}|${status}`
  }

  function releaseImage() {
    if (!state.image) return
    replaceImage(env.Images, state.image, null)
    state.image = undefined
  }

  function pointFrom(event) {
    if (!event || typeof event.nx !== "number" || typeof event.ny !== "number") {
      return undefined
    }
    if (event.inside === false) return undefined
    return normalizedImagePoint(event.nx, event.ny, state.width, state.height)
  }

  function requestRender(sourceEnv) {
    const generation = state.generation
    state.rendering = true
    state.seq += 1
    const seq = state.seq
    const sessionID = state.sessionID
    const png = state.basePng
    const strokes = cloneStrokes(state.strokes)
    const crop = cloneCrop(state.crop)
    sourceEnv.redraw()
    task.spawn(async () => {
      try {
        const rpc = sourceEnv.rpcFor(sessionID)
        const result = await rpc("annotateScreenshot", {
          png,
          strokes,
          ...(crop ? { crop } : {}),
          applyCrop: false,
        })
        if (
          !state.open ||
          state.generation !== generation ||
          state.seq !== seq ||
          !result ||
          typeof result.png !== "string"
        ) {
          return
        }
        const image = decodePngImage(sourceEnv.Images, result.png)
        if (!image) throw new Error("Couldn’t decode the edited screenshot.")
        const previous = state.image
        state.image = image
        replaceImage(sourceEnv.Images, previous, image)
        state.previewPng = result.png
        state.width = result.width
        state.height = result.height
        state.renderedSeq = seq
        state.rendering = false
        state.error = undefined
        sourceEnv.redraw()
      } catch (cause) {
        if (
          !state.open ||
          state.generation !== generation ||
          state.seq !== seq
        ) {
          return
        }
        state.rendering = false
        state.error = errorText(cause)
        sourceEnv.redraw()
      }
    })
  }

  function open(data) {
    const sessionID = data && typeof data.sessionID === "string" ? data.sessionID : ""
    const png = data && typeof data.png === "string" ? data.png : ""
    if (!sessionID || !png) return
    releaseImage()
    state.generation += 1
    state.open = true
    state.sessionID = sessionID
    state.deviceName =
      data && typeof data.deviceName === "string" && data.deviceName
        ? data.deviceName
        : "Simulator"
    state.originalPng = png
    state.basePng = png
    state.previewPng = png
    const dims = pngDimensions(png)
    state.originalWidth = dims ? dims.width : 0
    state.originalHeight = dims ? dims.height : 0
    state.width = state.originalWidth
    state.height = state.originalHeight
    state.strokes = []
    state.tool = "pen"
    state.color = EDITOR_COLORS[0]
    state.draft = undefined
    state.cropStart = undefined
    state.crop = undefined
    state.drawing = false
    state.saving = false
    state.rendering = false
    state.error = undefined
    state.seq = 0
    state.renderedSeq = 0
    state.image = decodePngImage(env.Images, png)
    if (!state.image || !dims) {
      state.error = "Couldn’t load the screenshot."
    }
    env.Dialog.Open("screenshot-editor", {
      sessionID,
      png,
      deviceName: state.deviceName,
    })
    env.redraw()
  }

  function close() {
    if (state.saving) return
    state.open = false
    state.generation += 1
    releaseImage()
    state.image = undefined
    env.Dialog.Close()
    env.redraw()
  }

  function dismiss() {
    if (state.saving || !state.open) return
    state.open = false
    state.generation += 1
    releaseImage()
    state.image = undefined
    env.redraw()
  }

  function dispose() {
    state.open = false
    state.generation += 1
    releaseImage()
    state.image = undefined
  }

  function reset() {
    if (state.saving) return
    state.seq += 1
    state.basePng = state.originalPng
    state.previewPng = state.originalPng
    state.width = state.originalWidth
    state.height = state.originalHeight
    state.strokes = []
    state.crop = undefined
    state.cropStart = undefined
    state.draft = undefined
    state.tool = "pen"
    state.drawing = false
    state.rendering = false
    state.error = undefined
    state.renderedSeq = state.seq
    const image = decodePngImage(env.Images, state.originalPng)
    const previous = state.image
    state.image = image
    replaceImage(env.Images, previous, image)
    if (!image) state.error = "Couldn’t load the screenshot."
    env.redraw()
  }

  function undo() {
    if (state.saving) return
    if (state.strokes.length > 0) {
      state.strokes.pop()
      requestRender(env)
      return
    }
    if (state.crop) {
      state.crop = undefined
      requestRender(env)
    }
  }

  function chooseTool(next) {
    if (state.saving || (next !== "pen" && next !== "crop")) return
    const hadCrop = !!state.crop
    state.tool = next
    state.crop = undefined
    state.cropStart = undefined
    if (hadCrop && !state.drawing) requestRender(env)
    else env.redraw()
  }

  function chooseColor(color) {
    if (state.saving) return
    state.color = color
    env.redraw()
  }

  function applyCrop() {
    if (state.saving || !state.crop || state.width <= 0) return
    const crop = cloneCrop(state.crop)
    const strokes = cloneStrokes(state.strokes)
    const png = state.basePng
    const generation = state.generation
    const sessionID = state.sessionID
    state.seq += 1
    const seq = state.seq
    state.rendering = true
    env.redraw()
    task.spawn(async () => {
      try {
        const rpc = env.rpcFor(sessionID)
        const result = await rpc("annotateScreenshot", {
          png,
          strokes,
          crop,
          applyCrop: true,
        })
        if (
          !state.open ||
          state.generation !== generation ||
          state.seq !== seq ||
          !result ||
          typeof result.png !== "string"
        ) {
          return
        }
        const image = decodePngImage(env.Images, result.png)
        if (!image) throw new Error("Couldn’t decode the cropped screenshot.")
        const previous = state.image
        state.image = image
        replaceImage(env.Images, previous, image)
        state.basePng = result.png
        state.previewPng = result.png
        state.width = result.width
        state.height = result.height
        state.strokes = []
        state.crop = undefined
        state.cropStart = undefined
        state.draft = undefined
        state.tool = "pen"
        state.rendering = false
        state.renderedSeq = seq
        state.error = undefined
        env.redraw()
      } catch (cause) {
        if (
          !state.open ||
          state.generation !== generation ||
          state.seq !== seq
        ) {
          return
        }
        state.rendering = false
        state.error = errorText(cause)
        env.redraw()
      }
    })
  }

  function onPointerDown(event) {
    if (!state.open || state.saving || state.drawing) return
    if (event && event.button && event.button !== "left") return
    if (!state.image || state.width <= 0 || state.height <= 0) return
    const point = pointFrom(event)
    if (!point) return
    state.drawing = true
    if (state.tool === "pen") {
      state.cropStart = undefined
      state.draft = {
        color: state.color,
        width: penWidth(state.width),
        points: [point],
      }
    } else {
      state.draft = undefined
      state.cropStart = point
      if (state.crop) {
        state.crop = undefined
        env.redraw()
      }
    }
  }

  function onPointerMove(event) {
    if (!state.drawing || state.saving) return
    const point = pointFrom(event)
    if (!point) return
    if (state.tool === "pen") {
      if (state.draft) appendStrokePoint(state.draft, point)
      return
    }
    if (!state.cropStart) return
    state.crop = normalizeCrop(
      state.cropStart,
      point,
      state.width,
      state.height,
      2,
    ) || {
      x: Math.round(Math.min(state.cropStart.x, point.x)),
      y: Math.round(Math.min(state.cropStart.y, point.y)),
      width: 1,
      height: 1,
    }
  }

  function onPointerUp(event) {
    if (!state.drawing) return
    state.drawing = false
    if (state.saving) {
      state.draft = undefined
      state.cropStart = undefined
      return
    }
    if (state.tool === "pen") {
      const draft = state.draft
      state.draft = undefined
      if (!draft) return
      const point = pointFrom(event)
      if (point) appendStrokePoint(draft, point)
      if (draft.points.length > 0) state.strokes.push(draft)
      requestRender(env)
      return
    }
    const start = state.cropStart
    state.cropStart = undefined
    if (!start) return
    const point = pointFrom(event) || start
    state.crop = normalizeCrop(start, point, state.width, state.height, 8)
    requestRender(env)
  }

  async function save() {
    if (state.saving || !state.basePng || state.width <= 0) return
    const generation = state.generation
    const sessionID = state.sessionID
    state.saving = true
    state.error = undefined
    env.redraw()
    try {
      const rpc = env.rpcFor(sessionID)
      let finalPng = state.previewPng
      if (state.crop || state.seq !== state.renderedSeq) {
        const crop = cloneCrop(state.crop)
        const result = await rpc("annotateScreenshot", {
          png: state.basePng,
          strokes: cloneStrokes(state.strokes),
          ...(crop ? { crop } : {}),
          applyCrop: !!crop,
        })
        finalPng = result && typeof result.png === "string" ? result.png : ""
      } else if (state.strokes.length === 0) {
        finalPng = state.basePng
      }
      if (!finalPng) throw new Error("Couldn’t encode the screenshot.")
      const saved = await rpc("saveScreenshot", { open: false, png: finalPng })
      if (state.generation !== generation) return
      state.saving = false
      state.open = false
      state.generation += 1
      releaseImage()
      state.image = undefined
      env.Dialog.Close()
      env.Toast.Show({
        title: "Screenshot saved",
        description: saved && typeof saved.path === "string" ? saved.path : "",
      })
      env.redraw()
    } catch (cause) {
      if (state.generation !== generation) return
      state.saving = false
      state.error = errorText(cause)
      env.redraw()
    }
  }

  function render(view) {
    if (!state.open) return null
    const canEdit = !!state.image && !state.saving
    const toolbar = [
      ui.button({
        key: "editor-tool-pen",
        text: "Pen",
        size: "small",
        variant: state.tool === "pen" ? "neutral" : "ghost-muted",
        pressed: state.tool === "pen",
        disabled: state.saving,
        onPress: () => chooseTool("pen"),
      }),
      ui.button({
        key: "editor-tool-crop",
        text: "Crop",
        size: "small",
        variant: state.tool === "crop" ? "neutral" : "ghost-muted",
        pressed: state.tool === "crop",
        disabled: state.saving,
        onPress: () => chooseTool("crop"),
      }),
    ]
    for (let index = 0; index < EDITOR_COLORS.length; index += 1) {
      const entry = EDITOR_COLORS[index]
      const active = state.color === entry
      toolbar.push(
        ui.box({
          key: `editor-color-${index}`,
          role: "button",
          label: `Pen colour ${entry}`,
          focusable: true,
          w: 20,
          h: 20,
          radius: 10,
          fill: ui.hex(entry),
          border: active ? "border-strong" : "border-base",
          borderWidth: active ? 2 : 1,
          cursor: "pointer",
          onPress: () => chooseColor(entry),
        }),
      )
    }
    toolbar.push(
      ui.button({
        key: "editor-undo",
        text: "Undo",
        size: "small",
        variant: "ghost-muted",
        disabled: state.saving || (state.strokes.length === 0 && !state.crop),
        onPress: undo,
      }),
      ui.button({
        key: "editor-reset",
        text: "Reset",
        size: "small",
        variant: "ghost-muted",
        disabled: state.saving || !state.basePng,
        onPress: reset,
      }),
    )
    if (state.tool === "crop" && state.crop) {
      toolbar.push(
        ui.button({
          key: "editor-apply-crop",
          text: "Apply crop",
          size: "small",
          variant: "neutral",
          pressed: true,
          disabled: state.saving,
          onPress: applyCrop,
        }),
      )
    }

    const stageChildren = []
    if (state.image) {
      stageChildren.push(
        ui.surface({
          key: "editor-surface",
          image: state.image,
          w: "full",
          h: "full",
          fit: "contain",
          placeholder: "bg-weak",
          label: `Screenshot editor, ${state.deviceName}`,
          onPointerDown,
          onPointerMove,
          onPointerUp,
        }),
      )
    } else {
      stageChildren.push(
        ui.text("Loading screenshot…", { ...MUTED_TEXT, key: "editor-loading" }),
      )
    }

    return ui.col(
      { key: "screenshot-editor-dialog", w: "full", h: "full", gap: 0, fill: "bg-base" },
      [
        ui.dialogHeader({
          key: "editor-header",
          title: "Screenshot editor",
          description: state.deviceName,
          wrapTitle: false,
          closeLabel: "Close",
          hideClose: state.saving,
          shrink: false,
        }),
        ui.col(
          {
            key: "editor-body",
            w: "full",
            grow: 1,
            minH: 0,
            px: 16,
            pt: 6,
            pb: 12,
            gap: 10,
          },
          [
            ui.row(
              { key: "editor-toolbar", w: "full", gap: 6, align: "center", wrap: true, shrink: false },
              toolbar,
            ),
            ui.frame(
              {
                key: "editor-stage",
                w: "full",
                grow: 1,
                minH: 120,
                radius: 8,
                fill: "bg-weak",
                border: "border-weak",
                borderWidth: 0.5,
                clip: true,
                center: true,
              },
              stageChildren,
            ),
            ...(state.error
              ? [
                  ui.box(
                    {
                      key: "editor-error",
                      w: "full",
                      px: 10,
                      py: 8,
                      radius: 6,
                      fill: "status-danger-bg",
                      border: "status-danger",
                      borderWidth: 0.5,
                      shrink: false,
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
              { key: "editor-footer", w: "full", align: "center", gap: 8, shrink: false },
              [
                ui.text(
                  state.width > 0 ? `${state.width}×${state.height}` : "",
                  SIZE_TEXT,
                  { key: "editor-size" },
                ),
                ...(state.rendering
                  ? [ui.text("Rendering…", MUTED_TEXT, { key: "editor-rendering" })]
                  : []),
                ui.spacer({ key: "editor-spacer" }),
                ui.button({
                  key: "editor-close",
                  text: "Close",
                  variant: "neutral",
                  disabled: state.saving,
                  onPress: close,
                }),
                ui.button({
                  key: "editor-save",
                  text: state.saving ? "Saving…" : "Save",
                  variant: "contrast",
                  loading: state.saving,
                  disabled: !canEdit || state.saving || state.width === 0,
                  onPress: () => {
                    void save()
                  },
                }),
              ],
            ),
          ],
        ),
      ],
    )
  }

  return {
    applyCrop,
    close,
    dismiss,
    dispose,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    open,
    render,
    reset,
    save,
    state,
    undo,
    version,
  }
}

module.exports = { create }
