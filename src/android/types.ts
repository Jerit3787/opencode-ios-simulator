import type { AndroidLogEntry, AndroidLogFilter } from "./logs"
export type AndroidVideoKind = "scrcpy" | "screenrecord" | "png"

export type AndroidVideoOptions = {
  width: number
  bitrate: number
  signal?: AbortSignal
  onFrame: (data: Buffer) => void
  onFirstFrame?: () => void
  onError: (error: Error) => void
}

export type AndroidVideoSource = {
  kind: "scrcpy" | "screenrecord"
  stop(): void
}

export type AndroidTouch = {
  x: number
  y: number
  id: number
  pressure: number
}

export type AndroidImage = {
  width: number
  height: number
  rotation: number
  png: Buffer
}

export type AndroidInput = {
  send(touches: AndroidTouch[]): void
  close(): void
  readonly closed: boolean
}

export type AndroidDiscovery = {
  serial: string
  avd: string
  grpcPort: number
  token: string
}

export type AndroidAvd = {
  name: string
  runtime?: string
  serial?: string
  state: string
  booted: boolean
}

export type AndroidRunning = {
  serial: string
  state: string
  avd?: string
}

export type AndroidDeviceProfile = {
  id: string
  name: string
}

export type AndroidAvdCreateOptions = {
  name: string
  image: string
  device: string
  sdcard?: string
}

export type AndroidDisplay = {
  width: number
  height: number
  density: number
}

export type AndroidToolsStatus = {
  adb: boolean
  emulator: boolean
  error?: string
}

export type AndroidSession = {
  avd: string
  serial: string
  display: AndroidDisplay
  discovery: AndroidDiscovery
}

export type AndroidScreenshot = {
  png: Buffer
  width: number
  height: number
  pixelWidth: number
  pixelHeight: number
  scale: number
}

export type AndroidPhase = "launching" | "booting" | "connecting" | "ready"

export type AndroidAttachOptions = {
  id: string
  boot: boolean
  signal: AbortSignal
  progress?: (phase: AndroidPhase) => void
  /** The manager's already-resolved row, so attach does not list AVDs twice. */
  avd?: AndroidAvd
}

export type AndroidStreamLike = {
  listen(): Promise<void>
  url(epoch: number): string
  dispose(): void
  restartSource?(): void | Promise<void>
}

export type AndroidState = {
  tools: AndroidToolsStatus
  gRPC: boolean
  attached?: AndroidAvd
  display?: AndroidDisplay
  phase?: AndroidPhase
  video?: AndroidVideoKind
  streamUrl?: string
  error?: string
}

export type AndroidBackend = {
  status(): Promise<AndroidToolsStatus>
  list(): Promise<AndroidAvd[]>
  attach(options: AndroidAttachOptions): Promise<AndroidSession>
  detach(session: AndroidSession): Promise<void>
  shutdown(id?: string): Promise<void>
  systemImages?(): Promise<string[]>
  deviceProfiles?(): Promise<AndroidDeviceProfile[]>
  createAvd?(options: AndroidAvdCreateOptions): Promise<void>
  deleteAvd?(name: string): Promise<void>
  renameAvd?(name: string, newName: string): Promise<void>
  wipeAvd?(name: string): Promise<void>
  startVideo(
    session: AndroidSession,
    kind: "scrcpy" | "screenrecord",
    options: AndroidVideoOptions,
  ): Promise<AndroidVideoSource>
  frames(
    session: AndroidSession,
    options: {
      width: number
      onFrame: (png: Buffer) => void
      onError: (error: Error) => void
    },
  ): () => void
  screenshot(
    session: AndroidSession,
    options?: { width?: number },
  ): Promise<AndroidScreenshot>
  input(session: AndroidSession): AndroidInput
  connected?(session: AndroidSession): boolean
  typeText(session: AndroidSession, text: string): Promise<void>
  button(
    session: AndroidSession,
    name: "home" | "back" | "recents",
  ): Promise<void>
  key(session: AndroidSession, keycode: number): Promise<void>
  getClipboard(session: AndroidSession): Promise<string>
  setClipboard(session: AndroidSession, text: string): Promise<void>
  keyCombo?(
    session: AndroidSession,
    modifiers: number[],
    keycode: number,
  ): Promise<void>
  appearance?(
    session: AndroidSession,
  ): Promise<"light" | "dark" | "unknown">
  setAppearance?(
    session: AndroidSession,
    mode: "light" | "dark",
  ): Promise<void>
  setSoftwareKeyboard?(
    session: AndroidSession,
    visible: boolean,
  ): Promise<void>
  airplaneMode?(session: AndroidSession, enabled: boolean): Promise<void>
  touchPath?(
    session: AndroidSession,
    points: Array<{ x: number; y: number; dtMs?: number }>,
  ): Promise<void>
  rotate(
    session: AndroidSession,
    direction: "left" | "right",
  ): Promise<AndroidDisplay>
  dumpUi(session: AndroidSession): Promise<string>
  logs?(
    session: AndroidSession,
    options?: AndroidLogFilter & { bundleID?: string },
  ): Promise<{ entries: AndroidLogEntry[]; text: string; pid?: number }>
  crashReport?(
    session: AndroidSession,
    options?: { bundleID?: string },
  ): Promise<string | undefined>
  openUrl(session: AndroidSession, url: string): Promise<void>
  launch(session: AndroidSession, packageName: string): Promise<void>
  install(session: AndroidSession, path: string): Promise<void>
}
