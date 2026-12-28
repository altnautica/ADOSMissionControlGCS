/**
 * Gamepad polling for Altnautica Command GCS.
 *
 * Reading a pad and transmitting its sticks are two independent lifecycles,
 * deliberately kept apart:
 *
 * - `acquireGamepadPolling` reads `navigator.getGamepads()` at display rate,
 *   applies calibration, deadzone, and expo, and publishes axes and buttons to
 *   the input store. It transmits nothing. Any surface that needs to see a
 *   button press — binding capture, a calibration wizard — wants this one.
 *   It is reference counted: the loop runs while any surface holds it.
 * - `startManualControlStream` (`manual-control-stream`) transmits those
 *   sticks to the aircraft. Only a flying surface starts this.
 *
 * A pad must report the standard layout. A pad that does not is used only
 * through a calibration made in the calibration wizard; until then it is
 * read but never streamed, and `usePadStatusStore` says why.
 * They were one function, which meant opening a keybinding panel opened an RC
 * override on the connected aircraft.
 */

import { useInputStore } from "@/stores/input-store";
import {
  applyCal,
  applyDeadzone,
  applyExpo,
  buttonsToArray,
  getMappingForMode,
  pilotAxes,
} from "./gamepad-axes";
import { pilotSample, stopManualControlStream } from "./manual-control-stream";
import { patchPadStatus } from "./pad-status";
import { isRcPad, readRcPad } from "./rc-pad";
import { sendPilotRelease } from "./pilot-stream";

let pollAnimFrame: number | null = null;
let activeGamepadIndex: number | null = null;

/** Surfaces currently holding the polling loop. */
let pollHolders = 0;

/**
 * Hold the gamepad reading loop. The loop starts with the first holder and
 * stops when the last releases, so a settings panel closing never stops the
 * cockpit's reader. Transmits nothing — call `startManualControlStream`
 * as well to fly with it. Returns an idempotent release.
 */
export function acquireGamepadPolling(): () => void {
  pollHolders += 1;
  installPadListeners();
  startPolling();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    pollHolders -= 1;
    if (pollHolders === 0) stopPolling();
  };
}

function startPolling(): void {
  if (pollAnimFrame !== null) return; // Already running

  /**
   * One gamepad read. Wrapped by `pollSafely` below, which ALWAYS reschedules.
   *
   * A throw in here used to kill the loop permanently — and because
   * `activeController` stayed `"gamepad"`, the manual-control gate kept
   * passing and the transmit chain kept re-sending the last stick snapshot to
   * an armed aircraft. The known trigger was a corrupt persisted calibration
   * (`calibration.center[0]` on a non-array), which `input-store` now rejects
   * at read time; this is the belt-and-braces half.
   */
  function poll() {
    const gamepads = navigator.getGamepads();
    let gp: Gamepad | null = null;

    // Find active gamepad
    if (activeGamepadIndex !== null && gamepads[activeGamepadIndex]) {
      gp = gamepads[activeGamepadIndex];
    } else {
      // Scan for any connected gamepad
      for (let i = 0; i < gamepads.length; i++) {
        if (gamepads[i]) {
          gp = gamepads[i];
          activeGamepadIndex = i;
          break;
        }
      }
    }

    const inputStore = useInputStore.getState();

    if (!gp) {
      // Losing the pad revokes the stick-control opt-in. A pad that comes
      // back must not silently resume an RC override on an armed aircraft.
      if (inputStore.activeController === "gamepad") inputStore.resetInput();
      activeGamepadIndex = null;
      pilotSample.usable = false;
      pilotSample.axes = [0, 0, 0, 0];
      patchPadStatus({ connected: false, usable: false, needsCalibration: false, name: null, rc: false });
      return;
    }

    // Set controller type
    if (inputStore.activeController !== "gamepad") {
      inputStore.setController("gamepad");
    }

    const { deadzone, expo, calibrations, txMode } = inputStore;
    const mapping = getMappingForMode(txMode);

    // Calibration belongs to this pad's physical axes, so it is applied before
    // the TX-mode mapping picks which axis is which stick function.
    const padAxes = Array.from(gp.axes);
    const cal = calibrations[gp.id];
    // A non-standard layout's axis order is unknown (a calibration records
    // centre and travel, not which axis is which stick), so such a pad is
    // shown but never streamed.
    if (isRcPad(gp.id)) {
      const { channels, axes } = readRcPad(gp, inputStore.rc);
      pilotSample.axes = axes;
      pilotSample.usable = true;
      patchPadStatus({ connected: true, seen: true, name: gp.id, usable: true, needsCalibration: false, rc: true });
      inputStore.publishGamepadFrame({ gamepadId: gp.id, padAxes, axes, rawAxes: axes, rightStick: [0, 0], buttons: [], triggers: [0, 0], live: gp.connected !== false, rcChannels: channels });
      return;
    }
    const standard = gp.mapping === "standard";
    pilotSample.usable = standard;
    patchPadStatus({ connected: true, seen: true, name: gp.id, usable: standard, needsCalibration: !standard, rc: false });
    const physical = (i: number): number => {
      const v = padAxes[i] ?? 0;
      return cal && i < cal.center.length
        ? applyCal(v, cal.center[i], cal.min[i], cal.max[i])
        : v;
    };

    // Uncalibrated mapped values, for the raw readouts.
    const rawAxes: [number, number, number, number] = [
      padAxes[mapping.rollAxis] ?? 0,
      -(padAxes[mapping.pitchAxis] ?? 0), // Invert Y
      -(padAxes[mapping.throttleAxis] ?? 0), // Invert Y: up = positive
      padAxes[mapping.yawAxis] ?? 0,
    ];
    const rawRoll = physical(mapping.rollAxis);
    const rawPitch = -physical(mapping.pitchAxis);
    const rawThrottle = -physical(mapping.throttleAxis);
    const rawYaw = physical(mapping.yawAxis);

    // Pilot route: radial deadzone per physical stick, then the stick mode.
    pilotSample.axes = pilotAxes({ roll: rawRoll, pitch: rawPitch, thr: rawThrottle, yaw: rawYaw }, deadzone, txMode);

    // Apply deadzone + expo
    const axes: [number, number, number, number] = [
      applyExpo(applyDeadzone(rawRoll, deadzone), expo),
      applyExpo(applyDeadzone(rawPitch, deadzone), expo),
      applyExpo(applyDeadzone(rawThrottle, deadzone), expo),
      applyExpo(applyDeadzone(rawYaw, deadzone), expo),
    ];

    // One store update per frame: three separate writes re-rendered every
    // subscriber three times at display rate.
    inputStore.publishGamepadFrame({
      gamepadId: gp.id,
      padAxes,
      axes,
      rawAxes,
      // The physical right stick, independent of the TX-mode mapping, for
      // on-screen aiming. Y is inverted so up is positive.
      rightStick: [gp.axes[2] ?? 0, -(gp.axes[3] ?? 0)],
      buttons: buttonsToArray(gp.buttons),
      triggers: [gp.buttons[6]?.value ?? 0, gp.buttons[7]?.value ?? 0],
      // A present, connected pad is live. Its timestamp is not used: Chrome on
      // Linux advances it only when a value changes, so a stick held still
      // (centred or pinned) would read as a lost pad.
      live: gp.connected !== false,
      rcChannels: null,
    });
  }

  function pollSafely() {
    try {
      poll();
    } catch (err) {
      // Never let a read failure stop the loop: a dead reader with a live
      // transmit chain is a frozen stick position on an armed aircraft.
      console.error("[gamepad] poll failed", err);
    }
    pollAnimFrame = requestAnimationFrame(pollSafely);
  }

  pollAnimFrame = requestAnimationFrame(pollSafely);
}

let padListenersInstalled = false;

/** `gamepadconnected` / `gamepaddisconnected` drive the pad status. A pad
 * that disconnects releases the pilot sticks at once, without waiting for
 * the next read. */
function installPadListeners(): void {
  if (padListenersInstalled || typeof window === "undefined") return;
  padListenersInstalled = true;
  window.addEventListener("gamepadconnected", (e) => {
    const gp = (e as GamepadEvent).gamepad;
    patchPadStatus({ connected: true, seen: true, name: gp.id });
  });
  window.addEventListener("gamepaddisconnected", () => {
    pilotSample.usable = false;
    pilotSample.axes = [0, 0, 0, 0];
    sendPilotRelease();
    patchPadStatus({ connected: false, usable: false, needsCalibration: false, name: null });
  });
}

/**
 * Stop reading the gamepad. Also stops the manual-control stream: once the
 * axes stop updating the last frame is stale, and a stale stick frame is not
 * something to keep transmitting.
 */
function stopPolling(): void {
  if (pollAnimFrame !== null) {
    cancelAnimationFrame(pollAnimFrame);
    pollAnimFrame = null;
  }
  stopManualControlStream();
  activeGamepadIndex = null;

  const inputStore = useInputStore.getState();
  if (inputStore.activeController === "gamepad") {
    inputStore.resetInput();
  }
}

/** Check if the Gamepad API is available. */
export function isGamepadSupported(): boolean {
  return typeof navigator !== "undefined" && "getGamepads" in navigator;
}

/** Get the name of the currently connected gamepad, or null. */
export function getActiveGamepadName(): string | null {
  if (activeGamepadIndex === null) return null;
  const gp = navigator.getGamepads()[activeGamepadIndex];
  return gp?.id ?? null;
}

/** Check if polling is active. */
export function isPolling(): boolean {
  return pollAnimFrame !== null;
}
