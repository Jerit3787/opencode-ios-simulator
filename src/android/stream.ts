import { randomUUID } from "node:crypto"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

export type FrameSource = {
  start(
    onFrame: (data: Buffer) => void,
    onError: (error: Error) => void,
  ): Promise<() => void>
}

/**
 * One backend frame stream is fanned out to any pane clients over a local,
 * token-gated HTTP endpoint. Payloads are length-prefixed; the renderer picks
 * PNG or H.264 from `android.video`.
 */
export class AndroidFrameStream {
  private readonly server: Server
  private readonly token = randomUUID()
  private port = 0
  private listening?: Promise<void>
  private readonly clients = new Set<import("node:http").ServerResponse>()
  private stopSource?: () => void
  private restarting?: Promise<void>
  private hadClient = false
  private hasBroadcast = false
  private disposed = false

  constructor(
    private readonly source: FrameSource,
    private readonly options: {
      onError?: (error: Error) => void
      onClientReconnect?: () => void
    } = {},
  ) {
    this.server = createServer((request, response) => this.handle(request, response))
  }

  listen(): Promise<void> {
    if (this.listening) return this.listening
    this.listening = (async () => {
      await new Promise<void>((resolve, reject) => {
        const fail = (error: Error) => reject(error)
        this.server.once("error", fail)
        this.server.listen(0, "127.0.0.1", () => {
          this.server.off("error", fail)
          const address = this.server.address() as AddressInfo | null
          if (!address) {
            reject(new Error("The Android stream didn't get a local port."))
            return
          }
          this.port = address.port
          resolve()
        })
      })
      try {
        await this.startSource()
      } catch (error) {
        this.server.close()
        throw error
      }
    })()
    return this.listening
  }

  url(epoch: number): string {
    return `http://127.0.0.1:${this.port}/android-stream?token=${this.token}&e=${epoch}`
  }

  restartSource(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (this.restarting) return this.restarting
    const stop = this.stopSource
    this.stopSource = undefined
    stop?.()
    const restart = this.startSource()
      .catch((error) => {
        const failure =
          error instanceof Error ? error : new Error(String(error))
        this.options.onError?.(failure)
        throw failure
      })
      .finally(() => {
        if (this.restarting === restart) this.restarting = undefined
      })
    this.restarting = restart
    return restart
  }

  private async startSource(): Promise<void> {
    const stop = await this.source.start(
      (data) => this.broadcast(data),
      (error) => this.options.onError?.(error),
    )
    if (this.disposed) {
      stop()
      return
    }
    this.stopSource = stop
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
    if (url.pathname !== "/android-stream") {
      response.writeHead(404)
      response.end()
      return
    }
    if (url.searchParams.get("token") !== this.token) {
      response.writeHead(403)
      response.end()
      return
    }

    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store",
      Connection: "close",
    })
    response.flushHeaders()
    const reconnect =
      (this.hadClient && this.clients.size === 0) ||
      (!this.hadClient && this.hasBroadcast)
    this.clients.add(response)
    this.hadClient = true
    if (reconnect) this.options.onClientReconnect?.()
    const remove = () => this.clients.delete(response)
    response.on("close", remove)
    request.on("aborted", remove)
  }

  private broadcast(data: Buffer): void {
    if (this.disposed) return
    this.hasBroadcast = true
    const header = Buffer.alloc(4)
    header.writeUInt32BE(data.length, 0)
    const frame = Buffer.concat([header, data])
    for (const client of [...this.clients]) {
      try {
        client.write(frame)
      } catch {
        this.clients.delete(client)
        client.destroy()
      }
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopSource?.()
    this.stopSource = undefined
    for (const client of this.clients) {
      try {
        client.end()
      } catch {
        // Already closed.
      }
    }
    this.clients.clear()
    this.server.close()
  }
}
