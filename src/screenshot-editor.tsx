import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
} from "solid-js"
import { modalKeyAction, nextFocusIndex } from "./focus"
import {
  imagePoint,
  normalizeCrop,
  penWidth,
  type EditorPoint,
  type EditorRect,
  type EditorStroke,
} from "./screenshot-editor-model"

const COLORS = ["#ff3b30", "#ffcc00", "#34c759", "#4a9eff", "#ffffff", "#111111"]

export type ScreenshotEditorProps = {
  open: boolean
  png?: string
  deviceName: string
  saving: boolean
  error?: string
  onClose: () => void
  onSave: (png: string) => void
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: EditorStroke,
): void {
  const points = stroke.points
  if (points.length === 0) return
  context.save()
  context.strokeStyle = stroke.color
  context.fillStyle = stroke.color
  context.lineWidth = stroke.width
  context.lineCap = "round"
  context.lineJoin = "round"
  if (points.length === 1) {
    context.beginPath()
    context.arc(points[0]!.x, points[0]!.y, stroke.width / 2, 0, Math.PI * 2)
    context.fill()
    context.restore()
    return
  }
  context.beginPath()
  context.moveTo(points[0]!.x, points[0]!.y)
  for (const point of points.slice(1)) context.lineTo(point.x, point.y)
  context.stroke()
  context.restore()
}

function drawCrop(
  context: CanvasRenderingContext2D,
  rect: EditorRect,
  width: number,
  height: number,
): void {
  context.save()
  context.fillStyle = "rgba(0, 0, 0, .45)"
  context.fillRect(0, 0, width, rect.y)
  context.fillRect(0, rect.y + rect.height, width, height - rect.y - rect.height)
  context.fillRect(0, rect.y, rect.x, rect.height)
  context.fillRect(
    rect.x + rect.width,
    rect.y,
    width - rect.x - rect.width,
    rect.height,
  )
  context.strokeStyle = "#4a9eff"
  context.lineWidth = Math.max(2, width / 500)
  context.strokeRect(rect.x, rect.y, rect.width, rect.height)
  context.restore()
}

function renderComposite(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  strokes: readonly EditorStroke[],
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height)
  context.drawImage(source, 0, 0, width, height)
  for (const stroke of strokes) drawStroke(context, stroke)
}

export function ScreenshotEditor(props: ScreenshotEditorProps) {
  const [tool, setTool] = createSignal<"pen" | "crop">("pen")
  const [color, setColor] = createSignal(COLORS[0]!)
  const [strokes, setStrokes] = createSignal<EditorStroke[]>([])
  const [crop, setCrop] = createSignal<EditorRect>()
  const [imageSize, setImageSize] = createSignal({ width: 0, height: 0 })
  const [imageVersion, setImageVersion] = createSignal(0)
  const [drawing, setDrawing] = createSignal(false)
  const [localError, setLocalError] = createSignal<string>()
  const [copied, setCopied] = createSignal(false)

  let canvasElement: HTMLCanvasElement | undefined
  let dialogElement: HTMLDivElement | undefined
  let source: CanvasImageSource | undefined
  let original: HTMLImageElement | undefined
  let cropStart: EditorPoint | undefined
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  createEffect(() => {
    const open = props.open
    const png = props.png
    if (!open || !png) {
      source = undefined
      original = undefined
      setStrokes([])
      setCrop(undefined)
      setImageSize({ width: 0, height: 0 })
      setImageVersion((value) => value + 1)
      return
    }
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      original = image
      source = image
      const canvas = canvasElement
      if (canvas) {
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
      }
      setStrokes([])
      setCrop(undefined)
      setImageSize({
        width: image.naturalWidth,
        height: image.naturalHeight,
      })
      setImageVersion((value) => value + 1)
      setLocalError(undefined)
    }
    image.onerror = () => {
      if (!cancelled) setLocalError("Couldn’t load the screenshot.")
    }
    image.src = `data:image/png;base64,${png}`
    onCleanup(() => {
      cancelled = true
    })
  })

  createEffect(() => {
    imageVersion()
    strokes()
    crop()
    const canvas = canvasElement
    if (!canvas || !source) return
    const context = canvas.getContext("2d")
    if (!context) return
    renderComposite(context, source, strokes(), canvas.width, canvas.height)
    const rect = crop()
    if (rect) drawCrop(context, rect, canvas.width, canvas.height)
  })

  createEffect(() => {
    if (!props.open) return
    queueMicrotask(() => dialogElement?.focus())
  })

  // OpenCode binds Escape to session.interrupt globally. A modal must consume
  // it in the capture phase, or closing the editor also stops the agent.
  createEffect(() => {
    if (!props.open) return
    const onKeyDown = (event: KeyboardEvent) => {
      const action = modalKeyAction(event.key, props.saving)
      if (!action) return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      if (action === "close") props.onClose()
      else if (action === "focus") trapFocus(event)
    }
    window.addEventListener("keydown", onKeyDown, true)
    onCleanup(() => window.removeEventListener("keydown", onKeyDown, true))
  })

  onCleanup(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })

  function focusableElements(): HTMLElement[] {
    if (!dialogElement) return []
    return Array.from(
      dialogElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0)
  }

  function trapFocus(event: KeyboardEvent): void {
    if (event.key !== "Tab") return
    const elements = focusableElements()
    if (elements.length === 0) {
      event.preventDefault()
      dialogElement?.focus()
      return
    }
    const active = document.activeElement
    const current =
      active instanceof HTMLElement ? elements.indexOf(active) : -1
    const next = nextFocusIndex(current, elements.length, event.shiftKey)
    if (next < 0) return
    event.preventDefault()
    elements[next]?.focus()
  }

  function pointFor(event: PointerEvent): EditorPoint | undefined {
    const canvas = canvasElement
    if (!canvas) return undefined
    return imagePoint(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
      canvas.width,
      canvas.height,
    )
  }

  function pointerDown(event: PointerEvent): void {
    if (props.saving || !source || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const canvas = canvasElement
    const point = pointFor(event)
    if (!canvas || !point) return
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointers in some hosts do not support capture.
    }
    setDrawing(true)
    if (tool() === "pen") {
      cropStart = undefined
      setStrokes([
        ...strokes(),
        {
          color: color(),
          width: penWidth(canvas.width),
          points: [point],
        },
      ])
      return
    }
    cropStart = point
    setCrop(undefined)
  }

  function pointerMove(event: PointerEvent): void {
    if (!drawing() || props.saving) return
    event.preventDefault()
    const point = pointFor(event)
    if (!point) return
    const canvas = canvasElement
    if (!canvas) return
    if (tool() === "pen") {
      setStrokes((current) => {
        if (current.length === 0) return current
        const last = current[current.length - 1]!
        return [
          ...current.slice(0, -1),
          { ...last, points: [...last.points, point] },
        ]
      })
      return
    }
    if (!cropStart) return
    setCrop(
      normalizeCrop(cropStart, point, canvas.width, canvas.height, 2) ?? {
        x: Math.round(Math.min(cropStart.x, point.x)),
        y: Math.round(Math.min(cropStart.y, point.y)),
        width: 1,
        height: 1,
      },
    )
  }

  function pointerUp(event: PointerEvent): void {
    if (!drawing()) return
    setDrawing(false)
    if (tool() !== "crop" || !cropStart) return
    const point = pointFor(event) ?? cropStart
    const canvas = canvasElement
    if (canvas) {
      setCrop(normalizeCrop(cropStart, point, canvas.width, canvas.height, 8))
    }
    cropStart = undefined
  }

  function pointerCancel(): void {
    setDrawing(false)
    cropStart = undefined
  }

  function chooseTool(next: "pen" | "crop"): void {
    setTool(next)
    setCrop(undefined)
    cropStart = undefined
  }

  function undo(): void {
    if (strokes().length > 0) {
      setStrokes((current) => current.slice(0, -1))
      return
    }
    setCrop(undefined)
  }

  function applyCrop(): void {
    const rect = crop()
    const canvas = canvasElement
    if (!rect || !canvas || !source) return
    const full = document.createElement("canvas")
    full.width = canvas.width
    full.height = canvas.height
    const fullContext = full.getContext("2d")
    if (!fullContext) return
    renderComposite(fullContext, source, strokes(), canvas.width, canvas.height)

    const next = document.createElement("canvas")
    next.width = rect.width
    next.height = rect.height
    const nextContext = next.getContext("2d")
    if (!nextContext) return
    nextContext.drawImage(
      full,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      0,
      0,
      rect.width,
      rect.height,
    )
    source = next
    canvas.width = rect.width
    canvas.height = rect.height
    setImageSize({ width: rect.width, height: rect.height })
    setStrokes([])
    setCrop(undefined)
    setImageVersion((value) => value + 1)
    setTool("pen")
  }

  function reset(): void {
    const canvas = canvasElement
    if (!original || !canvas) return
    source = original
    canvas.width = original.naturalWidth
    canvas.height = original.naturalHeight
    setImageSize({
      width: original.naturalWidth,
      height: original.naturalHeight,
    })
    setStrokes([])
    setCrop(undefined)
    setImageVersion((value) => value + 1)
    setTool("pen")
  }

  function exportCanvas(): HTMLCanvasElement | undefined {
    const canvas = canvasElement
    if (!canvas || !source) return undefined
    const full = document.createElement("canvas")
    full.width = canvas.width
    full.height = canvas.height
    const fullContext = full.getContext("2d")
    if (!fullContext) return undefined
    renderComposite(fullContext, source, strokes(), canvas.width, canvas.height)

    const rect = crop()
    if (!rect) return full
    const output = document.createElement("canvas")
    output.width = rect.width
    output.height = rect.height
    const outputContext = output.getContext("2d")
    if (!outputContext) return undefined
    outputContext.drawImage(
      full,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      0,
      0,
      rect.width,
      rect.height,
    )
    return output
  }

  async function copyImage(): Promise<void> {
    const output = exportCanvas()
    if (!output) return
    setLocalError(undefined)
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob((value) => {
          if (value) resolve(value)
          else reject(new Error("Couldn’t encode the screenshot."))
        }, "image/png")
      })
      const ClipboardItemCtor = window.ClipboardItem
      if (!navigator.clipboard?.write || typeof ClipboardItemCtor !== "function") {
        throw new Error("Image clipboard isn’t available here. Use Save instead.")
      }
      await navigator.clipboard.write([
        new ClipboardItemCtor({ "image/png": blob }),
      ])
      setCopied(true)
      if (copyTimer) clearTimeout(copyTimer)
      copyTimer = setTimeout(() => setCopied(false), 1600)
    } catch (error) {
      setLocalError(message(error))
    }
  }

  function saveImage(): void {
    const output = exportCanvas()
    if (!output) return
    const png = output.toDataURL("image/png").split(",")[1]
    if (!png) {
      setLocalError("Couldn’t encode the screenshot.")
      return
    }
    setLocalError(undefined)
    props.onSave(png)
  }

  return (
    <Show when={props.open}>
      <div
        class="oc-sim-editor-backdrop"
        onClick={() => {
          if (!props.saving) props.onClose()
        }}
      />
      <div
        ref={dialogElement}
        class="oc-sim-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="oc-sim-editor-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div class="oc-sim-editor-head">
          <div>
            <span class="oc-sim-editor-title" id="oc-sim-editor-title">
              Screenshot editor
            </span>
            <span class="oc-sim-editor-device">{props.deviceName}</span>
          </div>
          <button
            type="button"
            class="oc-sim-add-button"
            disabled={props.saving}
            onClick={props.onClose}
          >
            Close
          </button>
        </div>

        <div class="oc-sim-editor-tools">
          <button
            type="button"
            class="oc-sim-editor-tool"
            data-active={tool() === "pen" ? "true" : "false"}
            onClick={() => chooseTool("pen")}
          >
            Pen
          </button>
          <button
            type="button"
            class="oc-sim-editor-tool"
            data-active={tool() === "crop" ? "true" : "false"}
            onClick={() => chooseTool("crop")}
          >
            Crop
          </button>
          <div class="oc-sim-editor-swatches" aria-label="Pen colour">
            <For each={COLORS}>
              {(entry) => (
                <button
                  type="button"
                  class="oc-sim-editor-swatch"
                  aria-label={`Pen colour ${entry}`}
                  data-active={color() === entry ? "true" : "false"}
                  style={{ background: entry }}
                  onClick={() => setColor(entry)}
                />
              )}
            </For>
          </div>
          <button
            type="button"
            class="oc-sim-editor-tool"
            disabled={strokes().length === 0 && crop() === undefined}
            onClick={undo}
          >
            Undo
          </button>
          <button
            type="button"
            class="oc-sim-editor-tool"
            disabled={!source}
            onClick={reset}
          >
            Reset
          </button>
          <Show when={tool() === "crop" && crop() !== undefined}>
            <button
              type="button"
              class="oc-sim-editor-tool"
              data-active="true"
              onClick={applyCrop}
            >
              Apply crop
            </button>
          </Show>
        </div>

        <div class="oc-sim-editor-stage">
          <Show when={imageSize().width === 0}>
            <div class="oc-sim-editor-loading">Loading screenshot…</div>
          </Show>
          <canvas
            ref={canvasElement}
            class="oc-sim-editor-canvas"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={pointerCancel}
          />
        </div>

        <div class="oc-sim-editor-foot">
          <span class="oc-sim-editor-size">
            {imageSize().width}×{imageSize().height}
          </span>
          <span class="oc-sim-editor-copied">
            {copied() ? "Copied" : ""}
          </span>
          <div class="oc-sim-editor-actions">
            <button
              type="button"
              class="oc-sim-add-button"
              disabled={!source || props.saving}
              onClick={() => void copyImage()}
            >
              Copy
            </button>
            <button
              type="button"
              class="oc-sim-add-button"
              data-primary="true"
              disabled={!source || props.saving}
              onClick={saveImage}
            >
              {props.saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>

        <Show when={props.error ?? localError()}>
          {(error) => <div class="oc-sim-add-error">{error()}</div>}
        </Show>
      </div>
    </Show>
  )
}
