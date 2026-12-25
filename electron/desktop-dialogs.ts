import type { PortConflict } from "./server-port";

/**
 * Native dialog wording and choice logic for the desktop shell, kept free of
 * Electron imports so it can be tested on its own.
 */

/** The fields of an Electron `BluetoothDevice` the chooser reads. */
export interface BluetoothDeviceLike {
  deviceId: string;
  deviceName?: string;
}

/** Button labels for the Bluetooth chooser, one per device. */
export function bluetoothChoiceLabels(devices: readonly BluetoothDeviceLike[]): string[] {
  return devices.map((device) => device.deviceName?.trim() || device.deviceId || "Unknown Bluetooth device");
}

/** Shows the device list and returns the chosen index, or -1 for Cancel. */
export type BluetoothChoicePrompt = (labels: string[]) => Promise<number>;

export interface BluetoothChooserOptions {
  /** Time to collect devices after the scan starts before asking. */
  settleMs?: number;
  /** Give up with Cancel when nothing was found within this time. */
  giveUpMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

/**
 * Handles Electron's `select-bluetooth-device`, which fires again every time
 * the scan finds another device. Without a handler Electron picks the first
 * device that answers. This collects devices for `settleMs`, then asks the
 * operator once; the request is cancelled when nothing is found by `giveUpMs`
 * or the operator presses Cancel.
 */
export function createBluetoothChooser(prompt: BluetoothChoicePrompt, options: BluetoothChooserOptions = {}) {
  const settleMs = options.settleMs ?? 2000;
  const giveUpMs = options.giveUpMs ?? 15000;
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));

  let pending: {
    devices: BluetoothDeviceLike[];
    callback: (deviceId: string) => void;
    waitedMs: number;
  } | null = null;

  const decide = async () => {
    const request = pending;
    if (!request) return;
    if (request.devices.length === 0) {
      if (request.waitedMs >= giveUpMs) {
        pending = null;
        request.callback("");
        return;
      }
      request.waitedMs += settleMs;
      setTimer(() => void decide(), settleMs);
      return;
    }
    // The list on screen; later scan results do not change it.
    const shown = request.devices;
    // The box can fail to open when its window closes: that is a Cancel.
    const index = await prompt(bluetoothChoiceLabels(shown)).catch(() => -1);
    pending = null;
    request.callback(shown[index]?.deviceId ?? "");
  };

  return (devices: readonly BluetoothDeviceLike[], callback: (deviceId: string) => void) => {
    if (pending) {
      pending.devices = [...devices];
      pending.callback = callback;
      return;
    }
    pending = { devices: [...devices], callback, waitedMs: settleMs };
    setTimer(() => void decide(), settleMs);
  };
}

/** Chromium's code for a load the app itself replaced or stopped. */
const ERR_ABORTED = -3;

/** Whether a `did-fail-load` should put the failure dialog in front of the operator. */
export function shouldReportLoadFailure(errorCode: number, isMainFrame: boolean): boolean {
  return isMainFrame && errorCode !== ERR_ABORTED;
}

/** The message box shown when the app page fails to load. Button 0 retries, 1 quits. */
export function loadFailureDialog(errorDescription: string) {
  return {
    type: "error" as const,
    title: "ADOS Mission Control",
    message: "ADOS Mission Control could not load its window.",
    detail: `The app page did not load (${errorDescription || "unknown error"}). Retry to load it again, or quit and restart the app.`,
    buttons: ["Retry", "Quit"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  };
}

const PORT_CONFLICT_TEXT: Record<PortConflict, { message: (port: number) => string; action: string }> = {
  "this-app": {
    message: (port) => `Another copy of ADOS Mission Control is already using port ${port}.`,
    action:
      "Use the copy that is open, or quit it and press Retry. It can be another window of the app or a server started for the browser.",
  },
  "other-program": {
    message: (port) => `Another program is using port ${port}.`,
    action: "Quit that program and press Retry.",
  },
  denied: {
    message: (port) => `The operating system does not let ADOS Mission Control use port ${port}.`,
    action: "Another program or a system setting has reserved it. Release the port and press Retry.",
  },
};

/** The box shown when the app's port cannot be used. Button 0 retries, 1 quits. */
export function portConflictDialog(port: number, conflict: PortConflict) {
  const text = PORT_CONFLICT_TEXT[conflict];
  return {
    type: "warning" as const,
    title: "ADOS Mission Control",
    message: text.message(port),
    detail: `Your nodes, missions, logs and signing keys are stored for port ${port}, so the app does not start on another one.\n\n${text.action}`,
    buttons: ["Retry", "Quit"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  };
}

/** Told to the operator after the window's page crashed and was loaded again. */
export const RENDERER_RELOADED = {
  title: "ADOS Mission Control reloaded",
  body: "The app window stopped working and was loaded again. Links opened by this window were closed: check that every vehicle is connected.",
};

/** Title and body of the box shown when startup fails. The stack goes to the log, not the box. */
export function startupFailureBox(reason: string, logFile: string | null) {
  const where = logFile
    ? `The details are in the log file:\n${logFile}`
    : "The details could not be written to a log file.";
  return {
    title: "ADOS Mission Control could not start",
    content: `The app's built-in server did not start (${reason}).\n\n${where}\n\nInclude that file when you report this.`,
  };
}
