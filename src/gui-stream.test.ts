import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

const requireGui = createRequire(import.meta.url)
const stream = requireGui("../gui/stream.js") as any

function fakeImages() {
  let nextId = 1
  const images = new Map<number, { status: string }>()
  const released: number[] = []
  return {
    released,
    images,
    FromEncoded(bytes: Uint8Array) {
      if (!bytes || bytes.length === 0) return null
      const id = nextId++
      images.set(id, { status: "loading" })
      return { id }
    },
    State(image: any) {
      return images.get(image.id) || { status: "failed" }
    },
    Release(image: any) {
      released.push(image.id)
      images.delete(image.id)
    },
  }
}

describe("gui/stream image helpers", () => {
  it("decodes base64 PNG bytes into an ImageId and handles failures", () => {
    const Images = fakeImages()
    const image = stream.decodePngImage(Images, "iVBORw0KGgo=")
    expect(image).toEqual({ id: 1 })
    expect(Images.State(image).status).toBe("loading")
    expect(stream.decodePngImage(Images, "")).toBeNull()
    expect(stream.decodePngImage(Images, null)).toBeNull()
    expect(
      stream.decodePngImage(
        {
          FromEncoded() {
            throw new Error("bad image")
          },
        },
        "AAAA",
      ),
    ).toBeNull()
  })

  it("loads base64 PNGs through Images.Load off the UI thread when available", () => {
    const loads: string[] = []
    const Images = {
      Load(src: string) {
        loads.push(src)
        return { id: 7 }
      },
      FromEncoded() {
        throw new Error("synchronous decode should not be used")
      },
    }
    expect(stream.decodePngImage(Images, "iVBORw0KGgo=")).toEqual({ id: 7 })
    expect(stream.decodePngImage(Images, "data:image/png;base64,AAAA")).toEqual({
      id: 7,
    })
    expect(loads).toEqual([
      "data:image/png;base64,iVBORw0KGgo=",
      "data:image/png;base64,AAAA",
    ])
    expect(
      stream.decodePngImage(
        {
          Load() {
            throw new Error("bad image")
          },
        },
        "AAAA",
      ),
    ).toBeNull()
  })

  it("downscales frames through Images.Load options off the UI thread", () => {
    const calls: Array<{ src: string; opts: any }> = []
    const Images = {
      Load(src: string, opts?: any) {
        calls.push({ src, opts })
        return { id: 9 }
      },
    }
    expect(
      stream.decodePngImage(
        Images,
        "data:image/jpeg;base64,AAAA",
        stream.FRAME_MAX_SIZE,
      ),
    ).toEqual({ id: 9 })
    expect(stream.FRAME_MAX_SIZE).toBe(1200)
    expect(calls).toEqual([
      {
        src: "data:image/jpeg;base64,AAAA",
        opts: { maxSize: 1200 },
      },
    ])
  })

  it("releases the previous handle when replacing or clearing", () => {
    const Images = fakeImages()
    const first = stream.decodePngImage(Images, "AAAA")
    const second = stream.decodePngImage(Images, "BBBB")
    expect(stream.replaceImage(Images, first, second)).toBe(second)
    expect(Images.released).toEqual([1])
    expect(stream.replaceImage(Images, second, null)).toBeNull()
    expect(Images.released).toEqual([1, 2])
    stream.releaseImage(Images, null)
    expect(Images.released).toEqual([1, 2])
  })

  it("reports image status defensively", () => {
    const Images = fakeImages()
    const image = stream.decodePngImage(Images, "AAAA")
    expect(stream.imageStatus(Images, null)).toBe("none")
    expect(stream.imageStatus(Images, image)).toBe("loading")
    expect(
      stream.imageStatus(
        {
          State() {
            throw new Error("gone")
          },
        },
        image,
      ),
    ).toBe("failed")
  })

  it("decides when to poll frames and state", () => {
    const entry = {
      active: true,
      closed: false,
      fetchingFrame: false,
      fetchingState: false,
      state: { attached: { id: "dev" }, busy: false },
    }
    expect(stream.shouldFetchFrame(entry)).toBe(true)
    expect(stream.shouldFetchFrame({ ...entry, active: false })).toBe(false)
    expect(stream.shouldFetchFrame({ ...entry, closed: true })).toBe(false)
    expect(stream.shouldFetchFrame({ ...entry, fetchingFrame: true })).toBe(false)
    expect(
      stream.shouldFetchFrame({ ...entry, state: { ...entry.state, busy: true } }),
    ).toBe(false)
    expect(
      stream.shouldFetchFrame({ ...entry, state: { attached: undefined, busy: false } }),
    ).toBe(false)
    expect(stream.shouldRefreshState(entry)).toBe(true)
    expect(stream.shouldRefreshState({ ...entry, active: false })).toBe(false)
    expect(stream.shouldRefreshState({ ...entry, fetchingState: true })).toBe(false)
  })

  it("parses live surface init frames and validates RGBA frame bytes", () => {
    expect(stream.parseSurfaceInit('{"type":"init","width":360,"height":783}')).toEqual({
      width: 360,
      height: 783,
    })
    expect(stream.parseSurfaceInit('{"type":"frame","width":360,"height":783}')).toBeNull()
    expect(stream.parseSurfaceInit("not json")).toBeNull()
    expect(stream.parseSurfaceInit('{"type":"init","width":0,"height":783}')).toBeNull()
    expect(stream.parseSurfaceInit('{"type":"init","width":360,"height":1.5}')).toBeNull()
    expect(stream.parseSurfaceInit('{"type":"init","width":5000,"height":10}')).toBeNull()

    expect(stream.isSurfaceFrame(new Uint8Array(8), 2, 1)).toBe(true)
    expect(stream.isSurfaceFrame(new Uint8Array(7), 2, 1)).toBe(false)
    expect(stream.isSurfaceFrame(null, 2, 1)).toBe(false)
    expect(stream.isSurfaceFrame(new Uint8Array(8), 0, 1)).toBe(false)
  })
})
