import { AnnexBParser, FramedReader, type AnnexBUnit } from "./annexb"

export type PlayerCallbacks = {
  onLive: () => void
  onError: (error: unknown) => void
  onFrame?: (frames: number, bytes: number) => void
  onPaint?: (width: number, height: number) => void
}

type AvcConfig = VideoDecoderConfig & {
  avc?: { format?: "annexb" | "avcc" }
}

const RETRY_MS = 500
const FRAME_STEP_US = 16_667

export function webCodecsAvailable(): boolean {
  return typeof globalThis.VideoDecoder === "function"
}

/**
 * Claude's pane decodes the helper's H.264 Annex-B frame stream directly into
 * a native layer. The GUI plugin can't mount a native layer, so this decodes
 * the same whole-NAL stream with WebCodecs and paints the newest frame to a
 * canvas. No MP4 container and no buffered <video> timeline.
 */
export class H264CanvasPlayer {
  private parser = new AnnexBParser()
  private frames = new FramedReader()
  private readonly callbacks: PlayerCallbacks
  private controller?: AbortController
  private decoder?: VideoDecoder
  private context?: CanvasRenderingContext2D
  private config?: string
  private timestamp = 0
  private stopped = false
  private live = false
  private bytes = 0
  private frameCount = 0

  constructor(
    private readonly canvas: HTMLCanvasElement,
    callbacks: PlayerCallbacks,
  ) {
    this.callbacks = callbacks
  }

  start(url: string): void {
    this.stop()
    this.stopped = false
    this.live = false
    this.bytes = 0
    this.frameCount = 0
    this.timestamp = 0
    this.parser = new AnnexBParser()
    this.frames = new FramedReader()
    void this.connect(url)
  }

  stop(): void {
    this.stopped = true
    this.controller?.abort()
    this.controller = undefined
    try {
      this.decoder?.close()
    } catch {
      // Already closed.
    }
    this.decoder = undefined
    this.config = undefined
    this.live = false
  }

  private async connect(url: string): Promise<void> {
    while (!this.stopped) {
      this.resetTransport()
      const controller = new AbortController()
      this.controller = controller
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit",
        })
        if (!response.ok || !response.body) {
          throw new Error(`The simulator stream responded with ${response.status}.`)
        }
        const reader = response.body.getReader()
        while (!this.stopped) {
          const { value, done } = await reader.read()
          if (done) break
          this.bytes += value.length
          for (const frame of this.frames.push(value)) {
            const unit = this.parser.frame(frame)
            if (!unit) continue
            this.frameCount += 1
            this.decode(unit)
            this.callbacks.onFrame?.(this.frameCount, this.bytes)
          }
        }
      } catch (error) {
        if (this.stopped || controller.signal.aborted) return
        if (!this.live) this.callbacks.onError(error)
      }
      if (this.stopped) return
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    }
  }

  private resetTransport(): void {
    // A reconnect starts a fresh helper stream: drop any partial frame, stale
    // parameter sets, and the decoder that may have missed a reference frame.
    this.frames = new FramedReader()
    this.parser = new AnnexBParser()
    this.timestamp = 0
    try {
      this.decoder?.close()
    } catch {
      // Already closed.
    }
    this.decoder = undefined
    this.config = undefined
  }

  private decode(unit: AnnexBUnit): void {
    const codec = unit.codec ?? this.parser.codec
    if (!codec) return
    let decoder = this.decoder
    try {
      if (!decoder || this.config !== codec) {
        decoder?.close()
        decoder = new VideoDecoder({
          output: (frame) => this.present(frame),
          error: (error) => {
            if (!this.stopped) this.callbacks.onError(error)
          },
        })
        decoder.configure({
          codec,
          optimizeForLatency: true,
          hardwareAcceleration: "prefer-hardware",
          avc: { format: "annexb" },
        } as AvcConfig)
        this.decoder = decoder
        this.config = codec
      }

      decoder.decode(
        new EncodedVideoChunk({
          type: unit.key ? "key" : "delta",
          timestamp: this.timestamp,
          data: unit.data,
        }),
      )
      this.timestamp += FRAME_STEP_US
    } catch (error) {
      try {
        decoder?.close()
      } catch {
        // Already closed.
      }
      if (this.decoder === decoder) {
        this.decoder = undefined
        this.config = undefined
      }
      if (!this.stopped) this.callbacks.onError(error)
    }
  }

  private present(frame: VideoFrame): void {
    if (this.stopped) {
      frame.close()
      return
    }
    // Paint the decoder's newest frame immediately. Scheduling another rAF
    // here would add up to a display refresh of latency, which is exactly what
    // Claude's native CAMetalLayer path avoids.
    let painted = false
    try {
      this.paint(frame)
      this.callbacks.onPaint?.(frame.displayWidth, frame.displayHeight)
      painted = true
    } catch (error) {
      this.callbacks.onError(error)
    } finally {
      frame.close()
    }
    if (painted && !this.live) {
      this.live = true
      this.callbacks.onLive()
    }
  }

  private paint(frame: VideoFrame): void {
    if (this.canvas.width !== frame.displayWidth || this.canvas.height !== frame.displayHeight) {
      this.canvas.width = frame.displayWidth
      this.canvas.height = frame.displayHeight
    }
    this.context ??= this.canvas.getContext("2d", { alpha: false }) ?? undefined
    this.context?.drawImage(frame, 0, 0, this.canvas.width, this.canvas.height)
  }
}
