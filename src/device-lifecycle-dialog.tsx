import {
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js"
import { isCreationNameValid } from "./creation"
import { modalKeyAction, nextFocusIndex } from "./focus"

export type DeviceLifecycleMode =
  | "rename"
  | "erase"
  | "delete"
  | "rename_avd"
  | "wipe_avd"
  | "delete_avd"

export type DeviceLifecycleDialogProps = {
  open: boolean
  mode: DeviceLifecycleMode
  deviceName: string
  submitting: boolean
  error?: string
  onClose: () => void
  onSubmit: (name?: string) => void
}

export type DeviceLifecycleCopy = {
  title: string
  description: string
  warning?: string
  action: string
  busy: string
  destructive: boolean
}

export function lifecycleDialogCopy(
  mode: DeviceLifecycleMode,
  deviceName: string,
): DeviceLifecycleCopy {
  if (mode === "rename") {
    return {
      title: "Rename simulator",
      description: `Choose a new name for ${deviceName}. The UDID stays the same.`,
      action: "Rename",
      busy: "Renaming…",
      destructive: false,
    }
  }
  if (mode === "rename_avd") {
    return {
      title: "Rename Android emulator",
      description: `Choose a new name for ${deviceName}. The AVD id changes with it.`,
      action: "Rename",
      busy: "Renaming…",
      destructive: false,
    }
  }
  if (mode === "erase") {
    return {
      title: "Erase simulator",
      description: `This deletes every app, file and setting on ${deviceName}.`,
      warning:
        "If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",
      action: "Erase",
      busy: "Erasing…",
      destructive: true,
    }
  }
  if (mode === "wipe_avd") {
    return {
      title: "Wipe Android emulator",
      description: `This deletes every app, file and setting on ${deviceName}.`,
      warning:
        "If it is running, it will be shut down first. You can’t undo this.",
      action: "Wipe data",
      busy: "Wiping…",
      destructive: true,
    }
  }
  if (mode === "delete_avd") {
    return {
      title: "Delete Android emulator",
      description: `This removes the AVD ${deviceName} and everything on it from this Mac.`,
      warning:
        "If it is running, it will be shut down first. You can’t undo this.",
      action: "Delete AVD",
      busy: "Deleting…",
      destructive: true,
    }
  }
  return {
    title: "Delete simulator",
    description: `This removes ${deviceName} and everything on it from this Mac.`,
    warning:
      "If it is running, it will be shut down first. You can’t undo this.",
    action: "Delete",
    busy: "Deleting…",
    destructive: true,
  }
}

export function DeviceLifecycleDialog(props: DeviceLifecycleDialogProps) {
  const [name, setName] = createSignal("")
  let nameInput: HTMLInputElement | undefined
  let dialogElement: HTMLDivElement | undefined

  const copy = createMemo(() => lifecycleDialogCopy(props.mode, props.deviceName))
  const nameValid = createMemo(() => isCreationNameValid(name()))
  const renaming = () =>
    props.mode === "rename" || props.mode === "rename_avd"
  const ready = createMemo(() => !renaming() || nameValid())

  createEffect(() => {
    if (!props.open) return
    setName(renaming() ? props.deviceName : "")
    queueMicrotask(() => {
      ;(renaming() ? nameInput : dialogElement)?.focus()
    })
  })

  // OpenCode binds Escape to session.interrupt globally. A modal must consume
  // it in the capture phase, or closing this dialog also stops the agent.
  createEffect(() => {
    if (!props.open) return
    const onKeyDown = (event: KeyboardEvent) => {
      const action = modalKeyAction(event.key, props.submitting)
      if (!action) return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      if (action === "close") props.onClose()
      else if (action === "focus") trapFocus(event)
    }
    window.addEventListener("keydown", onKeyDown, true)
    onCleanup(() => window.removeEventListener("keydown", onKeyDown, true))
  })

  function focusableElements(): HTMLElement[] {
    if (!dialogElement) return []
    return Array.from(
      dialogElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0)
  }

  function trapFocus(event: KeyboardEvent): void {
    if (event.key !== "Tab") return
    const elements = focusableElements()
    if (elements.length === 0) {
      event.preventDefault()
      dialogElement?.focus()
      return
    }
    const active = document.activeElement
    const current =
      active instanceof HTMLElement ? elements.indexOf(active) : -1
    const next = nextFocusIndex(current, elements.length, event.shiftKey)
    if (next < 0) return
    event.preventDefault()
    elements[next]?.focus()
  }

  function submit(event: Event): void {
    event.preventDefault()
    if (!ready() || props.submitting) return
    props.onSubmit(renaming() ? name().trim() : undefined)
  }

  return (
    <Show when={props.open}>
      <div
        class="oc-sim-add-backdrop"
        onClick={() => {
          if (!props.submitting) props.onClose()
        }}
      />
      <div
        ref={dialogElement}
        class="oc-sim-add"
        role="dialog"
        aria-modal="true"
        aria-labelledby="oc-sim-lifecycle-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div class="oc-sim-add-head">
          <span class="oc-sim-add-title" id="oc-sim-lifecycle-title">
            {copy().title}
          </span>
        </div>

        <p class="oc-sim-add-description">{copy().description}</p>

        <Show when={props.error}>
          <div class="oc-sim-add-error">{props.error}</div>
        </Show>

        <form onSubmit={submit} class="oc-sim-add-form">
          <Show when={renaming()}>
            <label class="oc-sim-add-field">
              <span class="oc-sim-add-label">Name</span>
              <input
                ref={nameInput}
                class="oc-sim-add-input"
                value={name()}
                disabled={props.submitting}
                onInput={(event) => setName(event.currentTarget.value)}
              />
              <Show when={!nameValid() && name().length > 0}>
                <span class="oc-sim-add-hint">
                  Use between 1 and 64 characters.
                </span>
              </Show>
            </label>
          </Show>

          <Show when={copy().warning}>
            {(warning) => <div class="oc-sim-add-note">{warning()}</div>}
          </Show>

          <div class="oc-sim-add-actions">
            <button
              type="button"
              class="oc-sim-add-button"
              disabled={props.submitting}
              onClick={props.onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              class="oc-sim-add-button"
              data-primary={copy().destructive ? undefined : "true"}
              data-destructive={copy().destructive ? "true" : undefined}
              disabled={!ready() || props.submitting}
            >
              {props.submitting ? copy().busy : copy().action}
            </button>
          </div>
        </form>
      </div>
    </Show>
  )
}
