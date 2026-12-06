import { createComponent } from "solid-js"
import { renderToString } from "solid-js/web"
import { describe, expect, it } from "vitest"
import {
  SimulatorPreviewDialog,
  type PreviewMode,
} from "./preview"

const handlers = {
  onToggleMode: () => {},
  onOpenPane: () => {},
  onClose: () => {},
}

function render(
  mode: PreviewMode,
  options: {
    png?: string
    loading?: boolean
    error?: string
    size?: { width: number; height: number }
  } = {},
): string {
  return renderToString(() =>
    createComponent(SimulatorPreviewDialog, {
      mode,
      png: options.png,
      deviceName: "Docs iPhone 17 Pro",
      size: options.size,
      loading: options.loading ?? false,
      error: options.error,
      ...handlers,
    }),
  )
}

describe("SimulatorPreviewDialog", () => {
  it("renders a mini live image with the mode and pane actions", () => {
    const html = render("mini", {
      png: "cG5n",
      size: { width: 402, height: 874 },
    })
    expect(html).toContain('data-mode="mini"')
    expect(html).toContain("Docs iPhone 17 Pro")
    expect(html).toContain('alt="Live preview of Docs iPhone 17 Pro"')
    expect(html).toContain("402×874")
    expect(html).toContain(">Pop out</button>")
    expect(html).toContain(">Open pane</button>")
    expect(html).toContain(">Close</button>")
  })

  it("renders the popout mode with the mini-view toggle", () => {
    const html = render("popout", {
      png: "cG5n",
      size: { width: 402, height: 874 },
    })
    expect(html).toContain('data-mode="popout"')
    expect(html).toContain(">Mini view</button>")
  })

  it("shows loading and no-device states", () => {
    expect(render("mini", { loading: true })).toContain("Loading preview…")
    expect(render("mini", { loading: false })).toContain("No simulator attached.")
  })

  it("shows an error", () => {
    expect(render("mini", { error: "screenshot failed" })).toContain(
      "screenshot failed",
    )
  })
})
