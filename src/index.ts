import { Plugin } from "@opencode/plugin"
import { AndroidRuntime } from "./android/runtime"
import { AndroidTools } from "./android/adb"
import { androidTool } from "./android-tool"
import { debuggerTool } from "./debugger"
import { SimulatorManager } from "./manager"
import { SimulatorRpc, type SimulatorState } from "./rpc"
import { simulatorTool } from "./tool"

const SHARED = Symbol.for("opencode-ios-simulator.shared")
const SHARED_VERSION = 35
const SETTINGS_KEY = "stream.settings"

type Shared = {
  version: number
  manager: SimulatorManager
  ready: Promise<void>
  refs: number
}

const store = globalThis as typeof globalThis & { [SHARED]?: Shared }

export default Plugin.define({
  id: "ios-simulator",
  async setup(ctx) {
    let shared = store[SHARED]
    if (shared && shared.version !== SHARED_VERSION) {
      shared.manager.dispose()
      delete store[SHARED]
      shared = undefined
    }
    if (!shared) {
      const androidTools = await AndroidTools.create()
      const manager = new SimulatorManager({
        android: new AndroidRuntime({ tools: androidTools }),
        loadSettings: () => ctx.storage.get(SETTINGS_KEY),
        saveSettings: (settings) =>
          ctx.storage.set(SETTINGS_KEY, {
            scale: settings.scale,
            bitrate: settings.bitrate,
            androidWidth: settings.androidWidth,
          }),
      })
      shared = { version: SHARED_VERSION, manager, ready: manager.init(), refs: 0 }
      store[SHARED] = shared
    }

    await shared.ready
    shared.refs += 1
    const current = shared
    const manager = current.manager

    const registration = await ctx.rpc.register(SimulatorRpc, {
      state: async () => manager.state(),
      setSettings: async (input) =>
        manager.setSettings(
          input.scale,
          input.bitrate,
          input.androidWidth,
          input.macClipboard,
        ),
      setVideo: async (input) => {
        await manager.human("video", () => manager.setVideo(input.kind))
        return manager.state()
      },
      devices: async () => manager.list(),
      deviceCreationOptions: async (input) => manager.deviceCreationOptions(input.platform),
      // Creation does not touch the attached device, so keep it out of the
      // human queue; a long agent action would otherwise consume the RPC's
      // transport budget. The manager queues boot/attach behind that action.
      createDevice: async (input) => manager.createDevice(input),
      attach: async (input) => {
        await manager.human("attach", () => manager.attach(input))
        return manager.state()
      },
      detach: async () => {
        await manager.human("detach", () => manager.detach())
        return manager.state()
      },
      cancelBoot: async () => {
        manager.cancelBoot()
        return manager.state()
      },
      boot: async (input) => {
        await manager.human("boot", () => manager.boot(input))
        return manager.state()
      },
      shutdown: async (input) => {
        await manager.human("shutdown", () => manager.shutdown(input))
        return manager.state()
      },
      restart: async (input) => {
        await manager.human("restart", () => manager.restart(input))
        return manager.state()
      },
      rename: async (input) => {
        await manager.human("rename", () => manager.renameDevice(input))
        return manager.state()
      },
      erase: async (input) => {
        await manager.human("erase", () => manager.eraseDevice(input))
        return manager.state()
      },
      deleteDevice: async (input) => {
        await manager.human("delete", () => manager.deleteDevice(input))
        return manager.state()
      },
      deleteAvd: async (input) => {
        await manager.human("delete", () => manager.deleteAndroidAvd(input.name))
        return manager.state()
      },
      renameAvd: async (input) => {
        await manager.human("rename", () =>
          manager.renameAndroidAvd(input.id, input.name),
        )
        return manager.state()
      },
      wipeAvd: async (input) => {
        await manager.human("wipe", () => manager.wipeAndroidAvd(input.id))
        return manager.state()
      },
      screenshot: async () => manager.captureFrame(),
      saveScreenshot: async (input) =>
        manager.human("screenshot", () =>
          manager.saveScreenshot(input.open ?? false, input.png),
        ),
      startRecording: async () => {
        await manager.human("record", () => manager.startRecording())
        return manager.state()
      },
      stopRecording: async () => manager.human("record", () => manager.stopRecording()),
      addSimulator: async () => {
        await manager.human("simulator", () => manager.addSimulator())
        return manager.state()
      },
      touchDown: async (input) => {
        await manager.touchDown(input.x, input.y, input.unit)
        return { ok: true }
      },
      touchMove: async (input) => {
        await manager.touchMove(input.x, input.y, input.unit)
        return { ok: true }
      },
      touchUp: async (input) => {
        await manager.touchUp(input.x, input.y, input.unit)
        return { ok: true }
      },
      tap: async (input) => {
        await manager.human("tap", () => manager.tap(input.x, input.y, input.unit, input.hold))
        return manager.state()
      },
      swipe: async (input) => {
        await manager.human("swipe", () =>
          manager.swipe(
            input.startX,
            input.startY,
            input.endX,
            input.endY,
            input.unit,
            input.duration,
          ),
        )
        return manager.state()
      },
      type: async (input) => {
        await manager.human("type", () => manager.type(input.text))
        return manager.state()
      },
      button: async (input) => {
        await manager.human("button", () => manager.button(input.button))
        return manager.state()
      },      key: async (input) => {
        await manager.human("key", () => manager.key(input.keycode))
        return manager.state()
      },
      rotate: async (input) => {
        await manager.human("rotate", () => manager.rotate(input.direction))
        return manager.state()
      },
      openUrl: async (input) => {
        await manager.human("open_url", () => manager.openUrl(input.url))
        return manager.state()
      },
      launch: async (input) => {
        await manager.human("launch", () => manager.launch(input.bundleID, input.terminate))
        return manager.state()
      },
      install: async (input) => {
        await manager.human("install", () => manager.install(input.path))
        return manager.state()
      },
      describe: async (input) => {
        const content = await manager.human("describe", () =>
          manager.describe(input.mode !== "tree"),
        )
        return { text: content }
      },
      deviceOptions: async () => manager.deviceOptions(),
      setAppearance: async (input) => {
        await manager.human("appearance", () => manager.setAppearance(input.appearance))
        return manager.state()
      },
      setStatusBar: async (input) => {
        await manager.human("status_bar", () => manager.setStatusBar(input.mode))
        return manager.state()
      },
      setSlowAnimations: async (input) => {
        await manager.human("animations", () => manager.setSlowAnimations(input.enabled))
        return { ok: true }
      },
      setHardwareKeyboard: async (input) => {
        await manager.human("keyboard", () => manager.setHardwareKeyboard(input.enabled))
        return { ok: true }
      },
      addMedia: async (input) => {
        await manager.human("media", () => manager.addMedia([...input.paths]))
        return { ok: true }
      },
      keyCombo: async (input) => {
        await manager.human("key_combo", () => manager.keyCombo([...input.modifiers], input.keycode))
        return { ok: true }
      },
      clipboard: async (input) => {
        const text = await manager.human("clipboard", () => manager.clipboard(input.action))
        return { text }
      },
      paste: async (input) => {
        await manager.human("paste", () => manager.paste(input.fromMac))
        return { ok: true }
      },
    })

    const removeEmitter = manager.addEmitter((name, data) => {
      if (name === "changed") {
        void registration.events.emit("changed", data as { state: SimulatorState })
        return
      }
      void registration.events.emit(
        "activity",
        data as { sessionID: string; active: boolean; action: string },
      )
    })

    const debugTool = debuggerTool(manager)
    await ctx.tool.transform((editor) => {
      editor.add(simulatorTool(manager))
      editor.add(androidTool(manager))
      editor.add(debugTool)
    })

    let stopped = false
    return () => {
      if (stopped) return
      stopped = true
      removeEmitter()
      void debugTool.dispose()
      void registration.dispose()
      current.refs -= 1
      if (current.refs > 0) return
      manager.dispose()
      if (store[SHARED] === current) delete store[SHARED]
    }
  },
})
