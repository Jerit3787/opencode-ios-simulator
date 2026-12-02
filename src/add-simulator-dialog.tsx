import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  untrack,
} from "solid-js"
import {
  androidSelectionDefaults,
  creationChoicesStatus,
  defaultAndroidName,
  defaultIosName,
  deviceTypesForRuntime,
  iosSelectionDefaults,
  isAndroidCreationReady,
  isCreationNameValid,
  isIosCreationReady,
  systemImageLabel,
  type CreateDeviceInput,
  type DeviceCreationOptions,
} from "./creation"
import { modalKeyAction, nextFocusIndex } from "./focus"

export type AddSimulatorDialogProps = {
  open: boolean
  platform: "ios" | "android"
  choices?: DeviceCreationOptions
  existingNames: readonly string[]
  loading: boolean
  submitting: boolean
  error?: string
  onClose: () => void
  onPlatformChange: (platform: "ios" | "android") => void
  onCreate: (input: CreateDeviceInput) => void
  onOpenSimulatorApp: () => void
}

export function AddSimulatorDialog(props: AddSimulatorDialogProps) {
  const [name, setName] = createSignal("")
  const [runtimeId, setRuntimeId] = createSignal("")
  const [deviceTypeId, setDeviceTypeId] = createSignal("")
  const [image, setImage] = createSignal("")
  const [deviceId, setDeviceId] = createSignal("")
  const [nameTouched, setNameTouched] = createSignal(false)
  let nameInput: HTMLInputElement | undefined
  let dialogElement: HTMLDivElement | undefined

  createEffect(
    on(
      () => [props.open, props.platform, props.choices] as const,
      () => {
        if (!props.open) return
        const choices = props.choices
        if (!choices) return
        setNameTouched(false)
        if (props.platform === "ios") {
          const defaults = iosSelectionDefaults(choices.ios)
          setRuntimeId(defaults?.runtimeId ?? "")
          setDeviceTypeId(defaults?.deviceTypeId ?? "")
          setName(defaults?.name ?? "")
        } else {
          const defaults = androidSelectionDefaults(
            choices.android.images,
            choices.android.devices,
            untrack(() => props.existingNames),
          )
          setImage(defaults?.image ?? "")
          setDeviceId(defaults?.deviceId ?? "")
          setName(defaults?.name ?? "")
        }
      },
    ),
  )

  createEffect(() => {
    if (!props.open) return
    queueMicrotask(() => (nameInput ?? dialogElement)?.focus())
  })

  const chosenRuntime = createMemo(() =>
    props.choices?.ios.find((runtime) => runtime.id === runtimeId()),
  )
  const deviceTypes = createMemo(() => chosenRuntime()?.deviceTypes ?? [])
  const nameValid = createMemo(() => isCreationNameValid(name()))
  const ready = createMemo(
    () =>
      nameValid() &&
      (props.platform === "ios"
        ? isIosCreationReady(
            props.choices?.ios ?? [],
            runtimeId(),
            deviceTypeId(),
          )
        : isAndroidCreationReady(
            props.choices?.android.images ?? [],
            props.choices?.android.devices ?? [],
            image(),
            deviceId(),
          )),
  )
  const status = createMemo(() =>
    creationChoicesStatus(props.loading, props.choices, props.platform),
  )

  createEffect(() => {
    if (!props.open) return
    const current = status()
    if (current === "form" || current === "loading") return
    queueMicrotask(() => dialogElement?.focus())
  })

  // OpenCode binds Escape to session.interrupt globally. A modal must consume
  // it in the capture phase, or closing Add also stops the agent's run.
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

  const noAndroidDevices = createMemo(
    () =>
      !props.loading &&
      props.choices !== undefined &&
      props.choices.android.devices.length === 0,
  )

  function chooseRuntime(next: string): void {
    setRuntimeId(next)
    const first = deviceTypesForRuntime(next, props.choices?.ios ?? [])[0]
    setDeviceTypeId(first?.id ?? "")
    if (!nameTouched()) {
      setName(
        first?.name ??
          defaultIosName(props.choices?.ios ?? [], next, ""),
      )
    }
  }

  function chooseDeviceType(next: string): void {
    setDeviceTypeId(next)
    if (!nameTouched()) {
      setName(
        deviceTypes().find((deviceType) => deviceType.id === next)?.name ?? "",
      )
    }
  }

  function chooseAndroidDevice(next: string): void {
    setDeviceId(next)
    if (!nameTouched()) {
      const device = props.choices?.android.devices.find(
        (entry) => entry.id === next,
      )
      setName(device ? defaultAndroidName(device, props.existingNames) : "")
    }
  }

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
    if (!ready() || props.loading || props.submitting) return
    const trimmed = name().trim()
    if (props.platform === "ios") {
      props.onCreate({
        platform: "ios",
        name: trimmed,
        runtimeId: runtimeId(),
        deviceTypeId: deviceTypeId(),
      })
      return
    }
    props.onCreate({
      platform: "android",
      name: trimmed,
      image: image(),
      deviceId: deviceId(),
    })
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
        aria-labelledby="oc-sim-add-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div class="oc-sim-add-head">
          <span class="oc-sim-add-title" id="oc-sim-add-title">
            Add simulator
          </span>
          <div class="oc-sim-add-tabs">
            <button
              type="button"
              class="oc-sim-add-tab"
              data-active={props.platform === "ios" ? "true" : "false"}
              disabled={props.submitting}
              onClick={() => props.onPlatformChange("ios")}
            >
              iOS
            </button>
            <button
              type="button"
              class="oc-sim-add-tab"
              data-active={props.platform === "android" ? "true" : "false"}
              disabled={props.submitting}
              onClick={() => props.onPlatformChange("android")}
            >
              Android
            </button>
          </div>
        </div>

        <Show when={props.loading}>
          <div class="oc-sim-add-note">Loading simulator choices…</div>
        </Show>

        <Show when={props.error}>
          <div class="oc-sim-add-error">{props.error}</div>
        </Show>

        <Show
          when={props.platform === "ios"}
          fallback={
            <>
              <Show when={props.choices?.android.error}>
                {(message) => <div class="oc-sim-add-error">{message()}</div>}
              </Show>
              <Show
                when={status() === "form" || status() === "loading"}
                fallback={
                  <>
                    <Show when={status() === "empty"}>
                      <div class="oc-sim-add-note">
                        No Android system images installed. Run:
                        <code>
                          sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"
                        </code>
                        Then reopen this dialog.
                      </div>
                    </Show>
                    <div class="oc-sim-add-actions">
                      <button
                        type="button"
                        class="oc-sim-add-button"
                        onClick={props.onClose}
                      >
                        Close
                      </button>
                    </div>
                  </>
                }
              >
                <form onSubmit={submit} class="oc-sim-add-form">
                  <label class="oc-sim-add-field">
                    <span class="oc-sim-add-label">Name</span>
                    <input
                      ref={nameInput}
                      class="oc-sim-add-input"
                      value={name()}
                      disabled={props.submitting}
                      onInput={(event) => {
                        setName(event.currentTarget.value)
                        setNameTouched(true)
                      }}
                    />
                    <Show when={!nameValid() && nameTouched()}>
                      <span class="oc-sim-add-hint">
                        Use between 1 and 64 characters.
                      </span>
                    </Show>
                  </label>
                  <label class="oc-sim-add-field">
                    <span class="oc-sim-add-label">Device</span>
                    <select
                      class="oc-sim-add-select"
                      value={deviceId()}
                      disabled={props.submitting || noAndroidDevices()}
                      onChange={(event) =>
                        chooseAndroidDevice(event.currentTarget.value)
                      }
                    >
                      <For each={props.choices?.android.devices ?? []}>
                        {(device) => (
                          <option
                            value={device.id}
                            selected={device.id === deviceId()}
                          >
                            {device.name}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                  <Show when={noAndroidDevices()}>
                    <div class="oc-sim-add-note">
                      No Android device profiles were found. Reinstall the
                      Android command-line tools, then reopen this dialog.
                    </div>
                  </Show>
                  <label class="oc-sim-add-field">
                    <span class="oc-sim-add-label">System image</span>
                    <select
                      class="oc-sim-add-select"
                      value={image()}
                      title={image()}
                      disabled={props.submitting}
                      onChange={(event) =>
                        setImage(event.currentTarget.value)
                      }
                    >
                      <For each={props.choices?.android.images ?? []}>
                        {(entry) => (
                          <option
                            value={entry}
                            title={entry}
                            selected={entry === image()}
                          >
                            {systemImageLabel(entry)}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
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
                      data-primary="true"
                      disabled={!ready() || props.loading || props.submitting}
                    >
                      {props.submitting ? "Adding…" : "Add"}
                    </button>
                  </div>
                </form>
              </Show>
            </>
          }
        >
          <Show when={props.choices?.iosError}>
            {(message) => <div class="oc-sim-add-error">{message()}</div>}
          </Show>
          <Show
            when={status() === "form" || status() === "loading"}
            fallback={
              <>
                <Show when={status() === "empty"}>
                  <div class="oc-sim-add-note">
                    No available iOS runtime. Install one in Xcode, then reopen
                    this dialog.
                  </div>
                </Show>
                <div class="oc-sim-add-actions">
                  <button
                    type="button"
                    class="oc-sim-add-button"
                    onClick={props.onClose}
                  >
                    Close
                  </button>
                  <Show when={status() === "empty"}>
                    <button
                      type="button"
                      class="oc-sim-add-button"
                      data-primary="true"
                      onClick={props.onOpenSimulatorApp}
                    >
                      Open Simulator app
                    </button>
                  </Show>
                </div>
              </>
            }
          >
            <form onSubmit={submit} class="oc-sim-add-form">
              <label class="oc-sim-add-field">
                <span class="oc-sim-add-label">Name</span>
                <input
                  ref={nameInput}
                  class="oc-sim-add-input"
                  value={name()}
                  disabled={props.submitting}
                  onInput={(event) => {
                    setName(event.currentTarget.value)
                    setNameTouched(true)
                  }}
                />
                <Show when={!nameValid() && nameTouched()}>
                  <span class="oc-sim-add-hint">
                    Use between 1 and 64 characters.
                  </span>
                </Show>
              </label>
              <label class="oc-sim-add-field">
                <span class="oc-sim-add-label">Device type</span>
                <select
                  class="oc-sim-add-select"
                  value={deviceTypeId()}
                  disabled={props.submitting || deviceTypes().length === 0}
                  onChange={(event) =>
                    chooseDeviceType(event.currentTarget.value)
                  }
                >
                  <For each={deviceTypes()}>
                    {(deviceType) => (
                      <option
                        value={deviceType.id}
                        selected={deviceType.id === deviceTypeId()}
                      >
                        {deviceType.name}
                      </option>
                    )}
                  </For>
                </select>
              </label>
              <label class="oc-sim-add-field">
                <span class="oc-sim-add-label">iOS version</span>
                <select
                  class="oc-sim-add-select"
                  value={runtimeId()}
                  disabled={props.submitting}
                  onChange={(event) =>
                    chooseRuntime(event.currentTarget.value)
                  }
                >
                  <For each={props.choices?.ios ?? []}>
                    {(runtime) => (
                      <option
                        value={runtime.id}
                        selected={runtime.id === runtimeId()}
                      >
                        {runtime.name}
                        {runtime.build ? ` (${runtime.build})` : ""}
                      </option>
                    )}
                  </For>
                </select>
              </label>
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
                  data-primary="true"
                  disabled={!ready() || props.loading || props.submitting}
                >
                  {props.submitting ? "Adding…" : "Add"}
                </button>
              </div>
            </form>
          </Show>
        </Show>
      </div>
    </Show>
  )
}
