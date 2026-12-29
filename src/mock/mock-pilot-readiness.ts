/**
 * @module mock/mock-pilot-readiness
 * @description The demo pilot's readiness rows for a drone's flight
 * controller, as the agent grades it: a parameter row names only parameters
 * that firmware and vehicle have.
 * @license GPL-3.0-only
 */

import { detected } from "./mock-fc-detected";
import { SETUP_VEHICLES } from "./mock-fc-setup-vehicle";
import { DEMO_FC_PROFILE_DIFFERS, demoPilotWire, type Json } from "./mock-pilot-wire";

/** Rows only an ArduPilot multirotor has: its trim, and its flow sensor's setup. */
const MULTIROTOR_ROWS: readonly unknown[] = ["airframe_balance", "sensor_params"];

/** What the pilot says of a firmware it does not fly. A warning in the demo,
 *  so the demo vehicle still flies. */
function firmwareWarning(firmware: string): string {
  if (firmware === "PX4") return "ADOS Pilot flies ArduPilot; use FC control on PX4";
  if (firmware.startsWith("Ardu")) return "ADOS Pilot does not fly rovers, boats or submarines; use FC control";
  return "Flight controller firmware not identified";
}

/** The readiness rows of demo drone `deviceId`. */
export function demoReadiness(deviceId: string): Json[] {
  const fc = detected(deviceId);
  const rows = demoPilotWire().readiness as Json[];
  if (fc.setup === "copter" || fc.setup === "heli") return rows;
  const differs = (fc.setup ? SETUP_VEHICLES[fc.setup].profile : [])
    .filter(([, value, have]) => have !== null && have !== value)
    .map(([name, value, have]) => ({ name, have, want: String(value) }));
  return rows.flatMap((r) => {
    if (MULTIROTOR_ROWS.includes(r.id)) return [];
    if (r.id === "fc_profile") return differs.length ? [{ ...DEMO_FC_PROFILE_DIFFERS, params: differs }] : [];
    if (r.id === "firmware" && fc.firmware !== "ArduPlane") return [{ ...r, ok: false, severity: "warn", msg: firmwareWarning(fc.firmware) }];
    return [r];
  });
}
