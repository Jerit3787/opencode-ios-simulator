import { spawn } from "node:child_process"

export type VideoChild = {
  stdout?: NodeJS.ReadableStream | null
  stderr?: NodeJS.ReadableStream | null
  exitCode: number | null
  on(event: "exit" | "error", listener: (...args: unknown[]) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}

export type VideoSpawn = (
  command: string,
  args: string[],
  options: { stdio: ["ignore", "pipe", "pipe"] },
) => VideoChild

export const spawnVideo: VideoSpawn = (command, args) =>
  spawn(command, args, {
    stdio: ["ignore", "pipe", "pipe"],
  }) as unknown as VideoChild
