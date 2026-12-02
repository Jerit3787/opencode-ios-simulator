import { describe, expect, it } from "vitest"
import {
  parseUiDump,
  refRows,
  selectUiRows,
  tapPoint,
} from "./accessibility"

const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.android.settings" content-desc="" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" bounds="[0,0][1080,2400]">
    <node index="0" text="" resource-id="" class="android.widget.TextView" package="com.android.settings" content-desc="" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" bounds="[189,770][625,841]">
      <node index="0" text="Network &amp; internet" resource-id="android:id/title" class="android.widget.TextView" package="com.android.settings" content-desc="" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" bounds="[189,770][625,841]" />
    </node>
    <node index="1" text="" resource-id="" class="android.widget.LinearLayout" package="com.android.settings" content-desc="" clickable="true" enabled="true" focusable="true" focused="false" scrollable="false" bounds="[0,716][1080,947]">
      <node index="0" text="Network &amp; internet" resource-id="android:id/title" class="android.widget.TextView" package="com.android.settings" content-desc="" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" bounds="[189,770][625,841]" />
    </node>
    <node index="2" text="" resource-id="com.android.settings:id/account_avatar" class="android.widget.ImageView" package="com.android.settings" content-desc="Profile picture, double tap to open Google Account" clickable="true" enabled="true" focusable="true" focused="false" scrollable="false" bounds="[900,100][1000,200]" />
    <node index="3" text="" resource-id="com.android.settings:id/search" class="android.widget.EditText" package="com.android.settings" content-desc="" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" bounds="[0,200][1080,300]" />
    <node index="4" text="" resource-id="" class="android.widget.TextView" package="com.android.settings" content-desc="" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" bounds="bad" />
  </node>
</hierarchy>`

describe("parseUiDump", () => {
  it("reads nodes, decodes entities, and skips invalid bounds", () => {
    const nodes = parseUiDump(xml)
    expect(nodes).toHaveLength(7)
    expect(nodes.some((node) => node.text === "Network & internet")).toBe(true)
    expect(nodes.find((node) => node.id.includes("account_avatar"))?.description).toBe(
      "Profile picture, double tap to open Google Account",
    )
  })
})

describe("selectUiRows", () => {
  it("keeps labelled, focused, and identified clickable nodes", () => {
    const rows = selectUiRows(parseUiDump(xml), true)
    expect(rows.some((node) => node.text === "Network & internet")).toBe(true)
    expect(rows.some((node) => node.description.startsWith("Profile picture"))).toBe(true)
    expect(rows.some((node) => node.className === "android.widget.EditText")).toBe(
      true,
    )
  })

  it("keeps every node in tree mode", () => {
    expect(selectUiRows(parseUiDump(xml), false)).toHaveLength(7)
  })
})

describe("refRows", () => {
  it("assigns sequential refs", () => {
    const rows = refRows(selectUiRows(parseUiDump(xml), true))
    expect(rows.map((row) => row.ref)).toEqual(["e1", "e2", "e3", "e4"])
  })
})

describe("tapPoint", () => {
  it("uses the center of the bounds", () => {
    expect(
      tapPoint({ left: 189, top: 770, right: 625, bottom: 841 }),
    ).toEqual({ x: 407, y: 805.5 })
  })
})
