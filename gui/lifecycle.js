// Device lifecycle dialog copy, ported from the old GUI's
// device-lifecycle-dialog.tsx so the copy stays testable without Solid.

/**
 * @typedef {"rename" | "erase" | "delete" | "rename_avd" | "wipe_avd" | "delete_avd"} DeviceLifecycleMode
 * @typedef {{ title: string, description: string, warning?: string, action: string, busy: string, destructive: boolean }} DeviceLifecycleCopy
 */

/**
 * @param {DeviceLifecycleMode} mode
 * @param {string} deviceName
 * @returns {DeviceLifecycleCopy}
 */
function lifecycleDialogCopy(mode, deviceName) {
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
      warning: "If it is running, it will be shut down first. You can’t undo this.",
      action: "Wipe data",
      busy: "Wiping…",
      destructive: true,
    }
  }
  if (mode === "delete_avd") {
    return {
      title: "Delete Android emulator",
      description: `This removes the AVD ${deviceName} and everything on it from this Mac.`,
      warning: "If it is running, it will be shut down first. You can’t undo this.",
      action: "Delete AVD",
      busy: "Deleting…",
      destructive: true,
    }
  }
  return {
    title: "Delete simulator",
    description: `This removes ${deviceName} and everything on it from this Mac.`,
    warning: "If it is running, it will be shut down first. You can’t undo this.",
    action: "Delete",
    busy: "Deleting…",
    destructive: true,
  }
}

/** @type {Record<DeviceLifecycleMode, string>} */
const LIFECYCLE_SUCCESS_TITLES = {
  rename: "Simulator renamed",
  rename_avd: "Android emulator renamed",
  erase: "Simulator erased",
  delete: "Simulator deleted",
  wipe_avd: "Android emulator wiped",
  delete_avd: "Android emulator deleted",
}

/** @param {DeviceLifecycleMode} mode */
function isRenamingMode(mode) {
  return mode === "rename" || mode === "rename_avd"
}

module.exports = {
  LIFECYCLE_SUCCESS_TITLES,
  isRenamingMode,
  lifecycleDialogCopy,
}
