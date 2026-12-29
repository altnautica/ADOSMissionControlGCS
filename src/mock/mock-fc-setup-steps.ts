/**
 * @module mock/mock-fc-setup-steps
 * @description What each step of the demo flight-controller setup shows the
 * operator: its picture, inputs, actions and live values, shaped as the agent
 * sends them. The engine that runs the steps is `mock-fc-setup.ts`.
 */

import type { StepState } from "@/lib/fc-setup/types";

export type Json = Record<string, unknown>;

export const ACCEL_POSES = ["accel_level", "accel_left", "accel_right", "accel_nose_down", "accel_nose_up", "accel_back"];
export const MOTORS = 4;
/** The demo FC has an RC receiver bound (the intro's `rc_present`). */
const DEMO_RC_PRESENT = true;
/** The ArduCopter profile rows the `ados_profile` step will write
 *  (`args.params`), the obstacle backstop at the default 1.5 m pilot margin.
 *  `have` is the demo FC's current value (null: not read). */
const DEMO_PROFILE_PARAMS: Json[] = [
  { name: "MAV_GCS_SYSID", value: 1, have: 255 },
  { name: "FS_GCS_ENABLE", value: 4, have: 0 },
  { name: "FS_GCS_TIMEOUT", value: 3, have: 5 },
  { name: "FS_THR_ENABLE", value: 5, have: 0 },
  { name: "GUID_TIMEOUT", value: 1, have: 1 },
  { name: "RC_OVERRIDE_TIME", value: 1, have: 1 },
  { name: "BATT_FS_LOW_ACT", value: 2, have: 2 },
  { name: "BATT_FS_CRT_ACT", value: 1, have: 1 },
  { name: "OA_TYPE", value: 0, have: 0 },
  { name: "AVOID_ENABLE", value: 2, have: 0 },
  { name: "AVOID_MARGIN", value: 1, have: null },
  { name: "AVOID_BEHAVE", value: 1, have: 1 },
  { name: "PRX1_TYPE", value: 2, have: 0 },
  { name: "SRTL_POINTS", value: 500, have: 300 },
];

/** A proximity sensor type change takes an FC restart, as on the agent. */
const DEMO_PROFILE_REBOOTS = true;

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

/** The frame step waiting on the operator: the class and type picture
 *  pickers (`images` per option, as the agent sends them) and the propulsion
 *  numbers. */
export function enterFrame(s: Json): void {
  Object.assign(s, { state: "waiting_user", image: "motor_order_quad_x", actions: [action("apply")] });
  (s as Json).__inputs = {
    frame_class: {
      kind: "enum",
      value: 1,
      options: [1, 2, 3],
      images: { "1": "motor_order_quad_x", "2": "motor_order_hexa_x", "3": "motor_order_octa_x" },
      label_key: "setup.input.frame_class",
    },
    frame_type: {
      kind: "enum",
      value: 1,
      options: [0, 1, 3],
      images: { "0": "motor_order_quad_plus", "1": "motor_order_quad_x", "3": "motor_order_quad_h" },
      label_key: "setup.input.frame_type",
    },
    prop_in: { kind: "number", value: 10, min: 2, max: 40, step: 0.5, unit: "in", label_key: "setup.input.prop_in" },
    motor_kv: { kind: "number", value: 900, min: 50, max: 5000, step: 10, unit: "rpm/V", label_key: "setup.input.motor_kv" },
    cells: { kind: "number", value: 4, min: 1, max: 14, step: 1, unit: "S", label_key: "setup.input.cells" },
  };
}

/** Put step `step` (`s`) into its operator-facing state when it becomes current. */
export function enterStep(s: Json, step: string): void {
  s.blockers = [];
  s.result = null;
  switch (step) {
    case "frame":
      enterFrame(s);
      break;
    case "accel":
      Object.assign(s, { state: "waiting_user", image: ACCEL_POSES[0], progress: 0, live: { pose: 1 }, actions: [action("next_pose")] });
      break;
    case "level":
      Object.assign(s, { state: "waiting_user", image: "accel_level", actions: [action("start")] });
      break;
    case "compass":
      Object.assign(s, { state: "running", image: "compass_rotate", progress: 0, live: { compass_pct: 0, attempt: 1 }, actions: [action("cancel", "secondary")] });
      break;
    case "outputs":
      Object.assign(s, { state: "waiting_user", image: "motor_order_quad_x", live: {}, actions: [action("test", "primary", "hold_props_off")] });
      break;
    case "battery":
      Object.assign(s, { state: "waiting_user", actions: [action("apply")] });
      (s as Json).__inputs = { measured_v: { kind: "number", value: 16.8, min: 3, max: 60, step: 0.01, unit: "V", label_key: "setup.input.measured_v" } };
      break;
    case "initial_params":
      Object.assign(s, { state: "waiting_user", actions: [action("apply")] });
      (s as Json).__inputs = {
        prop_in: { kind: "number", value: 10, min: 2, max: 40, step: 0.5, unit: "in", label_key: "setup.input.prop_in" },
        cells: { kind: "number", value: 4, min: 1, max: 14, step: 1, unit: null, label_key: "setup.input.cells" },
      };
      break;
    case "ados_profile":
      Object.assign(s, {
        state: "waiting_user",
        args: { params: DEMO_PROFILE_PARAMS, reboots: DEMO_PROFILE_REBOOTS },
        actions: [action("apply")],
      });
      break;
    case "ados_intro":
      // The engine leads with the no-RC choice when it saw no RC receiver.
      Object.assign(s, {
        state: "waiting_user",
        args: { fallback_mode: "fc_manual", rc_present: DEMO_RC_PRESENT },
        actions: [
          action("use_ados", DEMO_RC_PRESENT ? "primary" : "secondary"),
          action("use_ados_no_rc", DEMO_RC_PRESENT ? "secondary" : "primary"),
          action("keep_fc", "secondary"),
        ],
      });
      break;
    case "autotune":
      Object.assign(s, {
        state: "waiting_user",
        body_key: "setup.autotune.body",
        progress: null,
        live: { wind_mps: 2.1, battery_pct: 92 },
        actions: [action("start"), action("abort", "danger", "hold")],
      });
      break;
    default:
      Object.assign(s, { state: "waiting_user", actions: [action("start")] });
  }
}
