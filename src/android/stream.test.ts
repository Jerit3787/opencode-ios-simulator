import { describe, expect, it } from "vitest"
import { AndroidFrameStream } from "./stream"

async function readFrame(
  response: Response,
): Promise<Buffer> {
  const reader = response.body!.getReader()
  const chunk = await reader.read()
  const bytes = Buffer.from(chunk.value!)
  await reader.cancel().catch(() => undefined)
  return bytes
}

describe("AndroidFrameStream", () => {
  it("serves length-prefixed PNGs and gates the token", async () => {
    let emit: ((png: Buffer) => void) | undefined
    const stream = new AndroidFrameStream({
      start: async (onFrame) => {
        emit = onFrame
        return () => undefined
      },
    })
    await stream.listen()
    try {
      const url = stream.url(1)
      expect(url).toContain("token=")
      const response = await fetch(url)
      expect(response.headers.get("access-control-allow-origin")).toBe("*")
      emit!(Buffer.from("png"))
      const bytes = await readFrame(response)
      expect(bytes.readUInt32BE(0)).toBe(3)
      expect(bytes.subarray(4).toString()).toBe("png")

      const denied = await fetch(url.replace(/token=[^&]+/, "token=nope"))
      expect(denied.status).toBe(403)
    } finally {
      stream.dispose()
    }
  })

  it("fans one frame out to two clients", async () => {
    let emit: ((png: Buffer) => void) | undefined
    const stream = new AndroidFrameStream({
      start: async (onFrame) => {
        emit = onFrame
        return () => undefined
      },
    })
    await stream.listen()
    try {
      const url = stream.url(2)
      const [first, second] = await Promise.all([fetch(url), fetch(url)])
      emit!(Buffer.from("shared"))
      const [a, b] = await Promise.all([readFrame(first), readFrame(second)])
      expect(a.subarray(4).toString()).toBe("shared")
      expect(b.subarray(4).toString()).toBe("shared")
    } finally {
      stream.dispose()
    }
  })

  it("forwards a source failure to the error callback", async () => {
    let fail: ((error: Error) => void) | undefined
    const errors: Error[] = []
    const stream = new AndroidFrameStream(
      {
        start: async (_onFrame, onError) => {
          fail = onError
          return () => undefined
        },
      },
      { onError: (error) => errors.push(error) },
    )
    await stream.listen()
    try {
      fail!(new Error("frames died"))
      expect(errors.map((error) => error.message)).toEqual(["frames died"])
    } finally {
      stream.dispose()
    }
  })

  it("notifies on a reconnect but not the first client", async () => {
    let reconnects = 0
    const stream = new AndroidFrameStream(
      { start: async () => () => undefined },
      { onClientReconnect: () => (reconnects += 1) },
    )
    await stream.listen()
    const url = stream.url(4)
    try {
      const first = await fetch(url)
      await first.body!.cancel()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(reconnects).toBe(0)

      const second = await fetch(url)
      await second.body!.cancel()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(reconnects).toBe(1)
    } finally {
      stream.dispose()
    }
  })

  it("restarts when the first client arrives after a pre-roll frame", async () => {
    let emit: ((data: Buffer) => void) | undefined
    let reconnects = 0
    const stream = new AndroidFrameStream(
      {
        start: async (onFrame) => {
          emit = onFrame
          return () => undefined
        },
      },
      { onClientReconnect: () => (reconnects += 1) },
    )
    await stream.listen()
    try {
      emit!(Buffer.from("config"))
      const response = await fetch(stream.url(5))
      await response.body!.cancel()
      expect(reconnects).toBe(1)
    } finally {
      stream.dispose()
    }
  })

  it("rejects and reports when a restart fails", async () => {
    let starts = 0
    const errors: Error[] = []
    const stream = new AndroidFrameStream(
      {
        start: async () => {
          starts += 1
          if (starts === 2) throw new Error("restart failed")
          return () => undefined
        },
      },
      { onError: (error) => errors.push(error) },
    )
    await stream.listen()
    try {
      await expect(stream.restartSource()).rejects.toThrow("restart failed")
      expect(errors.map((error) => error.message)).toEqual(["restart failed"])
      expect(starts).toBe(2)
    } finally {
      stream.dispose()
    }
  })

  it("restarts the source in place", async () => {
    let starts = 0
    const stream = new AndroidFrameStream({
      start: async () => {
        starts += 1
        return () => undefined
      },
    })
    await stream.listen()
    try {
      stream.restartSource()
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(starts).toBe(2)
    } finally {
      stream.dispose()
    }
  })

  it("stops the source and closes the server on dispose", async () => {
    let stopped = 0
    const stream = new AndroidFrameStream({
      start: async () => () => {
        stopped += 1
      },
    })
    await stream.listen()
    const url = stream.url(3)
    stream.dispose()
    expect(stopped).toBe(1)
    await expect(fetch(url)).rejects.toThrow()
  })
})
