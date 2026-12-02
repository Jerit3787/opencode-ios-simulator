import {
  Command,
  MenuItem,
  Panel,
  Plugin,
  SettingsPage,
  Style,
  type PanelTab,
} from "@opencode/plugin/gui"
import { SimulatorPanel } from "./panel"
import { SimulatorRpc } from "./rpc"
import { SimulatorSettingsPage } from "./settings-page"
import { simulatorStyles } from "./styles"

const tab: PanelTab = {
  id: "simulator",
  get title() {
    return "Simulator"
  },
  closable: "compact",
  fallback: true,
  tabbable: true,
}

export default Plugin.define({
  setup(ctx) {
    ctx.add(Style, simulatorStyles)

    ctx.add(Panel, {
      id: "simulator",
      region: "side",
      width: 520,
      mobile: {
        title: "Simulator",
        order: 42,
        kind: "menu",
        icon: "monitor",
        cached: true,
      },
      list: (input) => (input.open.includes("simulator") ? [tab] : []),
      render: (props) => <SimulatorPanel sessionID={props.session.id} />,
    })

    ctx.add(SettingsPage, {
      id: "ios-simulator",
      get title() {
        return "Simulator"
      },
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
      render: () => <SimulatorSettingsPage />,
    })

    ctx.add(Command, {
      id: "settings",
      title: "Simulator Settings",
      description: "Change iOS stream quality and the Android mirror width",
      group: "View",
      keywords: "simulator ios android stream resolution bitrate quality",
      run: () => ctx.layout.settings("ios-simulator"),
    })

    const open = () => {
      const session = ctx.sessions.current()
      if (!session) {
        ctx.toast.show({
          title: "Open a session",
          description: "The Simulator pane lives beside a session.",
        })
        return
      }
      ctx.layout.open(`${ctx.id}:simulator`, session, { tab: "select", background: true })
    }

    ctx.add(Command, {
      id: "open",
      title: "Open Simulator",
      description: "Show or attach an iOS simulator or Android emulator beside this session",
      group: "View",
      keywords: "ios android simulator xcode device iphone ipad emulator avd",
      bind: "mod+alt+i",
      run: open,
    })

    ctx.add(MenuItem, {
      menu: "session.panel",
      id: "simulator",
      title: "Simulator",
      description: "Mirror and control an iOS simulator or Android emulator",
      icon: "monitor",
      order: 30,
      run: open,
    })

    const rpc = ctx.client.rpc(SimulatorRpc)
    const unsubscribe = rpc.events.on("activity", (event) => {
      if (!event.data.active) return
      const session = ctx.sessions.list().find((candidate) => candidate.id === event.data.sessionID)
      if (!session) return
      ctx.layout.open(`${ctx.id}:simulator`, session, { tab: "select", background: true })
    })

    return () => unsubscribe()
  },
})
