import { createEffect, createSignal, onCleanup } from "solid-js"
import { H264CanvasPlayer, webCodecsAvailable } from "./player"
import {
  ANDROID_PAINT_TIMEOUT_MS,
  shouldFallbackAndroidPaint,
  shouldFallbackAndroidVideo,
} from "./panel-stream"

/**
 * Android H.264 is decoded with the same whole-NAL WebCodecs player as iOS.
 * A decoder failure retries in place; after three failures the pane asks the
 * server for the PNG backend instead of leaving a frozen canvas.
 */
export function AndroidVideoStream(props: {
  url: string
  live: boolean
  onLive: (live: boolean) => void
  onPainted: () => void
  onUnavailable: () => void
  onFailed: () => void
}) {
  let canvas: HTMLCanvasElement | undefined
  let player: H264CanvasPlayer | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let paintTimer: ReturnType<typeof setTimeout> | undefined
  let paintedStream = false
  let startedAt = 0
  let stopped = false
  let errors = 0
  let unavailable = false
  const [painted, setPainted] = createSignal(false)

  function clearRetry(): void {
    if (retry) clearTimeout(retry)
    retry = undefined
  }

  function clearPaint(): void {
    if (paintTimer) clearTimeout(paintTimer)
    paintTimer = undefined
  }

  function armPaint(): void {
    clearPaint()
    startedAt = Date.now()
    paintTimer = setTimeout(() => {
      paintTimer = undefined
      if (stopped || paintedStream) return
      if (shouldFallbackAndroidPaint(Date.now() - startedAt, paintedStream)) {
        props.onFailed()
      }
    }, ANDROID_PAINT_TIMEOUT_MS)
  }

  function start(url: string): void {
    if (stopped || !canvas) return
    if (!webCodecsAvailable()) {
      if (!unavailable) {
        unavailable = true
        props.onUnavailable()
      }
      return
    }
    player?.stop()
    paintedStream = false
    armPaint()
    const instance = new H264CanvasPlayer(canvas, {
      onLive: () => {
        errors = 0
        props.onLive(true)
      },
      onPaint: () => {
        paintedStream = true
        clearPaint()
        if (!painted()) setPainted(true)
        props.onPainted()
      },
      onError: () => {
        if (stopped) return
        errors += 1
        clearPaint()
        instance.stop()
        if (player === instance) player = undefined
        if (shouldFallbackAndroidVideo(errors)) {
          props.onFailed()
          return
        }
        clearRetry()
        retry = setTimeout(() => start(props.url), 300)
      },
    })
    player = instance
    instance.start(url)
  }

  createEffect(() => {
    const url = props.url
    if (!url) return
    errors = 0
    clearRetry()
    start(url)
  })

  onCleanup(() => {
    stopped = true
    clearRetry()
    clearPaint()
    player?.stop()
    player = undefined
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
