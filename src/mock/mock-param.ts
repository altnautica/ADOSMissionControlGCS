/**
 * The shape of a demo parameter list.
 *
 * @license GPL-3.0-only
 */

export interface MockParam {
  name: string;
  value: number;
  type: number;
}

/** MAV_PARAM_TYPE_REAL32, what ArduPilot and PX4 send every parameter as. */
const REAL32 = 9;

export function mockParams(values: Readonly<Record<string, number>>): MockParam[] {
  return Object.entries(values).map(([name, value]) => ({ name, value, type: REAL32 }));
}
