/**
 * Encodes the demo vehicle's parameters as ArduPilot's packed parameter file
 * with defaults, so the demo reads its defaults the way a vehicle serves them.
 *
 * @license GPL-3.0-only
 */

import { PARAM_PACK_MAGIC_DEFAULTS } from "@/lib/protocol/param-defaults";

/** AP_Param float type code, and the flag that says a default follows. */
const TYPE_FLOAT = 4;
const FLAG_DEFAULT = 0x10;

/** Values the demo vehicles' parameters ship with, where the demo tuned them. */
export const DEMO_TUNED_DEFAULTS: Record<string, number> = {
  ATC_RAT_RLL_P: 0.135,
  ATC_RAT_RLL_I: 0.135,
  ATC_RAT_PIT_P: 0.135,
  ATC_RAT_PIT_I: 0.135,
  BATT_CAPACITY: 3300,
  BATT_LOW_VOLT: 10.5,
  BATT_CRT_VOLT: 0,
  FENCE_ENABLE: 0,
  LOG_DISARMED: 0,
  RTL_ALT_M: 15,
};

export function encodePackedParams(params: Iterable<{ name: string; value: number }>): Uint8Array {
  const rows = [...params];
  const header = new DataView(new ArrayBuffer(6));
  header.setUint16(0, PARAM_PACK_MAGIC_DEFAULTS, true);
  header.setUint16(2, rows.length, true);
  header.setUint16(4, rows.length, true);
  const out: number[] = [...new Uint8Array(header.buffer)];
  const push = (value: number) => {
    const dv = new DataView(new ArrayBuffer(4));
    dv.setFloat32(0, value, true);
    out.push(...new Uint8Array(dv.buffer));
  };
  let previous = "";
  for (const { name, value } of rows) {
    let shared = 0;
    while (shared < 15 && shared < name.length - 1 && name[shared] === previous[shared]) shared++;
    const rest = name.slice(shared);
    const defaultValue = DEMO_TUNED_DEFAULTS[name];
    const tuned = defaultValue !== undefined && defaultValue !== value;
    out.push(TYPE_FLOAT | (tuned ? FLAG_DEFAULT : 0), shared | ((rest.length - 1) << 4));
    for (let i = 0; i < rest.length; i++) out.push(rest.charCodeAt(i));
    push(value);
    if (tuned) push(defaultValue);
    previous = name;
  }
  return new Uint8Array(out);
}
