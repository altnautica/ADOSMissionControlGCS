/**
 * Transmits the sticks to the selected aircraft, at the rate the route
 * declares.
 *
 * With an agent-connected drone in `ados` control mode the sticks go to the
 * drone's pilot (`pilot.v1` input frames at 50 Hz, radial deadzone only: the
 * pilot applies the expo). Otherwise, for `fc_manual` or a direct-serial
 * flight controller, they go out as an RC override, only while every
 * condition in {@link manualControlAllowed} holds. Only a flying surface
 * starts this.
 *
 * The sticks themselves are read by `gamepad-poller`, whose lifecycle is
 * deliberately separate.
 */

import { refusalText } from "@/lib/hud/refusal";
import { useInputStore } from "@/stores/input-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { manualControlAllowed, manualControlPeriodMs } from "./manual-control-gate";
import { manualControlButtonMask } from "./gamepad-axes";
import { holdManualOverride, releaseManualOverride } from "./manual-override";
import { usePadStatusStore } from "./pad-status";
import {
  PAD_STALE_MS,
  PILOT_INPUT_PERIOD_MS,
  sendPilotInput,
  pilotStreamBlock,
  sendPilotRelease,
  sticksRouteToFc,
  sticksRouteToPilot,
} from "./pilot-stream";

/** The pilot-route sticks of the last gamepad read, written by the poller. */
export const pilotSample: {
  /** [roll, pitch, thr, yaw], radial deadzone applied. */
  axes: [number, number, number, number];
  /** Whether the read came from a usable pad. */
  usable: boolean;
} = { axes: [0, 0, 0, 0], usable: false };

/**
 * How often the stream re-checks itself while it is not transmitting.
 *
 * Not a transmit rate — nothing goes on the wire on these ticks. It is only
 * how quickly the stream notices that the aircraft armed, the mode changed, or
 * a link that declares a rate was selected.
 */
const GATE_RECHECK_MS = 20;

/**
 * Age at which the last gamepad sample stops counting as live.
 *
 * ~3 display frames at 60 Hz, well under ArduPilot's 3.0 s
 * `RC_OVERRIDE_TIME`, so the aircraft sees a real override dropout rather
 * than a frozen stick position the moment the reader stops.
 */
const STALE_AXES_MS = 50;

let manualControlTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Stop transmitting while the document is hidden.
 *
 * `requestAnimationFrame` stops in a hidden tab but `setTimeout` does not, so
 * without this the transmit chain outlives the reader. The sample-age gate in
 * {@link manualControlTick} already refuses the stale frame; this stops the
 * chain outright so nothing is even attempted.
 */
function onVisibilityChange(): void {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    // Pause only the timer: the operator's request to stream still stands.
    // A hidden tab releases the sticks on whichever route holds them.
    sendPilotRelease();
    releaseManualOverride();
    if (manualControlTimer !== null) {
      clearTimeout(manualControlTimer);
      manualControlTimer = null;
    }
  } else if (manualControlRequested) {
    scheduleManualControl();
  }
}

/** Whether a caller asked for the stream and has not stopped it. */
let manualControlRequested = false;

function scheduleManualControl(): void {
  if (manualControlTimer) return;
  let failing = false;
  const run = () => {
    let wait = GATE_RECHECK_MS;
    try {
      wait = manualControlTick();
      failing = false;
    } catch (err) {
      // One refused send must not end the stream. Logged once per run of
      // failures: this pass repeats fifty times a second.
      if (!failing) console.error("[gamepad] stick frame failed", err);
      failing = true;
    }
    // A tick that stopped the stream must not schedule another pass.
    if (manualControlTimer === null) return;
    manualControlTimer = setTimeout(run, wait);
  };
  manualControlTimer = setTimeout(run, 0);
}

/**
 * The pilot-route pass: stream the sticks to the drone's pilot at 50 Hz, or
 * release them when the pad is gone, unusable or stale (the shared stop rules).
 * Returns the wait before the next pass.
 */
function pilotTick(now: number): number {
  const input = useInputStore.getState();
  // Liveness is the poll's own sample time while the pad is present: Chrome
  // on Linux advances `Gamepad.timestamp` only when a value changes, so a
  // stick held still (centred or pinned) has a frozen timestamp and is not
  // a lost pad. A hidden tab stops the poll, which ages the sample.
  const sampleStale = input.axesAt === null || now - input.axesAt > PAD_STALE_MS;
  if (input.activeController !== "gamepad" || !pilotSample.usable || sampleStale) {
    sendPilotRelease();
    return GATE_RECHECK_MS;
  }
  // While an on-screen control has the sticks the deflection is aiming:
  // roll, pitch and throttle go out centred, which the pilot holds.
  const [roll, pitch, thr, yaw] = pilotSample.axes;
  const axes: [number, number, number, number] = input.sticksCaptured
    ? [0, 0, 0, yaw]
    : [roll, pitch, thr, yaw];
  sendPilotInput(axes, manualControlButtonMask(input.buttons));
  return PILOT_INPUT_PERIOD_MS;
}

/**
 * One pass of the manual-control stream. Returns how long to wait before the
 * next pass. Exported for tests; the stream schedules it.
 */
export function manualControlTick(): number {
  const selectedId = useDroneManager.getState().selectedDroneId;
  if (sticksRouteToPilot(selectedId)) {
    releaseManualOverride();
    setLinkBlock(null);
    return pilotTick(Date.now());
  }
  // Leaving the pilot route (mode change, stream closed) ends its session.
  sendPilotRelease();
  const period = overrideTick(selectedId);
  if (period !== null) return period;
  releaseManualOverride();
  return GATE_RECHECK_MS;
}

/** Republish why this drone's link refuses the sticks, or null. */
function setLinkBlock(reason: string | null): void {
  const input = useInputStore.getState();
  if (input.manualControlLinkBlock !== reason) input.setManualControlLinkBlock(reason);
}

/**
 * The flight-controller pass: one stick frame as an RC override. Returns the
 * wait before the next one, or null when nothing may be sent now.
 */
function overrideTick(selectedId: string | null): number | null {
  // A drone its ground station cannot name for certain gets no sticks at all.
  const blocked = pilotStreamBlock(selectedId);
  if (blocked !== null) {
    setLinkBlock(refusalText(blocked));
    return null;
  }
  // An agent-connected drone takes RC overrides only in `fc_manual`.
  if (!sticksRouteToFc(selectedId)) return null;
  const protocol = useDroneManager.getState().getSelectedProtocol();
  const input = useInputStore.getState();
  const { axes, axesAt, buttons, activeController, manualControlEnabled } = input;
  const { armState, flightMode } = useDroneStore.getState();

  // Republish the link's own refusal whether or not the gate would let a frame
  // through, so an operator who has not armed yet still learns that arming
  // will not help.
  const linkBlock = protocol?.getManualControlBlockedReason?.() ?? null;
  setLinkBlock(linkBlock);

  const allowed = manualControlAllowed({
    enabled: manualControlEnabled,
    controller: activeController,
    connected: protocol?.isConnected === true,
    armState,
    flightMode,
  });
  if (!allowed || !protocol) return null;
  // A pad whose axis order is unknown (non-standard layout) never flies.
  if (activeController === "gamepad" && usePadStatusStore.getState().needsCalibration) return null;

  // SAMPLE LIVENESS. The sticks come from a `requestAnimationFrame` loop and
  // this tick is an independent `setTimeout` chain, so the two can diverge:
  // backgrounding the window pauses RAF entirely while Chrome keeps firing
  // hidden-tab timers at ~1 Hz — still inside ArduPilot's 3.0 s
  // `RC_OVERRIDE_TIME`, so the last stick snapshot was re-sent to an armed
  // aircraft indefinitely and the vehicle never saw a dropout. A gamepad
  // unplugged in that window was never noticed either. The gate's own doc
  // claims every condition it depends on is checked every frame; this is the
  // one that was missing.
  if (axesAt === null) return null;
  const sampleAge = Date.now() - axesAt;
  // A short gap is one slow frame: skip this send, but do not hand the sticks
  // back and take them again. Past PAD_STALE_MS the reader is gone.
  if (sampleAge > STALE_AXES_MS) return sampleAge > PAD_STALE_MS ? null : GATE_RECHECK_MS;

  const period = manualControlPeriodMs(protocol.getCapabilities().manualControlHz);
  if (period === null) return null;

  // While an on-screen control has the sticks (the skill radial is open), the
  // stick deflection is aiming, not flying: roll and pitch go out centred and
  // throttle holds where it was when the capture began. In TX mode 1 the right
  // stick carries throttle, so passing it through would climb or sink the
  // aircraft while the operator picks a wedge.
  const [liveRoll, livePitch, liveThrottle, yaw] = axes;
  const captured = input.sticksCaptured;
  const roll = captured ? 0 : liveRoll;
  const pitch = captured ? 0 : livePitch;
  const throttleAxis = captured ? input.capturedThrottle : liveThrottle;

  // Convert boolean[] to bitmask. Buttons the cockpit owns (radial, stream
  // cycling, quick settings, exit) drive the GCS, not the aircraft, so they
  // never reach the autopilot as RC buttons.
  const bitmask = manualControlButtonMask(buttons);

  // The throttle axis is bipolar (-1 stick down, +1 stick up) while the
  // protocol takes throttle as 0..1 with 0 at idle, so it is remapped here
  // rather than sharing the stick scale.
  holdManualOverride(protocol);
  protocol.sendManualControl(roll, pitch, (throttleAxis + 1) / 2, yaw, bitmask);
  return period;
}

/**
 * Start transmitting the sticks to the selected drone as an RC override, at
 * the cadence that drone's link declares.
 *
 * Every pass re-checks the gate, so the stream stops the moment the aircraft
 * disarms, the mode changes to one the autopilot is flying, the controller
 * drops, or the operator revokes the opt-in. Nothing is sent until all of
 * those hold.
 *
 * The cadence is re-read every pass rather than fixed at start, because the
 * selected drone can change under a running stream and a Betaflight link's
 * rate is not an ArduPilot link's.
 */
export function startManualControlStream(): void {
  if (manualControlRequested) return;
  manualControlRequested = true;

  // Hidden-tab guard: RAF (the stick reader) stops, `setTimeout` (this
  // chain) does not. The listener lives as long as the request, so the
  // stream pauses while hidden and resumes when the tab is visible again.
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (document.hidden) return;
  }
  scheduleManualControl();
}

/** Stop transmitting sticks. Leaves gamepad reading running. */
export function stopManualControlStream(): void {
  manualControlRequested = false;
  sendPilotRelease();
  releaseManualOverride();
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", onVisibilityChange);
  }
  if (manualControlTimer === null) return;
  clearTimeout(manualControlTimer);
  manualControlTimer = null;
}
