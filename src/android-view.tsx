import { createEffect, createSignal, onCleanup } from "solid-js"
import { PngFrameReader } from "./android/frame-reader"

const RETRY_DELAYS = [250, 500, 1000, 2000, 3000] as const
const STALE_FRAME_MS = 3000

/**
 * The Android backend sends change-driven PNGs. Keep one decode in flight and
 * always paint the newest frame; a slow decode must never build a queue.
 */
export function AndroidStream(props: {
  url: string
  live: boolean
  onLive: (live: boolean) => void
  onPainted?: () => void
}) {
  let canvas: HTMLCanvasElement | undefined
  const [painted, setPainted] = createSignal(false)
  let stopped = false
  let generation = 0
  let controller: AbortController | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let liveTimer: ReturnType<typeof setTimeout> | undefined
  let decoding = false
  let pending: Uint8Array | undefined
  let live = false

  function markLive(value: boolean): void {
    if (live === value) return
    live = value
    props.onLive(value)
  }

  async function paint(bytes: Uint8Array): Promise<void> {
    if (decoding) {
      pending = bytes
      return
    }
    decoding = true
    try {
      const buffer = new ArrayBuffer(bytes.byteLength)
      new Uint8Array(buffer).set(bytes)
      const bitmap = await createImageBitmap(new Blob([buffer], { type: "image/png" }))
      if (stopped) {
        bitmap.close()
        return
      }
      if (canvas) {
        if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
          canvas.width = bitmap.width
          canvas.height = bitmap.height
        }
        canvas
          .getContext("2d", { alpha: false })
          ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      }
      bitmap.close()
      if (!painted()) props.onPainted?.()
      setPainted(true)
      markLive(true)
      if (liveTimer) clearTimeout(liveTimer)
      liveTimer = setTimeout(() => {
        if (!stopped) markLive(false)
      }, STALE_FRAME_MS)
    } catch {
      // Keep the last painted frame while the next one decodes.
    } finally {
      decoding = false
      if (pending && !stopped) {
        const next = pending
        pending = undefined
        void paint(next)
      }
    }
  }

  function start(url: string): void {
    generation += 1
    const current = generation
    controller?.abort()
    controller = undefined
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = undefined
    pending = undefined
    let attempt = 0

    const run = async (): Promise<void> => {
      if (stopped || generation !== current) return
      controller = new AbortController()
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit",
        })
        if (!response.ok || !response.body) {
          throw new Error(`The Android stream responded with ${response.status}.`)
        }
        const reader = response.body.getReader()
        const frames = new PngFrameReader()
        while (!stopped && generation === current) {
          const { value, done } = await reader.read()
          if (done) break
          if (!value) continue
          for (const png of frames.push(value)) {
            if (decoding) pending = png
            else void paint(png)
          }
        }
      } catch {
        // Aborted, or the frame server is restarting.
      }
      if (stopped || generation !== current) return
      const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)]
      attempt += 1
      retryTimer = setTimeout(() => void run(), delay)
    }

    void run()
  }

  createEffect(() => {
    const url = props.url
    if (!url || typeof createImageBitmap !== "function") return
    start(url)
  })

  onCleanup(() => {
    stopped = true
    generation += 1
    controller?.abort()
    if (retryTimer) clearTimeout(retryTimer)
    if (liveTimer) clearTimeout(liveTimer)
    retryTimer = undefined
    liveTimer = undefined
    pending = undefined
  })

  return (
    <canvas
      ref={(element) => {
        canvas = element
      }}
      class="oc-sim-stream"
      data-live={props.live ? "true" : "false"}
      data-painted={painted() ? "true" : "false"}
    />
  )
}
