import { describe, expect, it } from "vitest"
import { TouchStream } from "./touch"

describe("TouchStream", () => {
  it("serializes contacts, coalesces pending moves, and reports success", async () => {
    const calls: string[] = []
    let successes = 0
    const errors: unknown[] = []
    const stream = new TouchStream(
      async (phase, x, y) => {
        calls.push(`${phase}:${x},${y}`)
      },
      (error) => errors.push(error),
      () => {
        successes += 1
      },
    )

    const moves = [
      stream.enqueue("down", { x: 1, y: 2 }),
      stream.enqueue("move", { x: 2, y: 3 }),
      stream.enqueue("move", { x: 3, y: 4 }),
      stream.enqueue("up", { x: 4, y: 5 }),
    ]
    await Promise.all(moves)

    expect(calls).toEqual(["down:1,2", "up:4,5"])
    expect(successes).toBe(2)
    expect(errors).toEqual([])
  })

  it("dispatches a pending move once the contact is settled", async () => {
    const calls: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const stream = new TouchStream(async (phase, x, y) => {
      calls.push(`${phase}:${x},${y}`)
      if (phase === "down") await gate
    })

    const down = stream.enqueue("down", { x: 1, y: 2 })
    const move = stream.enqueue("move", { x: 3, y: 4 })
    release()
    await Promise.all([down, move])
    const up = stream.enqueue("up", { x: 5, y: 6 })
    await up

    expect(calls).toEqual(["down:1,2", "move:3,4", "up:5,6"])
  })

  it("deactivates the contact after a failed down or move until the next down", async () => {
    const calls: string[] = []
    const errors: string[] = []
    let successes = 0
    let fail = true
    const stream = new TouchStream(
      async (phase, x, y) => {
        calls.push(`${phase}:${x},${y}`)
        if (fail) throw new Error("connectionClosed")
      },
      (error) => errors.push((error as Error).message),
      () => {
        successes += 1
      },
    )

    await stream.enqueue("down", { x: 1, y: 2 })
    expect(stream.active).toBe(false)
    expect(errors).toEqual(["connectionClosed"])
    await stream.enqueue("move", { x: 3, y: 4 })
    expect(calls).toEqual(["down:1,2"])

    fail = false
    await stream.enqueue("down", { x: 5, y: 6 })
    expect(stream.active).toBe(true)
    await stream.enqueue("up", { x: 5, y: 6 })
    expect(stream.active).toBe(false)
    expect(calls).toEqual(["down:1,2", "down:5,6", "up:5,6"])
    expect(successes).toBe(2)
  })
})
