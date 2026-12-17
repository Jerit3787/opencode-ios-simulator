import { Schema } from "effect"
import { Rpc } from "@opencode/plugin/rpc"

export const DeviceKindSchema = Schema.Union([
  Schema.Literal("ios"),
  Schema.Literal("android"),
])

export const DeviceSchema = Schema.Struct({
  id: Schema.String,
  kind: DeviceKindSchema,
  udid: Schema.optional(Schema.String),
  serial: Schema.optional(Schema.String),
  name: Schema.String,
  runtime: Schema.String,
  state: Schema.String,
  booted: Schema.Boolean,
  deviceTypeIdentifier: Schema.optional(Schema.String),
})

export const AndroidVideoKindSchema = Schema.Union([
  Schema.Literal("scrcpy"),
  Schema.Literal("screenrecord"),
  Schema.Literal("png"),
])

export const AppearanceSchema = Schema.Union([
  Schema.Literal("light"),
  Schema.Literal("dark"),
])

export const StatusBarModeSchema = Schema.Union([
  Schema.Literal("live"),
  Schema.Literal("9:41"),
  Schema.Literal("9:41-full"),
  Schema.Literal("custom"),
])

export const DeviceOptionsSchema = Schema.Struct({
  appearance: Schema.Union([
    Schema.Literal("light"),
    Schema.Literal("dark"),
    Schema.Literal("unknown"),
  ]),
  statusBar: StatusBarModeSchema,
  slowAnimations: Schema.Boolean,
})

export const ClipboardSchema = Schema.Struct({
  text: Schema.optional(Schema.String),
})

export const AndroidStatusSchema = Schema.Struct({
  adb: Schema.Boolean,
  emulator: Schema.Boolean,
  gRPC: Schema.Boolean,
  video: Schema.optional(AndroidVideoKindSchema),
  phase: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
})

const sessionInput = <T extends Schema.Struct.Fields>(fields: T) =>
  Schema.Struct({ sessionID: Schema.String, ...fields })

const DeviceInputSchema = sessionInput({
  kind: Schema.optional(DeviceKindSchema),
  id: Schema.optional(Schema.String),
  udid: Schema.optional(Schema.String),
})

export const DisplaySchema = Schema.Struct({
  width: Schema.Number,
  height: Schema.Number,
  scale: Schema.Number,
  orientation: Schema.String,
})

export const StreamSettingsSchema = Schema.Struct({
  scale: Schema.Number,
  bitrate: Schema.Number,
  androidWidth: Schema.Number,
  macClipboard: Schema.Boolean,
})

export const StreamSettingsPatchSchema = sessionInput({
  scale: Schema.optional(Schema.Number),
  bitrate: Schema.optional(Schema.Number),
  androidWidth: Schema.optional(Schema.Number),
  macClipboard: Schema.optional(Schema.Boolean),
})

export const AxeSchema = Schema.Struct({
  installed: Schema.Boolean,
  version: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
})

export const StateSchema = Schema.Struct({
  kind: Schema.optional(DeviceKindSchema),
  attached: Schema.optional(DeviceSchema),
  display: Schema.optional(DisplaySchema),
  axe: Schema.optional(AxeSchema),
  android: Schema.optional(AndroidStatusSchema),
  busy: Schema.Boolean,
  recording: Schema.Boolean,
  liveTouch: Schema.Boolean,
  settings: StreamSettingsSchema,
  streamUrl: Schema.optional(Schema.String),
  streamFallbackUrl: Schema.optional(Schema.String),
  streamHlsUrl: Schema.optional(Schema.String),
  streamSurfaceUrl: Schema.optional(Schema.String),
  actor: Schema.optional(Schema.Union([Schema.Literal("agent"), Schema.Literal("human")])),
  action: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
})

export const FrameSchema = Schema.Struct({
  png: Schema.String,
  pixelWidth: Schema.Number,
  pixelHeight: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  scale: Schema.Number,
  unchanged: Schema.optional(Schema.Boolean),
  token: Schema.optional(Schema.String),
})

export const DescribeSchema = Schema.Struct({
  text: Schema.String,
})

export const SavedFileSchema = Schema.Struct({
  path: Schema.String,
})

export const EditorPointSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
})

export const EditorStrokeSchema = Schema.Struct({
  color: Schema.String,
  width: Schema.Number,
  points: Schema.Array(EditorPointSchema),
})

export const EditorRectSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
})

export const AnnotatedPngSchema = Schema.Struct({
  png: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
})

export const OkSchema = Schema.Struct({
  ok: Schema.Boolean,
})

const IosDeviceTypeOptionSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
})

const IosRuntimeOptionSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  version: Schema.String,
  build: Schema.String,
  deviceTypes: Schema.Array(IosDeviceTypeOptionSchema),
})

const AndroidCreationOptionsSchema = Schema.Struct({
  images: Schema.Array(Schema.String),
  devices: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
    }),
  ),
  error: Schema.optional(Schema.String),
})

export const DeviceCreationOptionsSchema = Schema.Struct({
  ios: Schema.Array(IosRuntimeOptionSchema),
  android: AndroidCreationOptionsSchema,
  iosError: Schema.optional(Schema.String),
  platform: Schema.optional(DeviceKindSchema),
})

export const DeviceCreationOptionsInputSchema = sessionInput({
  platform: Schema.optional(DeviceKindSchema),
})

export const CreateDeviceInputSchema = Schema.Union([
  Schema.Struct({
    platform: Schema.Literal("ios"),
    name: Schema.String,
    runtimeId: Schema.String,
    deviceTypeId: Schema.String,
  }),
  Schema.Struct({
    platform: Schema.Literal("android"),
    name: Schema.String,
    image: Schema.String,
    deviceId: Schema.String,
  }),
])

const CreateDeviceRpcSchema = Schema.Union([
  sessionInput({
    platform: Schema.Literal("ios"),
    name: Schema.String,
    runtimeId: Schema.String,
    deviceTypeId: Schema.String,
  }),
  sessionInput({
    platform: Schema.Literal("android"),
    name: Schema.String,
    image: Schema.String,
    deviceId: Schema.String,
  }),
])

const Empty = sessionInput({})

export const SimulatorRpc = Rpc.define({
  id: "ios-simulator",
  methods: {
    state: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    setSettings: {
      input: Schema.toStandardSchemaV1(StreamSettingsPatchSchema),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    setVideo: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ kind: Schema.Literal("png") }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    devices: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(Schema.Array(DeviceSchema)),
    },
    deviceCreationOptions: {
      input: Schema.toStandardSchemaV1(DeviceCreationOptionsInputSchema),
      output: Schema.toStandardSchemaV1(DeviceCreationOptionsSchema),
    },
    createDevice: {
      input: Schema.toStandardSchemaV1(CreateDeviceRpcSchema),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    attach: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          kind: Schema.optional(DeviceKindSchema),
          id: Schema.optional(Schema.String),
          udid: Schema.optional(Schema.String),
          boot: Schema.optional(Schema.Boolean),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    detach: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    cancelBoot: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    boot: {
      input: Schema.toStandardSchemaV1(DeviceInputSchema),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    shutdown: {
      input: Schema.toStandardSchemaV1(DeviceInputSchema),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    restart: {
      input: Schema.toStandardSchemaV1(DeviceInputSchema),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    rename: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          udid: Schema.optional(Schema.String),
          name: Schema.String,
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    erase: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ udid: Schema.optional(Schema.String) }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    deleteDevice: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ udid: Schema.optional(Schema.String) }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    deleteAvd: {
      input: Schema.toStandardSchemaV1(sessionInput({ name: Schema.String })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    renameAvd: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ id: Schema.String, name: Schema.String }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    wipeAvd: {
      input: Schema.toStandardSchemaV1(sessionInput({ id: Schema.String })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    screenshot: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(FrameSchema),
    },
    frame: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ previous: Schema.optional(Schema.String) }),
      ),
      output: Schema.toStandardSchemaV1(FrameSchema),
    },
    saveScreenshot: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          open: Schema.optional(Schema.Boolean),
          png: Schema.optional(Schema.String),
        }),
      ),
      output: Schema.toStandardSchemaV1(SavedFileSchema),
    },
    annotateScreenshot: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          png: Schema.String,
          strokes: Schema.Array(EditorStrokeSchema),
          crop: Schema.optional(EditorRectSchema),
          applyCrop: Schema.optional(Schema.Boolean),
        }),
      ),
      output: Schema.toStandardSchemaV1(AnnotatedPngSchema),
    },
    startRecording: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    stopRecording: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(SavedFileSchema),
    },
    addSimulator: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    touchDown: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          x: Schema.Number,
          y: Schema.Number,
          unit: Schema.optional(
            Schema.Union([Schema.Literal("points"), Schema.Literal("percent")]),
          ),
        }),
      ),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    touchMove: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          x: Schema.Number,
          y: Schema.Number,
          unit: Schema.optional(
            Schema.Union([Schema.Literal("points"), Schema.Literal("percent")]),
          ),
        }),
      ),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    touchUp: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          x: Schema.optional(Schema.Number),
          y: Schema.optional(Schema.Number),
          unit: Schema.optional(
            Schema.Union([Schema.Literal("points"), Schema.Literal("percent")]),
          ),
        }),
      ),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    tap: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          x: Schema.Number,
          y: Schema.Number,
          unit: Schema.optional(
            Schema.Union([Schema.Literal("points"), Schema.Literal("percent")]),
          ),
          hold: Schema.optional(Schema.Number),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    swipe: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          startX: Schema.Number,
          startY: Schema.Number,
          endX: Schema.Number,
          endY: Schema.Number,
          unit: Schema.optional(
            Schema.Union([Schema.Literal("points"), Schema.Literal("percent")]),
          ),
          duration: Schema.optional(Schema.Number),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    type: {
      input: Schema.toStandardSchemaV1(sessionInput({ text: Schema.String })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    button: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          button: Schema.Union([
            Schema.Literal("home"),
            Schema.Literal("lock"),
            Schema.Literal("siri"),
            Schema.Literal("side-button"),
            Schema.Literal("apple-pay"),
            Schema.Literal("volume-up"),
            Schema.Literal("volume-down"),
            Schema.Literal("back"),
            Schema.Literal("recents"),
          ]),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    key: {
      input: Schema.toStandardSchemaV1(sessionInput({ keycode: Schema.Number })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    rotate: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          direction: Schema.optional(
            Schema.Union([Schema.Literal("left"), Schema.Literal("right")]),
          ),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    openUrl: {
      input: Schema.toStandardSchemaV1(sessionInput({ url: Schema.String })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    launch: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          bundleID: Schema.String,
          terminate: Schema.optional(Schema.Boolean),
        }),
      ),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    install: {
      input: Schema.toStandardSchemaV1(sessionInput({ path: Schema.String })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    describe: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          mode: Schema.optional(
            Schema.Union([Schema.Literal("agent"), Schema.Literal("tree")]),
          ),
        }),
      ),
      output: Schema.toStandardSchemaV1(DescribeSchema),
    },
    deviceOptions: {
      input: Schema.toStandardSchemaV1(Empty),
      output: Schema.toStandardSchemaV1(DeviceOptionsSchema),
    },
    setAppearance: {
      input: Schema.toStandardSchemaV1(sessionInput({ appearance: AppearanceSchema })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    setStatusBar: {
      input: Schema.toStandardSchemaV1(sessionInput({ mode: StatusBarModeSchema })),
      output: Schema.toStandardSchemaV1(StateSchema),
    },
    setSlowAnimations: {
      input: Schema.toStandardSchemaV1(sessionInput({ enabled: Schema.Boolean })),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    setHardwareKeyboard: {
      input: Schema.toStandardSchemaV1(sessionInput({ enabled: Schema.Boolean })),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    addMedia: {
      input: Schema.toStandardSchemaV1(
        sessionInput({ paths: Schema.Array(Schema.String) }),
      ),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    keyCombo: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          modifiers: Schema.Array(Schema.Number),
          keycode: Schema.Number,
        }),
      ),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
    clipboard: {
      input: Schema.toStandardSchemaV1(
        sessionInput({
          action: Schema.Union([Schema.Literal("get"), Schema.Literal("send")]),
        }),
      ),
      output: Schema.toStandardSchemaV1(ClipboardSchema),
    },
    paste: {
      input: Schema.toStandardSchemaV1(sessionInput({ fromMac: Schema.Boolean })),
      output: Schema.toStandardSchemaV1(OkSchema),
    },
  },
  events: {
    changed: {
      schema: Schema.toStandardSchemaV1(
        Schema.Struct({ sessionID: Schema.String, state: StateSchema }),
      ),
    },
    activity: {
      schema: Schema.toStandardSchemaV1(
        Schema.Struct({
          sessionID: Schema.String,
          active: Schema.Boolean,
          action: Schema.String,
        }),
      ),
    },
  },
})

export type SimulatorState = Schema.Schema.Type<typeof StateSchema>
export type SimulatorDevice = Schema.Schema.Type<typeof DeviceSchema>
export type DeviceKind = Schema.Schema.Type<typeof DeviceKindSchema>
export type SimulatorDisplay = Schema.Schema.Type<typeof DisplaySchema>
export type SimulatorFrame = Schema.Schema.Type<typeof FrameSchema>
export type SimulatorAxe = Schema.Schema.Type<typeof AxeSchema>
