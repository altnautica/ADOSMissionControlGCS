/**
 * @module fc/pages/ordered
 * @description Pairs of settings where one has to stay below the other: a
 * critical battery level and the low one, a fence floor and its ceiling. Each
 * is a valid number on its own, so nothing else notices when they cross.
 * @license GPL-3.0-only
 */

import { AP_BATTERIES } from "./ap-batteries";
import type { FcProblem, FcValues } from "@/components/fc/workbench/page-spec";
import { PX4_HOVER_LIMITS, PX4_SPEED_LIMITS, PX4_TILT_LIMITS } from "@/lib/fc/write-order";

export interface OrderRule {
  /** The parameter that has to hold the smaller value. */
  below: string;
  above: string;
  /** Equal values are wrong as well. */
  strict?: boolean;
  /** The value that switches either of them off; the pair is then not compared. */
  offAt?: number;
  /** `fcPages.*` key of the sentence shown under both. */
  says?: string;
}

/** The `problem` of a page: one per crossed pair, naming both. A value the vehicle did not report is not judged. */
export function ordered(rules: readonly OrderRule[]): (values: FcValues) => FcProblem[] {
  return (values) => rules.flatMap(({ below, above, strict = false, offAt, says = "pairCrossed" }) => {
    const low = values.get(below);
    const high = values.get(above);
    if (low === undefined || high === undefined || low === offAt || high === offAt) return [];
    return low < high || (!strict && low === high) ? [] : [{ key: says, params: [below, above] }];
  });
}

/** ArduPilot refuses to arm unless the low level is above the critical one. 0 switches a level off. */
const apBattery = (prefix: string): OrderRule[] => ["VOLT", "MAH"].map((unit) => ({
  below: `${prefix}_CRT_${unit}`, above: `${prefix}_LOW_${unit}`, strict: true, offAt: 0, says: "batteryLowAboveCritical",
}));

/** The battery levels of every firmware, for the pages that edit them. */
export const batteryOrder = ordered([
  ...AP_BATTERIES.flatMap(apBattery),
  { below: "BAT_CRIT_THR", above: "BAT_LOW_THR", strict: true, offAt: 0, says: "batteryLowAboveCritical" },
  { below: "BAT_EMERGEN_THR", above: "BAT_CRIT_THR", strict: true, offAt: 0, says: "batteryCriticalAboveEmergency" },
]);

/** The speeds a wing may fly between. */
export const airspeedOrder = ordered([
  { below: "AIRSPEED_MIN", above: "AIRSPEED_MAX", strict: true, says: "airspeedMinBelowMax" },
  { below: "FW_AIRSPD_MIN", above: "FW_AIRSPD_MAX", strict: true, says: "airspeedMinBelowMax" },
]);

/** What PX4 lowers by itself when it is above its limit, for the pages that edit it. */
export const px4LimitOrder = ordered([
  ...PX4_SPEED_LIMITS.map((pair) => ({ ...pair, says: "speedAboveLimit" })),
  ...PX4_TILT_LIMITS.map((pair) => ({ ...pair, says: "landingTiltAboveMax" })),
  ...PX4_HOVER_LIMITS.map((pair) => ({ ...pair, says: "hoverOutsideThrottle" })),
]);
