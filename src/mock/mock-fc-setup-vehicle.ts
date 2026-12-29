/**
 * @module mock/mock-fc-setup-vehicle
 * @description What the agent's setup engine does differently per vehicle, as
 * data for the demo engine: the steps of each wizard, the frame inputs, the
 * body texts, the outputs it tests, the safety profile and the autotune. The
 * steps that need hardware the demo does not play (the radio capture, the
 * vibration filters, the open-field check) are left out.
 */

import { DEMO_PACK_CELLS } from "./drones";
import type { SetupKind } from "./mock-fc-detected";

export type Json = Record<string, unknown>;

/** One axis of the demo autotune, running until `until` of the progress. */
export interface TuneStage {
  until: number;
  axis: "roll" | "pitch" | "yaw";
  /** The body text variant (`setup.autotune.body.<variant>`). */
  variant: string;
  altitude_m: number;
  text: string;
}

export interface SetupVehicle {
  ground: readonly string[];
  air: readonly string[];
  px4: boolean;
  /** The body text variant of a step (`setup.<step>.body.<variant>`). */
  bodies: Readonly<Record<string, string>>;
  /** Calibration poses are drawn with a plane, not a quad. */
  planePictures: boolean;
  /** The frame step's inputs, at the values the flight controller has. */
  frame: Readonly<Record<string, Json>>;
  /** Rotors where the frame inputs do not say it. */
  rotors: number;
  /** Control surfaces where the frame inputs do not name the wing. */
  wing: string | null;
  /** Pack capacity (mAh) and voltage multiplier. */
  battery: { capacity: number; multiplier: number };
  /** The safety profile: name, value to write, the FC's value (null: it has none). */
  profile: readonly (readonly [name: string, value: number, have: number | null])[];
  /** Writing the profile changes a value the FC reads only at boot. */
  profileReboots: boolean;
  /** Flying with no RC transmitter may be declared. */
  noRc: boolean;
  tune: { stages: readonly TuneStage[]; before: Json; after: Json };
}

/** A number input, labelled `setup.input.<name>`. */
export function numberInput(name: string, value: number, min: number, max: number, step: number, unit: string | null): Json {
  return { kind: "number", value, min, max, step, unit, label_key: `setup.input.${name}` };
}

/** An enum input of pictures (`images` per option), as the agent sends them. */
function pictureInput(name: string, value: string | number, images: Record<string, string>): Json {
  const options = Object.keys(images).map((o) => (typeof value === "number" ? Number(o) : o));
  return { kind: "enum", value, options, images, label_key: `setup.input.${name}` };
}

const CLASS_IMAGES = { "1": "motor_order_quad_x", "2": "motor_order_hexa_x", "3": "motor_order_octa_x" };
const cells = numberInput("cells", DEMO_PACK_CELLS, 1, 14, 1, "S");
const propulsion = {
  prop_in: numberInput("prop_in", 10, 2, 40, 0.5, "in"),
  motor_kv: numberInput("motor_kv", 900, 50, 5000, 10, "rpm/V"),
  cells,
};
const wing = pictureInput("wing", "normal", { normal: "surfaces_normal", elevon: "surfaces_elevon", vtail: "surfaces_vtail" });
const frame_type = pictureInput("frame_type", 1, { "0": "motor_order_quad_plus", "1": "motor_order_quad_x", "3": "motor_order_quad_h" });

/** The same body variant for several steps. */
const variant = (name: string, ...steps: string[]) => Object.fromEntries(steps.map((s) => [s, name]));

const COPTER_TUNE: SetupVehicle["tune"] = {
  stages: [
    { until: 0.3, axis: "roll", variant: "roll_pitch", altitude_m: 8, text: "AutoTune: Saved gains" },
    { until: 0.6, axis: "pitch", variant: "roll_pitch", altitude_m: 8, text: "AutoTune: Saved gains" },
    { until: 1, axis: "yaw", variant: "yaw", altitude_m: 8, text: "AutoTune: Yaw" },
  ],
  before: { ATC_RAT_RLL_P: 0.135, ATC_RAT_PIT_P: 0.135, ATC_RAT_YAW_P: 0.18 },
  after: { ATC_RAT_RLL_P: 0.112, ATC_RAT_PIT_P: 0.121, ATC_RAT_YAW_P: 0.24 },
};

const COPTER: SetupVehicle = {
  ground: ["detect", "frame", "accel", "level", "compass", "outputs", "battery", "initial_params", "ados_profile", "ados_intro"],
  air: ["first_hover", "autotune", "verify"],
  px4: false,
  bodies: {},
  planePictures: false,
  frame: { frame_class: pictureInput("frame_class", 1, CLASS_IMAGES), frame_type, ...propulsion },
  rotors: 0,
  wing: null,
  battery: { capacity: 5200, multiplier: 10.1 },
  // The obstacle backstop at the default 1.5 m pilot margin.
  profile: [
    ["MAV_GCS_SYSID", 1, 255],
    ["FS_GCS_ENABLE", 4, 0],
    ["FS_GCS_TIMEOUT", 3, 5],
    ["FS_THR_ENABLE", 5, 0],
    ["GUID_TIMEOUT", 1, 1],
    ["RC_OVERRIDE_TIME", 1, 1],
    ["BATT_FS_LOW_ACT", 2, 2],
    ["BATT_FS_CRT_ACT", 1, 1],
    ["OA_TYPE", 0, 0],
    ["AVOID_ENABLE", 2, 0],
    ["AVOID_MARGIN", 1, null],
    ["AVOID_BEHAVE", 1, 1],
    ["PRX1_TYPE", 2, 0],
    ["SRTL_POINTS", 500, 300],
  ],
  profileReboots: true,
  noRc: true,
  tune: COPTER_TUNE,
};

const PLANE_GAINS = {
  before: { RLL_RATE_P: 0.08, RLL_RATE_FF: 0.5, PTCH_RATE_P: 0.08, PTCH_RATE_FF: 0.5 },
  after: { RLL_RATE_P: 0.11, RLL_RATE_FF: 0.42, PTCH_RATE_P: 0.13, PTCH_RATE_FF: 0.61 },
};

const PLANE: SetupVehicle = {
  ...COPTER,
  ground: ["detect", "frame", "accel", "level", "compass", "airspeed", "outputs", "battery", "initial_params", "ados_profile", "ados_intro"],
  air: ["first_flight", "trim_air", "airspeed_cal", "tecs_measure", "autotune", "verify"],
  bodies: variant("plane", "frame", "level", "outputs", "initial_params", "ados_profile", "autotune", "verify"),
  planePictures: true,
  frame: { wing, cells },
  profile: [
    ["MAV_GCS_SYSID", 1, 255],
    ["FS_GCS_ENABL", 1, 1],
    ["FS_LONG_TIMEOUT", 3, 5],
    ["FS_LONG_ACTN", 1, 1],
    ["BATT_FS_LOW_ACT", 1, 1],
    ["RC_OVERRIDE_TIME", 1, 3],
  ],
  profileReboots: false,
  noRc: false,
  tune: {
    stages: [
      { until: 0.5, axis: "roll", variant: "plane", altitude_m: 80, text: "Roll: Finished" },
      { until: 1, axis: "pitch", variant: "plane", altitude_m: 80, text: "Pitch: Finished" },
    ],
    ...PLANE_GAINS,
  },
};

const QUADPLANE: SetupVehicle = {
  ...PLANE,
  air: ["first_hover", "trim_air", "airspeed_cal", "tecs_measure", "autotune", "verify"],
  bodies: { ...variant("plane", "ados_profile"), ...variant("vtol", "frame", "outputs", "initial_params", "first_hover", "trim_air", "airspeed_cal", "tecs_measure", "autotune", "verify") },
  frame: { frame_class: pictureInput("frame_class", 1, CLASS_IMAGES), frame_type, wing, ...propulsion },
  profile: [...PLANE.profile, ["Q_GUIDED_MODE", 1, null]],
  tune: {
    stages: [
      { until: 0.2, axis: "roll", variant: "roll_pitch", altitude_m: 8, text: "AutoTune: Saved gains" },
      { until: 0.4, axis: "pitch", variant: "roll_pitch", altitude_m: 8, text: "AutoTune: Saved gains" },
      { until: 0.6, axis: "yaw", variant: "yaw", altitude_m: 8, text: "AutoTune: Yaw" },
      { until: 0.8, axis: "roll", variant: "vtol", altitude_m: 80, text: "Roll: Finished" },
      { until: 1, axis: "pitch", variant: "vtol", altitude_m: 80, text: "Pitch: Finished" },
    ],
    before: { Q_A_RAT_RLL_P: 0.25, Q_A_RAT_PIT_P: 0.25, Q_A_RAT_YAW_P: 0.18, ...PLANE_GAINS.before },
    after: { Q_A_RAT_RLL_P: 0.21, Q_A_RAT_PIT_P: 0.23, Q_A_RAT_YAW_P: 0.26, ...PLANE_GAINS.after },
  },
};

const PX4: SetupVehicle = {
  ...COPTER,
  ground: ["detect", "frame", "accel", "level", "gyro", "compass", "outputs", "battery", "ados_profile", "ados_intro"],
  px4: true,
  bodies: variant("px4", "frame", "accel", "compass", "battery", "ados_profile", "autotune"),
  frame: { sys_autostart: numberInput("sys_autostart", 4001, 0, 99999, 1, null), ...propulsion },
  rotors: 4,
  battery: { capacity: 3300, multiplier: 18.1 },
  profile: [
    ["COM_OF_LOSS_T", 1, 1],
    ["COM_OBL_RC_ACT", 5, 0],
    ["NAV_DLL_ACT", 2, 0],
    ["COM_DL_LOSS_T", 10, 10],
  ],
  profileReboots: false,
  noRc: false,
  tune: {
    stages: COPTER_TUNE.stages.map((s) => ({ ...s, variant: "px4", text: `Autotune: ${s.axis}` })),
    before: { MC_ROLLRATE_P: 0.15, MC_PITCHRATE_P: 0.15, MC_YAWRATE_P: 0.2 },
    after: { MC_ROLLRATE_P: 0.13, MC_PITCHRATE_P: 0.14, MC_YAWRATE_P: 0.25 },
  },
};

export const SETUP_VEHICLES: Readonly<Record<SetupKind, SetupVehicle>> = {
  copter: COPTER,
  // `FRAME_CLASS` 6: none of the layouts the engine offers is a helicopter's.
  heli: { ...COPTER, frame: { ...COPTER.frame, frame_class: pictureInput("frame_class", 6, CLASS_IMAGES) } },
  plane: PLANE,
  quadplane: QUADPLANE,
  // Its elevons belong to the tailsitter mixer, so no wing type is offered.
  tailsitter: {
    ...QUADPLANE,
    frame: { frame_class: pictureInput("frame_class", 10, { ...CLASS_IMAGES, "10": "vtol_transition" }), frame_type, ...propulsion },
    wing: "elevon",
  },
  px4: PX4,
  "px4-vtol": {
    ...PX4,
    bodies: { ...PX4.bodies, ...variant("vtol", "first_hover", "verify") },
    planePictures: true,
    frame: { ...PX4.frame, sys_autostart: numberInput("sys_autostart", 13000, 0, 99999, 1, null) },
    rotors: 5,
  },
};

/** One output the `outputs` step asks about. */
export interface OutputTest {
  kind: "motor" | "surface";
  /** The motor's place in the test order, or the surface's output channel. */
  index: number;
  /** The motor's number on the picture. */
  motor?: number;
  question: string;
  image: string | null;
}

/** Frame class of a tailsitter without copter-style motors: two throttles. */
const TAILSITTER_CLASS = 10;

/** A frame's motor-order picture and its motor numbers in test order: from
 *  the front right (or the front), clockwise. */
interface Layout {
  image: string;
  motors: readonly number[];
}

/** The layouts by `<frame class>/<frame type>`. */
const LAYOUTS: Readonly<Record<string, Layout>> = {
  "1/0": { image: "motor_order_quad_plus", motors: [3, 1, 4, 2] },
  "1/1": { image: "motor_order_quad_x", motors: [1, 4, 2, 3] },
  "1/3": { image: "motor_order_quad_h", motors: [1, 4, 2, 3] },
  "2/0": { image: "motor_order_hexa_plus", motors: [1, 4, 6, 2, 3, 5] },
  "2/1": { image: "motor_order_hexa_x", motors: [5, 1, 4, 6, 2, 3] },
  "3/0": { image: "motor_order_octa_plus", motors: [1, 3, 8, 4, 2, 6, 7, 5] },
  "3/1": { image: "motor_order_octa_x", motors: [1, 3, 8, 4, 2, 6, 7, 5] },
};

/** The control surfaces of a wing type: output channel and what moves. */
const SURFACES: Record<string, readonly (readonly [channel: number, question: string])[]> = {
  normal: [[1, "aileron_right_up"], [2, "elevator_up"], [4, "rudder_right"]],
  elevon: [[1, "elevon_left_up"], [2, "elevon_right_up"]],
  vtail: [[1, "aileron_right_up"], [2, "vtail_left_up"], [4, "vtail_right_up"]],
};

function layoutOf(frame: Json): Layout | undefined {
  return LAYOUTS[`${frame.frame_class}/${frame.frame_type}`];
}

/** The motor-order picture of the chosen frame, or null when it has none. */
export function motorImage(frame: Json): string | null {
  return layoutOf(frame)?.image ?? null;
}

/** Whether the engine takes the chosen frame class and type. */
export function frameSupported(frame: Json): boolean {
  return frame.frame_class === undefined || frame.frame_class === TAILSITTER_CLASS || layoutOf(frame) !== undefined;
}

/** The outputs to test on the chosen frame: the motors, then the surfaces. */
export function outputTests(v: SetupVehicle, frame: Json): OutputTest[] {
  const layout = layoutOf(frame);
  const image = layout?.image ?? null;
  const motors: (readonly [order: number, motor: number])[] =
    frame.frame_class === TAILSITTER_CLASS
      ? [[1, 1], [3, 2]] // 2 and 4 are its tilt servos.
      : (layout?.motors ?? Array.from({ length: v.rotors }, (_, i) => i + 1)).map((motor, i) => [i + 1, motor]);
  const chosen = frame.wing as string | undefined;
  return [
    ...motors.map(([order, motor]): OutputTest => ({ kind: "motor", index: order, motor, question: "setup.question.motor_position", image })),
    ...(SURFACES[chosen ?? v.wing ?? ""] ?? []).map(([index, what]): OutputTest => ({
      kind: "surface",
      index,
      question: `setup.question.surface_${what}`,
      image: chosen ? `surfaces_${chosen}` : null,
    })),
  ];
}
