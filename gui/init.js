// opencode-ios-simulator GUI window half (OpenCode Desktop 2.6 Psychoscript
// GUI plugin API). The server plugin in src/ owns RPC, tools and device logic.

const plugin = require("@opencode/plugin")
const panel = require("./panel")
const dialogs = require("./dialogs")
const settingsPage = require("./settings-page")
const { makeRpc, sessionRpc } = require("./rpc")
const {
  SETTINGS_SESSION,
  lookupSession,
  unwrapEventPayload,
} = require("./state")

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n")
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const Layout = ctx.GetService("Layout")
  const Dialog = ctx.GetService("Dialog")
  const Menu = ctx.GetService("Menu")
  const Popover = ctx.GetService("Popover")
  const Toast = ctx.GetService("Toast")
  const System = ctx.GetService("System")
  const Workspace = ctx.GetService("Workspace")
  const Images = ctx.GetService("Images")
  let WebSocket
  try {
    const service = ctx.GetService("WebSocket")
    if (service && typeof service.Connect === "function") WebSocket = service
  } catch {
    // Older hosts do not expose the client WebSocket service; the pane then
    // falls back to HLS/frame polling.
    WebSocket = undefined
  }

  const env = {
    ctx,
    I18n,
    Server,
    Sessions,
    Layout,
    Dialog,
    Menu,
    Popover,
    Toast,
    System,
    Workspace,
    Images,
    WebSocket,
    changed: ctx.CreateSignal(),
    disposed: false,
    panels: new Map(),
    activePanelSession: null,
    editors: {
      addName: ctx.CreateEditor(""),
      lifecycleName: ctx.CreateEditor(""),
    },
    redraw() {
      if (!env.disposed) env.changed.Fire()
    },
  }

  env.rpc = makeRpc(Server)
  env.rpcFor = (sessionID) => {
    let directory
    try {
      const session = Sessions.Get(sessionID)
      if (session && typeof session.directory === "string" && session.directory) {
        directory = session.directory
      }
    } catch {
      // The settings pseudo-session has no directory.
    }
    return sessionRpc(env.rpc, sessionID, directory ? { directory } : undefined)
  }

  env.dialogs = dialogs.create(env)
  env.settings = settingsPage.create(env)
  env.attachedUdidFor = (sessionId) => panel.attachedUdidFor(env, sessionId)
  env.refreshAfterDeviceChange = (sessionId) => panel.refreshAfterDeviceChange(env, sessionId)
  env.refreshDevicesOnly = (sessionId) => panel.refreshDevicesOnly(env, sessionId)
  env.clearPanelFrame = (sessionId) => panel.clearFrameForSession(env, sessionId)

  ctx.Disposing.Connect(() => {
    env.disposed = true
    env.settings.dispose()
    env.dialogs.dispose()
    panel.disposeAll(env)
  })

  ctx.AddPanel({
    id: "simulator",
    title: "Simulator",
    description: "Mirror and control an iOS simulator or Android emulator",
    icon: "monitor",
    width: 520,
    mobile: {
      title: "Simulator",
      order: 42,
      kind: "menu",
      icon: "monitor",
      cached: true,
    },
    render(view, props) {
      return panel.renderPanel(env, view, props)
    },
    onClose(props) {
      panel.onClose(env, props)
    },
  })

  ctx.AddPopover({
    id: "device-picker",
    render(view, props) {
      return panel.renderDevicePicker(env, view, props)
    },
  })

  env.dialogs.register(ctx)

  ctx.AddSettingsPage({
    id: "ios-simulator",
    title: "Simulator",
    description: "Live screen quality for the iOS and Android simulator pane.",
    icon: "monitor",
    entries: [
      {
        id: "stream-resolution",
        title: "iOS stream resolution",
        description: "Sharpness of the live iOS simulator stream",
      },
      {
        id: "stream-bitrate",
        title: "iOS stream bitrate",
        description: "Bandwidth used by the live iOS simulator stream",
      },
      {
        id: "android-width",
        title: "Android mirror width",
        description: "Width of the Android H.264 or PNG mirror",
      },
      {
        id: "android-bitrate",
        title: "Android video bitrate",
        description: "Bandwidth for scrcpy or screenrecord H.264",
      },
      {
        id: "android-reset",
        title: "Android mirror defaults",
        description: "Reset the Android mirror to 540px",
      },
    ],
    render(view) {
      return env.settings.render(view)
    },
  })

  function openRouted() {
    const session = Sessions.Routed()
    if (!session) {
      Toast.Show({
        title: "Open a session",
        description: "The Simulator pane lives beside a session.",
      })
      return
    }
    Layout.OpenPanel("simulator", { sessionId: session.id })
  }

  function openSession(sessionId) {
    const session = lookupSession(Sessions, sessionId)
    if (!session) {
      Toast.Show({
        title: "Open a session",
        description: "The Simulator pane lives beside a session.",
      })
      return
    }
    Layout.OpenPanel("simulator", { sessionId: session.id })
  }

  ctx.AddCommand({
    id: "settings",
    title: "Simulator Settings",
    description: "Change iOS stream quality and the Android mirror width",
    group: "View",
    keywords: "simulator ios android stream resolution bitrate quality",
    run: () => {
      Layout.OpenSettings("ios-simulator")
    },
  })

  ctx.AddCommand({
    id: "open",
    title: "Open Simulator",
    description: "Show or attach an iOS simulator or Android emulator beside this session",
    group: "View",
    keywords: "ios android simulator xcode device iphone ipad emulator avd",
    bind: "mod+alt+i",
    run: openRouted,
  })

  ctx.AddMenuItem({
    menu: "session.panel",
    id: "simulator",
    title: "Simulator",
    description: "Mirror and control an iOS simulator or Android emulator",
    icon: "monitor",
    order: 30,
    run: (sessionId) => {
      if (typeof sessionId === "string" && sessionId) openSession(sessionId)
      else openRouted()
    },
  })

  Server.OnEvent("rpc.ios-simulator.changed").Connect((event) => {
    const data = unwrapEventPayload(event && event.data)
    if (!data || typeof data !== "object") return
    const sessionID = data.sessionID
    const state = data.state
    if (typeof sessionID !== "string" || !state || typeof state !== "object") {
      return
    }
    if (sessionID === SETTINGS_SESSION) {
      env.settings.onChanged(state)
      return
    }
    panel.onStateChanged(env, sessionID, state)
  })

  Server.OnEvent("rpc.ios-simulator.activity").Connect((event) => {
    const data = unwrapEventPayload(event && event.data)
    if (!data || typeof data !== "object" || data.active !== true) return
    const sessionId = typeof data.sessionID === "string" ? data.sessionID : ""
    if (!sessionId) return
    const session = lookupSession(Sessions, sessionId)
    if (!session) return
    Layout.OpenPanel("simulator", { sessionId: session.id })
  })
})
