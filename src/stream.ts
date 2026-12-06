import { execFile, spawn, type ChildProcess } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { readFile, unlink } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import {
  duoScreenHelperPath,
  nativeEnvironment,
  streamBinaryArgs,
  streamBinaryPath,
  streamHelperPath,
} from "./hid"
import { normalizeStreamSettings, type StreamSettings } from "./settings"

type Source = {
  format: "annexb" | "fmp4"
  contentType: string
}

const sources = new Map<string, Source>([
  ["/stream.h264", { format: "annexb", contentType: "video/h264" }],
  ["/stream.mp4", { format: "fmp4", contentType: "video/mp4" }],
])

const execFileAsync = promisify(execFile)

export type ScreenStreamInfo = {
  width: number
  height: number
  rotation: number
}

function screenStreamInfo(params: URLSearchParams): ScreenStreamInfo | undefined {
  const width = Number(params.get("dw"))
  const height = Number(params.get("dh"))
  const rotation = Number(params.get("rot"))
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    !Number.isInteger(rotation) ||
    width <= 0 ||
    height <= 0 ||
    ![0, 90, 180, 270].includes(rotation)
  ) {
    return undefined
  }
  return { width, height, rotation }
}

function accessUnitStarts(data: Uint8Array): number[] {
  const starts: number[] = []
  for (let index = 0; index + 3 < data.length; index++) {
    if (
      data[index] === 0 &&
      data[index + 1] === 0 &&
      data[index + 2] === 1 &&
      data[index + 3] === 9
    ) {
      starts.push(index)
      index += 3
    }
  }
  return starts
}

/**
 * x264 is asked for access-unit delimiters, so the H.264 pipe can be split
 * exactly where the pane's player expects whole-frame chunks.
 */
export class AccessUnitFramer {
  private buffer = new Uint8Array(0)

  push(chunk: Uint8Array): Uint8Array[] {
    if (chunk.length === 0) return []
    const next = new Uint8Array(this.buffer.length + chunk.length)
    next.set(this.buffer)
    next.set(chunk, this.buffer.length)
    this.buffer = next

    const units: Uint8Array[] = []
    while (true) {
      const starts = accessUnitStarts(this.buffer)
      if (starts.length < 2) break
      const end = starts[1]!
      units.push(this.buffer.slice(0, end))
      this.buffer = this.buffer.slice(end)
    }
    return units
  }

  flush(): Uint8Array | undefined {
    if (this.buffer.length === 0) return undefined
    const unit = this.buffer
    this.buffer = new Uint8Array(0)
    return unit
  }
}
const ffmpegPath =
  process.env.FFMPEG_PATH ??
  (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg")

export function streamSettingsFromQuery(params: URLSearchParams): StreamSettings {
  const scale = queryNumber(params, "scale")
  const bitrate = queryNumber(params, "bitrate")
  return normalizeStreamSettings({
    ...(scale === undefined ? {} : { scale }),
    ...(bitrate === undefined ? {} : { bitrate }),
  })
}

function queryNumber(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key)
  if (raw === null || raw.trim() === "") return undefined
  return Number(raw)
}

export class SimulatorStream {
  private readonly server: Server
  private readonly token = randomUUID()
  private port = 0
  private listening?: Promise<void>
  private children = new Set<ChildProcess>()

  constructor() {
    this.server = createServer((request, response) => this.handle(request, response))
  }

  listen(): Promise<void> {
    if (this.listening) return this.listening
    this.listening = new Promise<void>((resolve, reject) => {
      this.server.once("error", reject)
      this.server.listen(0, "127.0.0.1", () => {
        const address = this.server.address() as AddressInfo | null
        if (!address) {
          reject(new Error("The simulator stream didn't get a local port."))
          return
        }
        this.port = address.port
        resolve()
      })
    })
    return this.listening
  }

  /**
   * Claude's pane receives H.264 Annex-B whole-NAL chunks and decodes them
   * directly, with no MP4 container or buffered timeline in between.
   */
  url(
    udid: string,
    epoch: number,
    settings: StreamSettings,
    display?: number,
    screen?: ScreenStreamInfo,
  ): string {
    return this.address("/stream.h264", udid, epoch, settings, display, screen)
  }

  /** The fMP4 endpoint only exists as a fallback for renderers without WebCodecs. */
  fallbackUrl(
    udid: string,
    epoch: number,
    settings: StreamSettings,
    display?: number,
    screen?: ScreenStreamInfo,
  ): string {
    return this.address("/stream.mp4", udid, epoch, settings, display, screen)
  }

  private address(
    path: string,
    udid: string,
    epoch: number,
    settings: StreamSettings,
    display?: number,
    screen?: ScreenStreamInfo,
  ): string {
    const query = [
      `udid=${encodeURIComponent(udid)}`,
      `token=${this.token}`,
      `e=${epoch}`,
      `scale=${settings.scale}`,
      `bitrate=${settings.bitrate}`,
      ...(display === undefined ? [] : [`display=${display}`]),
      ...(screen === undefined
        ? []
        : [
            `dw=${screen.width}`,
            `dh=${screen.height}`,
            `rot=${screen.rotation}`,
          ]),
    ].join("&")
    return `http://127.0.0.1:${this.port}${path}?${query}`
  }

  private handle(
    request: import("node:http").IncomingMessage,
    response: import("node:http").ServerResponse,
  ): void {
    response.setHeader("Access-Control-Allow-Origin", "*")
    response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS")
    response.setHeader("Access-Control-Allow-Headers", "*")
    response.setHeader("Access-Control-Expose-Headers", "*")

    if (request.method === "OPTIONS") {
      response.writeHead(204)
      response.end()
      return
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1")
    const source = sources.get(url.pathname)
    if (!source) {
      response.writeHead(404)
      response.end()
      return
    }
    if (url.searchParams.get("token") !== this.token) {
      response.writeHead(403)
      response.end()
      return
    }
    const udid = url.searchParams.get("udid")
    if (!udid) {
      response.writeHead(400)
      response.end()
      return
    }

    const settings = streamSettingsFromQuery(url.searchParams)
    const displayValue = url.searchParams.get("display")
    if (displayValue !== null) {
      const display = Number(displayValue)
      if (!Number.isInteger(display) || display <= 0) {
        response.writeHead(400)
        response.end("display must be a positive screen id")
        return
      }
      this.handleScreenStream(
        request,
        response,
        udid,
        display,
        screenStreamInfo(url.searchParams),
        source.format,
        settings,
      )
      return
    }

    const child = spawn(
      source.format === "annexb" ? streamBinaryPath() : streamHelperPath,
      [
        ...(source.format === "annexb" ? streamBinaryArgs() : []),
        "--udid",
        udid,
        "--fps",
        "60",
        "--scale",
        String(settings.scale),
        "--bitrate",
        String(settings.bitrate),
        "--format",
        source.format,
      ],
      { stdio: ["ignore", "pipe", "pipe"], env: nativeEnvironment() },
    )

    this.children.add(child)
    let stopped = false
    const stop = () => {
      if (stopped) return
      stopped = true
      this.children.delete(child)
      try {
        child.kill("SIGINT")
      } catch {
        // Already gone.
      }
    }

    response.writeHead(200, {
      "Content-Type": source.contentType,
      "Cache-Control": "no-store",
      Connection: "close",
    })

    response.on("close", stop)
    request.on("aborted", stop)

    child.stdout.on("data", (chunk: Buffer) => {
      if (stopped) return
      try {
        response.write(chunk)
      } catch {
        stop()
      }
    })

    child.stderr.on("data", () => undefined)
    child.on("error", () => {
      if (!stopped) response.end()
      stopped = true
    })
    child.on("close", () => {
      this.children.delete(child)
      if (!stopped) response.end()
      stopped = true
    })
  }

  /**
   * The Duo's live pane reads the lit panel's actual IOSurface through a small
   * native helper. Its JPEGs feed the same H.264 encoder and access-unit
   * framing as the rest of the pane. If the helper or screen geometry is
   * unavailable, fall back to simctl screenshots.
   */
  private handleScreenStream(
    request: import("node:http").IncomingMessage,
    response: import("node:http").ServerResponse,
    udid: string,
    display: number,
    screen: ScreenStreamInfo | undefined,
    format: "annexb" | "fmp4",
    settings: StreamSettings,
  ): void {
    const scale = Math.min(1, Math.max(0.25, settings.scale))
    const useNative = screen !== undefined && existsSync(duoScreenHelperPath)
    if (format === "annexb" && useNative && screen) {
      this.handleNativeH264(request, response, udid, screen, settings)
      return
    }
    const tmp = join(tmpdir(), `opencode-ios-sim-${randomUUID()}.png`)
    const ffmpeg = spawn(
      ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        useNative ? "15" : "5",
        "-i",
        "-",
        "-an",
        "-vf",
        `scale=trunc(iw*${scale}/2)*2:trunc(ih*${scale}/2)*2`,
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-tune",
        "zerolatency",
        "-pix_fmt",
        "yuv420p",
        "-g",
        "15",
        ...(format === "annexb"
          ? ["-x264-params", "aud=1", "-f", "h264", "-"]
          : [
              "-movflags",
              "+frag_keyframe+empty_moov+default_base_moof",
              "-f",
              "mp4",
              "-",
            ]),
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    )
    this.children.add(ffmpeg)
    let captureProcess: ChildProcess | undefined
    const framer = format === "annexb" ? new AccessUnitFramer() : undefined
    let stopped = false
    let failures = 0
    const writeFrame = (unit: Uint8Array) => {
      const header = Buffer.alloc(4)
      header.writeUInt32BE(unit.length)
      response.write(header)
      response.write(Buffer.from(unit))
    }
    const stop = () => {
      if (stopped) return
      stopped = true
      for (const child of [captureProcess, ffmpeg]) {
        if (!child) continue
        this.children.delete(child)
        try {
          child.kill("SIGKILL")
        } catch {
          // Already gone.
        }
      }
      void unlink(tmp).catch(() => undefined)
    }

    response.writeHead(200, {
      "Content-Type": format === "annexb" ? "video/h264" : "video/mp4",
      "Cache-Control": "no-store",
      Connection: "close",
    })
    response.on("close", stop)
    request.on("aborted", stop)
    ffmpeg.on("error", () => {
      if (!stopped) response.end()
      stop()
    })
    ffmpeg.on("close", () => {
      if (!stopped) {
        if (framer) {
          const last = framer.flush()
          if (last) writeFrame(last)
        }
        response.end()
      }
      stop()
    })
    ffmpeg.stdin.on("error", stop)
    ffmpeg.stderr.on("data", () => undefined)
    ffmpeg.stdout.on("data", (chunk: Buffer) => {
      if (stopped) return
      try {
        if (framer) {
          for (const unit of framer.push(chunk)) writeFrame(unit)
        } else {
          response.write(chunk)
        }
      } catch {
        stop()
      }
    })

    if (useNative && screen) {
      const capture = spawn(
        duoScreenHelperPath,
        [
          "--udid",
          udid,
          "--width",
          String(screen.width),
          "--height",
          String(screen.height),
          "--rotation",
          String(screen.rotation),
          "--fps",
          "15",
          "--quality",
          "0.75",
        ],
        { stdio: ["ignore", "pipe", "pipe"] },
      )
      captureProcess = capture
      this.children.add(capture)
      capture.stdout.pipe(ffmpeg.stdin)
      capture.stdout.on("error", stop)
      capture.stderr.on("data", () => undefined)
      capture.on("error", () => {
        if (!stopped) response.end()
        stop()
      })
      capture.on("close", () => {
        if (!stopped) ffmpeg.stdin.end()
      })
      return
    }

    const capture = async () => {
      // The display service needs a moment after a fold before simctl can
      // capture the newly lit panel.
      await new Promise((resolve) => setTimeout(resolve, 300))
      while (!stopped) {
        try {
          await execFileAsync(
            "xcrun",
            [
              "simctl",
              "io",
              udid,
              "screenshot",
              "--display",
              String(display),
              "--type",
              "png",
              tmp,
            ],
            { timeout: 10_000 },
          )
          const png = await readFile(tmp)
          failures = 0
          if (!ffmpeg.stdin.writable) {
            stop()
            return
          }
          ffmpeg.stdin.write(png)
        } catch {
          failures += 1
          if (failures >= 10) {
            if (!stopped) response.end()
            stop()
            return
          }
        }
        await new Promise((resolve) =>
          setTimeout(resolve, failures > 0 ? 200 : 50),
        )
      }
    }
    void capture()
  }

  /**
   * Direct VideoToolbox H.264 from the selected IOSurface. The helper writes
   * length-prefixed whole access units, which is exactly the pane's wire
   * format, so no ffmpeg or reframing is involved.
   */
  private handleNativeH264(
    request: import("node:http").IncomingMessage,
    response: import("node:http").ServerResponse,
    udid: string,
    screen: ScreenStreamInfo,
    settings: StreamSettings,
  ): void {
    const scale = Math.min(1, Math.max(0.25, settings.scale))
    const child = spawn(
      duoScreenHelperPath,
      [
        "--udid",
        udid,
        "--width",
        String(screen.width),
        "--height",
        String(screen.height),
        "--rotation",
        String(screen.rotation),
        "--scale",
        String(scale),
        "--fps",
        "60",
        "--bitrate",
        String(settings.bitrate),
        "--h264",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    )
    this.children.add(child)
    let stopped = false
    const stop = () => {
      if (stopped) return
      stopped = true
      this.children.delete(child)
      try {
        child.kill("SIGKILL")
      } catch {
        // Already gone.
      }
    }

    response.writeHead(200, {
      "Content-Type": "video/h264",
      "Cache-Control": "no-store",
      Connection: "close",
    })
    response.on("close", stop)
    request.on("aborted", stop)
    child.stdout.pipe(response)
    child.stdout.on("error", stop)
    child.stderr.on("data", () => undefined)
    child.on("error", () => {
      if (!stopped) response.end()
      stop()
    })
    child.on("close", () => {
      if (!stopped) response.end()
      stop()
    })
  }

  dispose(): void {
    for (const child of this.children) {
      try {
        child.kill("SIGKILL")
      } catch {
        // Already gone.
      }
    }
    this.children.clear()
    this.server.close()
  }
}
