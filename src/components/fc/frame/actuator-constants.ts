/**
 * @module fc/frame/actuator-constants
 * @description PX4 rotor geometry and output parameters. Every output module
 * uses the same parameter shape with its own prefix, and a build has only the
 * modules and channels its board defines.
 * @license GPL-3.0-only
 */

/** Rotor slots the PX4 control allocator has. */
export const MAX_ROTORS = 12;
/** CA_SV_CS slots. */
export const MAX_SURFACES = 8;
const MAX_TIMERS = 4;

export type OutputLimit = "MIN" | "MAX" | "DIS" | "FAIL";

export interface OutputBank {
  id: "main" | "aux" | "can";
  /** Name printed on the board, before the channel number. */
  label: string;
  prefix: string;
  limits: readonly OutputLimit[];
  timers: number;
  channels: number;
}

export const OUTPUT_BANKS: readonly OutputBank[] = [
  { id: "main", label: "MAIN", prefix: "PWM_MAIN", limits: ["MIN", "MAX", "DIS", "FAIL"], timers: MAX_TIMERS, channels: 16 },
  { id: "aux", label: "AUX", prefix: "PWM_AUX", limits: ["MIN", "MAX", "DIS", "FAIL"], timers: MAX_TIMERS, channels: 8 },
  // A CAN ESC has no timer, and stops rather than idles while disarmed.
  { id: "can", label: "ESC", prefix: "UAVCAN_EC", limits: ["MIN", "MAX", "FAIL"], timers: 0, channels: 8 },
];

/** PWM_*_TIMn: the protocol of every output on one timer. */
export const TIMER_PROTOCOLS: ReadonlyMap<number, string> = new Map([
  [-8, "BDShot150"], [-7, "BDShot300"], [-6, "BDShot600"],
  [-5, "DShot150"], [-4, "DShot300"], [-3, "DShot600"], [-1, "OneShot"],
  [50, "PWM 50 Hz"], [100, "PWM 100 Hz"], [200, "PWM 200 Hz"], [400, "PWM 400 Hz"],
]);

export const bankChannels = (bank: OutputBank, params: ReadonlyMap<string, number>): number[] =>
  Array.from({ length: bank.channels }, (_, i) => i + 1).filter((n) => params.has(`${bank.prefix}_FUNC${n}`));

export const bankTimers = (bank: OutputBank, params: ReadonlyMap<string, number>): string[] =>
  Array.from({ length: bank.timers }, (_, i) => `${bank.prefix}_TIM${i}`).filter((name) => params.has(name));

/** CA_ROTOR_COUNT and CA_SV_CS_COUNT exist on every build. */
export const ACTUATOR_PARAMS = ["CA_ROTOR_COUNT", "CA_SV_CS_COUNT"];

export const OPTIONAL_ACTUATOR_PARAMS: readonly string[] = [
  ...Array.from({ length: MAX_ROTORS }, (_, i) => ["PX", "PY", "PZ"].map((axis) => `CA_ROTOR${i}_${axis}`)).flat(),
  ...OUTPUT_BANKS.flatMap((bank) => [
    ...Array.from({ length: bank.channels }, (_, i) =>
      ["FUNC", ...bank.limits].map((field) => `${bank.prefix}_${field}${i + 1}`)).flat(),
    ...Array.from({ length: bank.timers }, (_, i) => `${bank.prefix}_TIM${i}`),
  ]),
];
