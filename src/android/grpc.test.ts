import { createServer, type Http2Server } from "node:http2"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { EmulatorClient } from "./grpc"
import {
  fieldBytes,
  fieldVarint,
  grpcFrame,
  message,
  parseFields,
} from "./proto"
import type { AndroidImage } from "./types"

function imageMessage(width: number, height: number, png: Buffer): Buffer {
  const format = message([fieldVarint(3, width), fieldVarint(4, height)])
  return message([fieldBytes(1, format), fieldBytes(4, png)])
}

function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (condition()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer)
        reject(new Error("Timed out waiting for the fake gRPC server."))
      }
    }, 10)
  })
}

type Fake = {
  server: Http2Server
  port: number
  paths: string[]
  auth: string[]
  inputs: Buffer[]
  readonly sessions: number
  close: () => Promise<void>
}

async function fakeServer(): Promise<Fake> {
  const paths: string[] = []
  const auth: string[] = []
  const inputs: Buffer[] = []
  let sessions = 0
  const server = createServer()
  server.on("session", () => {
    sessions += 1
  })
  server.on("stream", (stream, headers) => {
    paths.push(String(headers[":path"]))
    auth.push(String(headers.authorization ?? ""))
    const chunks: Buffer[] = []
    stream.on("data", (chunk: Buffer) => {
      chunks.push(chunk)
      if (String(headers[":path"]).endsWith("streamInputEvent")) {
        let buffer = Buffer.concat(chunks)
        while (buffer.length >= 5) {
          const length = buffer.readUInt32BE(1)
          if (buffer.length < 5 + length) break
          inputs.push(buffer.subarray(5, 5 + length))
          buffer = buffer.subarray(5 + length)
        }
      }
    })
    stream.on("error", () => undefined)
    stream.respond({
      ":status": 200,
      "content-type": "application/grpc",
    })
    if (String(headers[":path"]).endsWith("streamScreenshot")) {
      stream.write(grpcFrame(imageMessage(540, 1200, Buffer.from("one"))))
      stream.write(grpcFrame(imageMessage(540, 1200, Buffer.from("two"))))
      stream.end()
      return
    }
    if (String(headers[":path"]).endsWith("getScreenshot")) {
      stream.end(grpcFrame(imageMessage(360, 800, Buffer.from("shot"))))
      return
    }
    stream.on("end", () => stream.end())
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  return {
    server,
    port,
    paths,
    auth,
    inputs,
    get sessions() {
      return sessions
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}

describe("EmulatorClient", () => {
  let fake: Fake | undefined

  afterEach(async () => {
    await fake?.close()
    fake = undefined
  })

  it("sends the bearer token and streams PNG frames", async () => {
    fake = await fakeServer()
    const client = new EmulatorClient({
      grpcPort: fake.port,
      token: "secret",
      serial: "emulator-5554",
      avd: "planner_phone",
    })
    const frames: AndroidImage[] = []
    const errors: Error[] = []
    let stop: () => void = () => undefined
    stop = client.streamScreens(
      { width: 540, height: 1200 },
      (image) => {
        frames.push(image)
        if (frames.length === 2) stop()
      },
      (error) => errors.push(error),
    )
    await waitFor(() => frames.length === 2)
    expect(errors).toEqual([])
    expect(fake.auth[0]).toBe("Bearer secret")
    expect(fake.paths[0]).toBe(
      "/android.emulation.control.EmulatorController/streamScreenshot",
    )
    expect(frames[0]).toMatchObject({
      width: 540,
      height: 1200,
      png: Buffer.from("one"),
    })
    stop()
    client.close()
  })

  it("reads a unary screenshot", async () => {
    fake = await fakeServer()
    const client = new EmulatorClient({
      grpcPort: fake.port,
      token: "secret",
      serial: "emulator-5554",
      avd: "planner_phone",
    })
    const image = await client.getScreenshot({ width: 360, height: 800 })
    expect(image.png).toEqual(Buffer.from("shot"))
    client.close()
  })

  it("reuses one HTTP/2 session for concurrent requests", async () => {
    fake = await fakeServer()
    const client = new EmulatorClient({
      grpcPort: fake.port,
      token: "secret",
      serial: "emulator-5554",
      avd: "planner_phone",
    })
    expect(client.connected()).toBe(false)
    const [first, second] = await Promise.all([
      client.getScreenshot({ width: 360, height: 800 }),
      client.getScreenshot({ width: 360, height: 800 }),
    ])
    expect(first.png).toEqual(Buffer.from("shot"))
    expect(second.png).toEqual(Buffer.from("shot"))
    expect(fake.sessions).toBe(1)
    expect(client.connected()).toBe(true)
    client.close()
    expect(client.connected()).toBe(false)
  })

  it("sends framed touch input", async () => {
    fake = await fakeServer()
    const client = new EmulatorClient({
      grpcPort: fake.port,
      token: "secret",
      serial: "emulator-5554",
      avd: "planner_phone",
    })
    const input = client.openInput()
    input.send([{ x: 100, y: 200, id: 0, pressure: 1 }])
    input.close()
    await waitFor(() => fake!.inputs.length === 1)
    expect(parseFields(fake.inputs[0])[0][0]).toBe(2)
    client.close()
  })
})
