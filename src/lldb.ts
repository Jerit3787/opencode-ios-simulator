import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
export const lldbBridgePath = join(root, "native", "lldb-bridge.py")

export type LldbResult = {
  output: string
  timedOut: boolean
  exited: boolean
}

type BridgeMessage = {
  id?: string
  ready?: boolean
  output?: string
  timedOut?: boolean
  error?: string
  exited?: boolean
}

type Pending = {
  resolve: (result: LldbResult) => void
  reject: (error: Error) => void
}

type RequestOptions = {
  wait?: boolean
  timeoutMs?: number
  pattern?: string
}

export class LldbBridge {
  private child: ChildProcessWithoutNullStreams
  private pending = new Map<string, Pending>()
  private nextID = 1
  private stderr = ""
  private closed = false
  private readyPromise: Promise<void>
  private readyResolve!: () => void
  private readyReject!: (error: Error) => void

  private constructor() {
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })
    this.readyPromise.catch(() => undefined)

    this.child = spawn("xcrun", ["python3", lldbBridgePath], {
      stdio: ["pipe", "pipe", "pipe"],
    })
    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-4000)
    })
    this.child.on("error", (error) => {
      this.failAll(new Error(`The lldb bridge couldn't start: ${error.message}`))
    })
    this.child.on("close", (code) => {
      if (this.closed) return
      this.failAll(
        new Error(
          `The lldb bridge exited with ${code ?? "no code"}${
            this.stderr.trim() ? `: ${this.stderr.trim()}` : ""
          }`,
        ),
      )
    })

    const lines = createInterface({ input: this.child.stdout })
    lines.on("line", (line) => this.onLine(line))
  }

  static async start(): Promise<LldbBridge> {
    if (!existsSync(lldbBridgePath)) {
      throw new Error(`The lldb bridge is missing: ${lldbBridgePath}`)
    }
    const bridge = new LldbBridge()
    await bridge.ready()
    return bridge
  }

  private onLine(line: string): void {
    let message: BridgeMessage
    try {
      message = JSON.parse(line) as BridgeMessage
    } catch {
      return
    }
    if (message.ready === true) {
      this.readyResolve()
      return
    }
    if (message.ready === false) {
      this.readyReject(new Error("lldb did not become ready."))
      return
    }
    if (!message.id) return
    const pending = this.pending.get(message.id)
    if (!pending) return
    this.pending.delete(message.id)
    if (message.error) {
      pending.reject(new Error(message.error))
      return
    }
    pending.resolve({
      output: message.output ?? "",
      timedOut: message.timedOut === true,
      exited: message.exited === true,
    })
  }

  private failAll(error: Error): void {
    if (this.closed) return
    this.closed = true
    this.readyReject(error)
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
  }

  private ready(): Promise<void> {
    return Promise.race([
      this.readyPromise,
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("The lldb bridge didn't become ready.")),
          20_000,
        ),
      ),
    ])
  }

  private request(
    command: string,
    options: RequestOptions = {},
  ): Promise<LldbResult> {
    if (this.closed) {
      return Promise.reject(new Error("The lldb session is closed."))
    }
    const id = String(this.nextID++)
    const timeoutMs = options.timeoutMs ?? 30_000
    return new Promise<LldbResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`lldb timed out on ${command.split(" ")[0]}.`))
      }, timeoutMs + 5_000)
      this.pending.set(id, {
        resolve: (result) => {
          clearTimeout(timer)
          resolve(result)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
      this.child.stdin.write(
        `${JSON.stringify({
          id,
          command,
          wait: options.wait ?? true,
          timeout: timeoutMs / 1000,
          ...(options.pattern === undefined ? {} : { pattern: options.pattern }),
        })}\n`,
        (error) => {
          if (!error) return
          this.pending.delete(id)
          clearTimeout(timer)
          reject(error)
        },
      )
    })
  }

  command(command: string, timeoutMs = 30_000): Promise<LldbResult> {
    return this.request(command, { timeoutMs })
  }

  fork(command: string): Promise<LldbResult> {
    return this.request(command, { wait: false })
  }

  poll(): Promise<LldbResult> {
    return this.request("__poll__", { timeoutMs: 5_000 })
  }

  waitFor(pattern: string, timeoutMs = 60_000): Promise<LldbResult> {
    return this.request("__wait__", {
      timeoutMs,
      pattern,
    })
  }

  /**
   * Waits until lldb has been quiet for a while. Attach continues loading
   * external symbols after its first stop message; interrupting during that
   * work can make lldb exit.
   */
  async settle(timeoutMs = 30_000, quietMs = 2_000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    let quiet = 0
    while (Date.now() < deadline) {
      let output = ""
      try {
        output = (await this.poll()).output
      } catch {
        return
      }
      quiet = output.trim() === "" ? quiet + 200 : 0
      if (quiet >= quietMs) return
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }

  interrupt(timeoutMs = 15_000): Promise<LldbResult> {
    return this.request("__interrupt__", { timeoutMs })
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    try {
      this.child.stdin.write(`${JSON.stringify({ id: "quit", command: "__quit__" })}\n`)
    } catch {
      // Already gone.
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
    try {
      this.child.kill("SIGKILL")
    } catch {
      // Already gone.
    }
  }
}
