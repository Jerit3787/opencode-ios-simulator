// Dialog registration and controllers for the Simulator plugin.

const add = require("./dialog-add")
const lifecycle = require("./dialog-lifecycle")
const preview = require("./dialog-preview")
const editor = require("./dialog-editor")

function create(env) {
  const controllers = {
    add: add.create(env),
    lifecycle: lifecycle.create(env),
    preview: preview.create(env),
    editor: editor.create(env),
  }

  function register(ctx) {
    ctx.AddDialog({
      id: "add-simulator",
      title: "Add simulator",
      size: "normal",
      render: (view) =>
        view.Memo("add-simulator-dialog", controllers.add.version(), () =>
          controllers.add.render(view),
        ),
      onDismiss: () => controllers.add.dismiss(),
    })
    ctx.AddDialog({
      id: "lifecycle",
      title: "Device",
      size: "normal",
      render: (view) =>
        view.Memo("lifecycle-dialog", controllers.lifecycle.version(), () =>
          controllers.lifecycle.render(view),
        ),
      onDismiss: () => controllers.lifecycle.dismiss(),
    })
    ctx.AddDialog({
      id: "preview",
      title: "Simulator",
      size: "normal",
      render: (view) =>
        view.Memo("preview-dialog", controllers.preview.version(), () =>
          controllers.preview.render(view),
        ),
      onDismiss: () => controllers.preview.dismiss(),
    })
    ctx.AddDialog({
      id: "screenshot-editor",
      title: "Screenshot editor",
      size: "large",
      render: (view) =>
        view.Memo("screenshot-editor-dialog", controllers.editor.version(), () =>
          controllers.editor.render(view),
        ),
      onDismiss: () => controllers.editor.dismiss(),
    })
  }

  function dispose() {
    if (typeof controllers.preview.dispose === "function") controllers.preview.dispose()
    if (typeof controllers.editor.dispose === "function") controllers.editor.dispose()
  }

  return {
    add: controllers.add,
    lifecycle: controllers.lifecycle,
    preview: controllers.preview,
    editor: controllers.editor,
    register,
    dispose,
  }
}

module.exports = { create }
