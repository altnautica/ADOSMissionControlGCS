/**
 * @module mock/mock-fc-setup-steps
 * @description What each step of the demo flight-controller setup shows the
 * operator: its picture, inputs, actions and live values, shaped as the agent
 * sends them for the vehicle. The engine that runs the steps is
 * `mock-fc-setup-engine.ts`.
 */

import type { StepState } from "@/lib/fc-setup/types";
import { motorImage, numberInput, outputTests, type Json, type SetupVehicle } from "./mock-fc-setup-vehicle";

const ACCEL_POSES = ["level", "left", "right", "nose_down", "nose_up", "back"];
export const ACCEL_POSE_COUNT = ACCEL_POSES.length;
/** The demo FC has an RC receiver bound (the intro's `rc_present`). */
const DEMO_RC_PRESENT = true;

export function action(id: string, style = "primary", confirm = "none"): Json {
  return { id, label_key: `setup.action.${id}`, style, confirm };
}

export function baseStep(wizard: string, step: string, state: StepState = "pending"): Json {
  return {
    wizard,
    step,
    title_key: `setup.${step}.title`,
    body_key: `setup.${step}.body`,
    args: {},
    image: null,
    state,
    progress: null,
    live: {},
    actions: [],
    blockers: [],
    result: null,
  };
}

/** The picture of accelerometer pose `n` (from 0). */
export function accelImage(v: SetupVehicle, n: number): string {
  return `accel_${v.planePictures ? "plane_" : ""}${ACCEL_POSES[n]}`;
}

/** The frame values the flight controller has before the operator chooses. */
export function frameDefaults(v: SetupVehicle): Json {
  return Object.fromEntries(Object.entries(v.frame).map(([name, input]) => [name, input.value]));
}

/** What a step shows when it becomes current, over its texts. `frame` is the
 *  frame chosen so far. */
function screen(step: string, v: SetupVehicle, frame: Json, volts: number): Json {
  switch (step) {
    case "frame":
      return {
        image: motorImage(frame) ?? (frame.wing ? `surfaces_${frame.wing}` : null),
        args: { inputs: Object.fromEntries(Object.entries(v.frame).map(([name, input]) => [name, { ...input, value: frame[name] }])) },
        actions: [action("apply")],
      };
    case "accel":
      // PX4 sees each side itself; ArduPilot waits for "Next pose".
      return {
        image: accelImage(v, 0),
        progress: 0,
        live: { pose: 1 },
        ...(v.px4 ? { state: "running", actions: [action("cancel", "secondary")] } : { actions: [action("next_pose")] }),
      };
    case "level":
      return v.bodies.level === "plane"
        ? { image: "level_plane", args: { pitch_trim_deg: 0, deg: 3 }, actions: [action("start")] }
        : { image: accelImage(v, 0), actions: [action("start")] };
    case "compass":
      return {
        state: "running",
        image: v.planePictures ? "compass_rotate_plane" : "compass_rotate",
        progress: 0,
        live: { compass_pct: 0, attempt: 1 },
        actions: [action("cancel", "secondary")],
      };
    case "airspeed":
      return { image: "airspeed_cover", actions: [action("start")] };
    case "outputs": {
      const first = outputTests(v, frame)[0];
      return { image: first?.image ?? null, actions: [action("test", "primary", first?.kind === "motor" ? "hold_props_off" : "none")] };
    }
    case "battery":
      return {
        args: {
          inputs: {
            capacity_mah: numberInput("capacity_mah", v.battery.capacity, 100, 100000, 50, "mAh"),
            measured_v: numberInput("measured_v", volts, 0, 70, 0.01, "V"),
          },
        },
        actions: [action("apply")],
      };
    case "initial_params":
      return { args: initialParams(v, frame), actions: [action("apply")] };
    case "ados_profile":
      return {
        args: { params: v.profile.map(([name, value, have]) => ({ name, value, have })), reboots: v.profileReboots },
        actions: [action("apply")],
      };
    case "ados_intro": {
      // The engine leads with the no-RC choice when it saw no RC receiver.
      const noRc = v.noRc ? [action("use_ados_no_rc", DEMO_RC_PRESENT ? "secondary" : "primary")] : [];
      return {
        args: { fallback_mode: "fc_manual", rc_present: DEMO_RC_PRESENT },
        actions: [action("use_ados", DEMO_RC_PRESENT || !v.noRc ? "primary" : "secondary"), ...noRc, action("keep_fc", "secondary")],
      };
    }
    case "autotune":
      return { live: { wind_mps: 2.1, battery_pct: 92 }, actions: FLIGHT_ACTIONS };
    default:
      return { actions: v.air.includes(step) ? FLIGHT_ACTIONS : [action("start")] };
  }
}

/** A step that flies: held to start, never tapped. */
const FLIGHT_ACTIONS = [action("start", "primary", "hold"), action("abort", "danger", "hold")];

/** The starting tune: the battery chemistry for lift motors, the airspeeds
 *  and cruise throttle for a wing. */
function initialParams(v: SetupVehicle, frame: Json): Json {
  const lift = frame.prop_in !== undefined;
  return {
    inputs: {
      ...(lift && { chemistry: { kind: "enum", value: "lipo", options: ["lipo", "lihv", "liion"], label_key: "setup.input.chemistry" } }),
      ...(v.planePictures && {
        airspeed_min: numberInput("airspeed_min", 12, 5, 50, 0.5, "m/s"),
        airspeed_max: numberInput("airspeed_max", 30, 8, 80, 0.5, "m/s"),
        airspeed_cruise: numberInput("airspeed_cruise", 18, 6, 70, 0.5, "m/s"),
        trim_throttle: numberInput("trim_throttle", 45, 10, 90, 1, "%"),
      }),
    },
    ...(lift && { prop_in: frame.prop_in, cells: frame.cells }),
  };
}

/** Put step record `s` into its operator-facing state when it becomes current.
 *  `volts` is the pack voltage the flight controller reports. */
export function enterStep(s: Json, v: SetupVehicle, frame: Json, volts: number): void {
  const step = s.step as string;
  const variant = v.bodies[step];
  Object.assign(
    s,
    baseStep(s.wizard as string, step, "waiting_user"),
    variant && { body_key: `setup.${step}.body.${variant}` },
    screen(step, v, frame, volts),
  );
}
