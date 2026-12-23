/**
 * @module fc/pages/ap-batteries
 * @description How ArduPilot names its sixteen batteries: BATT_, BATT2_ to
 * BATT9_, then BATTA_ to BATTG_.
 * @license GPL-3.0-only
 */

export const AP_BATTERIES: readonly string[] = ["", ..."23456789ABCDEFG"].map((slot) => `BATT${slot}`);

/** The battery a parameter belongs to, or undefined for any other parameter. */
export const batteryOf = (param: string): string | undefined => {
  const prefix = param.slice(0, param.indexOf("_"));
  return AP_BATTERIES.includes(prefix) ? prefix : undefined;
};
