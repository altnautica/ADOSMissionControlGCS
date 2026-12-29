/**
 * @module mock/ground-station-fleet-readings
 * @description What the demo ground stations read from the rest of the demo:
 * a drone's arm state and charge from the flight simulation, and the fleet
 * video rules from the settings document.
 * @license GPL-3.0-only
 */

import { knownRemainingPct } from "@/lib/battery";
import type { VideoTier } from "@/lib/api/ground-station/fleet-members";
import { getMockConfig } from "./agent/config";
import { demoFc } from "./agent/focused-vehicle";

/** What the simulated flight controller says; null before it has spoken. */
export function armedNow(deviceId: string): boolean | null {
  const state = demoFc(deviceId)?.armState;
  return state === "armed" ? true : state === "disarmed" ? false : null;
}

/** The simulated battery's charge; null before it has spoken. */
export function batteryNow(deviceId: string): number | null {
  return knownRemainingPct(demoFc(deviceId)?.battery?.remaining);
}

/** The rules set on the station's Fleet video page. */
export interface DemoPolicy {
  grid_tier: VideoTier;
  max_focus: number;
}

export function readPolicy(): DemoPolicy {
  // The mock document's own block (see `agent/config`).
  const { policy } = getMockConfig().fleet as { policy: DemoPolicy };
  return policy;
}
