import {
  connect,
  type ClientHttp2Session,
  type ClientHttp2Stream,
  type IncomingHttpHeaders,
} from "node:http2"
import {
  GrpcFrameReader,
  encodeClipboard,
  encodeScreenshotRequest,
  encodeTouchInput,
  grpcFrame,
  parseClipboard,
  parseImage,
} from "./proto"
import type {
  AndroidDiscovery,
  AndroidImage,
  AndroidInput,
  AndroidTouch,
} from "./types"

const BASE = "/android.emulation.control.EmulatorController"
const SCREENSHOT_TIMEOUT_MS = 15_000

function grpcError(headers: IncomingHttpHeaders): Error | undefined {
  const status = headers["grpc-status"]
  if (status === undefined || status === "0") return undefined
  const message = headers["grpc-message"]
  return new Error(
    `Emulator gRPC failed (${status})${message ? `: ${message}` : "."}`,
  )
}

export class EmulatorClient {
  private session?: ClientHttp2Session
  private closed = false

  constructor(private readonly discovery: AndroidDiscovery) {}

  private connect(): ClientHttp2Session {
    if (this.closed) throw new Error("The emulator gRPC client is closed.")
    if (
      this.session &&
      !this.session.closed &&
      !this.session.destroyed
    ) {
      return this.session
    }
    const session = connect(`http://127.0.0.1:${this.discovery.grpcPort}`)
    const clear = () => {
      if (this.session === session) this.session = undefined
    }
    session.on("error", clear)
    session.on("close", clear)
    this.session = session
    return session
  }

  private request(method: string): ClientHttp2Stream {
    return this.connect().request({
      ":method": "POST",
      ":path": `${BASE}/${method}`,
      ":authority": `127.0.0.1:${this.discovery.grpcPort}`,
      "content-type": "application/grpc",
      te: "trailers",
      authorization: `Bearer ${this.discovery.token}`,
    })
  }

  streamScreens(
    options: { width: number; height: number },
    onFrame: (image: AndroidImage) => void,
    onError: (error: Error) => void,
  ): () => void {
    let stopped = false
    let failed = false
    const fail = (error: Error) => {
      if (stopped || failed) return
      failed = true
      onError(error)
    }
    let stream: ClientHttp2Stream
    try {
      stream = this.request("streamScreenshot")
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)))
      return () => undefined
    }
    const reader = new GrpcFrameReader()
    stream.on("response", (headers) => {
      const error = grpcError(headers)
      if (error) {
        fail(error)
        return
      }
      if (headers[":status"] !== 200) {
        fail(new Error(`The emulator stream responded with ${headers[":status"]}.`))
      }
    })
    stream.on("trailers", (headers) => {
      const error = grpcError(headers)
      if (error) fail(error)
    })
    stream.on("data", (chunk: Buffer) => {
      if (stopped) return
      try {
        for (const frame of reader.push(chunk)) {
          const image = parseImage(frame)
          if (image.png.length > 0) onFrame(image)
        }
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)))
      }
    })
    stream.on("error", (error) => fail(error))
    stream.on("end", () => {
      if (!stopped && !failed) {
        fail(new Error("The emulator stopped sending frames."))
      }
    })
    stream.end(
      grpcFrame(encodeScreenshotRequest(options.width, options.height)),
    )
    return () => {
      stopped = true
      try {
        stream.close()
      } catch {
        // Already closed.
      }
    }
  }

  getScreenshot(options: {
    width?: number
    height?: number
  } = {}): Promise<AndroidImage> {
    return new Promise((resolve, reject) => {
      const stream = this.request("getScreenshot")
      const reader = new GrpcFrameReader()
      let settled = false
      const finish = (error: Error | undefined, image?: AndroidImage) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          stream.close()
        } catch {
          // Already closed.
        }
        if (error) reject(error)
        else if (image) resolve(image)
      }
      const timer = setTimeout(() => {
        finish(new Error("The emulator screenshot timed out."))
      }, SCREENSHOT_TIMEOUT_MS)
      stream.on("response", (headers) => {
        const error = grpcError(headers)
        if (error) {
          finish(error)
          return
        }
        if (headers[":status"] !== 200) {
          finish(
            new Error(
              `The emulator screenshot responded with ${headers[":status"]}.`,
            ),
          )
        }
      })
      stream.on("trailers", (headers) => {
        const error = grpcError(headers)
        if (error) finish(error)
      })
      stream.on("data", (chunk: Buffer) => {
        try {
          for (const frame of reader.push(chunk)) {
            const image = parseImage(frame)
            if (image.png.length > 0) {
              finish(undefined, image)
              return
            }
          }
        } catch (error) {
          finish(error instanceof Error ? error : new Error(String(error)))
        }
      })
      stream.on("error", (error) => finish(error))
      stream.on("end", () => {
        finish(new Error("The emulator returned no screenshot."))
      })
      stream.end(
        grpcFrame(
          encodeScreenshotRequest(options.width ?? 0, options.height ?? 0),
        ),
      )
    })
  }

  private call(
    method: string,
    body: Buffer,
    timeoutMs = 10_000,
  ): Promise<Buffer | undefined> {
    return new Promise((resolve, reject) => {
      let stream: ClientHttp2Stream
      try {
        stream = this.request(method)
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        return
      }
      const reader = new GrpcFrameReader()
      let settled = false
      const finish = (error: Error | undefined, payload?: Buffer) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          stream.close()
        } catch {
          // Already closed.
        }
        if (error) reject(error)
        else resolve(payload)
      }
      const timer = setTimeout(() => {
        finish(new Error(`The emulator ${method} call timed out.`))
      }, timeoutMs)
      stream.on("response", (headers) => {
        const error = grpcError(headers)
        if (error) {
          finish(error)
          return
        }
        if (headers[":status"] !== 200) {
          finish(new Error(`The emulator ${method} responded with ${headers[":status"]}.`))
        }
      })
      stream.on("trailers", (headers) => {
        const error = grpcError(headers)
        if (error) finish(error)
      })
      stream.on("data", (chunk: Buffer) => {
        try {
          for (const frame of reader.push(chunk)) {
            finish(undefined, frame)
            return
          }
        } catch (error) {
          finish(error instanceof Error ? error : new Error(String(error)))
        }
      })
      stream.on("error", (error) => finish(error))
      stream.on("end", () => finish(undefined))
      stream.end(grpcFrame(body))
    })
  }

  async getClipboard(): Promise<string> {
    const payload = await this.call("getClipboard", Buffer.alloc(0))
    return payload === undefined ? "" : parseClipboard(payload)
  }

  async setClipboard(text: string): Promise<void> {
    await this.call("setClipboard", encodeClipboard(text))
  }

  openInput(): AndroidInput {
    let closed = false
    let stream: ClientHttp2Stream | undefined
    try {
      stream = this.request("streamInputEvent")
    } catch {
      closed = true
    }
    stream?.on("error", () => {
      closed = true
    })
    stream?.on("close", () => {
      closed = true
    })
    return {
      get closed() {
        return closed || !stream || stream.destroyed
      },
      send: (touches: AndroidTouch[]) => {
        if (closed || !stream || stream.destroyed) return
        try {
          stream.write(grpcFrame(encodeTouchInput(touches)))
        } catch {
          closed = true
        }
      },
      close: () => {
        if (closed) return
        closed = true
        try {
          stream?.end()
        } catch {
          // Already closed.
        }
      },
    }
  }

  connected(): boolean {
    return (
      !this.closed &&
      !!this.session &&
      !this.session.closed &&
      !this.session.destroyed
    )
  }

  close(): void {
    this.closed = true
    const session = this.session
    this.session = undefined
    try {
      session?.close()
    } catch {
      // Already closed.
    }
  }
}
