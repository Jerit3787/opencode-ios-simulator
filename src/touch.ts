export type TouchPhase = "down" | "move" | "up"

export type TouchPoint = {
  x: number
  y: number
}

export type TouchDispatch = (
  phase: TouchPhase,
  x: number,
  y: number,
  current: () => boolean,
) => Promise<void>

type PendingMove = TouchPoint & { generation: number }

/**
 * Claude's per-device touch stream: one serialized tail, one coalesced pending
 * move, and a generation that invalidates moves from an older contact. A move
 * that arrives while another is queued replaces it, so dragging never builds a
 * backlog behind the helper.
 */
export class TouchStream {
  private tail: Promise<void> = Promise.resolve()
  private pendingMove?: PendingMove
  private generation = 0
  private open = false
  private closed = false
  private last: TouchPoint = { x: 0, y: 0 }

  constructor(
    private readonly dispatch: TouchDispatch,
    private readonly onError: (error: unknown) => void = () => undefined,
    private readonly onSuccess: () => void = () => undefined,
  ) {}

  get active(): boolean {
    return this.open
  }

  enqueue(phase: TouchPhase, point: TouchPoint): Promise<void> {
    if (this.closed) return Promise.resolve()

    if (phase === "move") {
      if (!this.open) return Promise.resolve()
      this.pendingMove = { ...point, generation: this.generation }
      this.tail = this.tail.then(() => this.flushMove())
      return this.tail
    }

    this.generation += 1
    this.open = phase === "down"
    this.pendingMove = undefined
    this.last = point
    const generation = this.generation
    this.tail = this.tail.then(async () => {
      if (phase === "up" && !this.open) {
        // Still lift, because the contact may have gone down.
      }
      try {
        await this.dispatch(phase, point.x, point.y, () => generation === this.generation)
        this.onSuccess()
      } catch (error) {
        if (phase !== "up") this.open = false
        this.onError(error)
      }
    })
    return this.tail
  }

  liftHeld(): Promise<void> {
    if (!this.open) return this.tail
    const point = this.pendingMove ?? this.last
    return this.enqueue("up", point)
  }

  drain(): Promise<void> {
    return this.tail
  }

  close(): Promise<void> {
    if (this.closed) return this.tail
    const finished = this.liftHeld()
    this.closed = true
    return finished
  }

  private async flushMove(): Promise<void> {
    const move = this.pendingMove
    if (!move || move.generation !== this.generation || !this.open) return
    this.pendingMove = undefined
    this.last = { x: move.x, y: move.y }
    try {
      await this.dispatch("move", move.x, move.y, () => move.generation === this.generation)
      this.onSuccess()
    } catch (error) {
      this.open = false
      this.onError(error)
    }
  }
}
