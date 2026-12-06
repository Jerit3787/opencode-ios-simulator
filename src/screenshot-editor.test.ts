import { createComponent } from "solid-js"
import { renderToString } from "solid-js/web"
import { describe, expect, it } from "vitest"
import { ScreenshotEditor } from "./screenshot-editor"

const handlers = {
  onClose: () => {},
  onSave: () => {},
}

function render(
  open = true,
  saving = false,
  error?: string,
): string {
  return renderToString(() =>
    createComponent(ScreenshotEditor, {
      open,
      png: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
      deviceName: "Docs iPhone 17 Pro",
      saving,
      error,
      ...handlers,
    }),
  )
}

describe("ScreenshotEditor", () => {
  it("renders the editor toolbar and actions", () => {
    const html = render()
    expect(html).toContain("Screenshot editor")
    expect(html).toContain("Docs iPhone 17 Pro")
    expect(html).toContain("Loading screenshot…")
    expect(html).toContain(">Pen</button>")
    expect(html).toContain(">Crop</button>")
    expect(html).toContain(">Undo</button>")
    expect(html).toContain(">Reset</button>")
    expect(html).toContain(">Copy</button>")
    expect(html).toContain(">Save</button>")
    expect(html).toContain(">Close</button>")
  })

  it("marks the pen as the default tool", () => {
    const html = render()
    expect(html).toMatch(/data-active="true"[^>]*>Pen</)
  })

  it("shows the saving state and keeps the dialog open", () => {
    const html = render(true, true)
    expect(html).toContain("Saving…")
    const close = /<button[^>]*>Close<\/button>/.exec(html)?.[0]
    expect(close).toContain("disabled")
  })

  it("shows an error and renders nothing when closed", () => {
    expect(render(true, false, "shutdown failed")).toContain("shutdown failed")
    expect(render(false)).toBe("")
  })
})
