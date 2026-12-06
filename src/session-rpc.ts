type WithoutSession<T> = T extends unknown ? Omit<T, "sessionID"> : never

type SessionInput<T> = T extends object ? WithoutSession<T> : T

type SessionMethod<F> = F extends (input: infer I) => infer R
  ? (input?: SessionInput<I>) => R
  : F

export type SessionRpc<T> = {
  [K in keyof T]: SessionMethod<T[K]>
}

/**
 * Adds the owning session to every RPC call. The RPC client methods are
 * unary, so a Proxy keeps the call sites unchanged while the server can route
 * to the session's own SimulatorManager.
 */
export function sessionRpc<T extends object>(
  rpc: T,
  sessionID: string,
): SessionRpc<T> {
  return new Proxy(rpc, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver)
      if (property === "events" || typeof value !== "function") return value
      return (input?: Record<string, unknown>) =>
        (value as (input: Record<string, unknown>) => unknown).call(target, {
          ...(input ?? {}),
          sessionID,
        })
    },
  }) as SessionRpc<T>
}
