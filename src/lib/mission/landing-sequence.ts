/**
 * Where a plan's landing sequence starts: the items flown as one approach,
 * whose order and heights belong together. Nothing is inserted inside it and
 * nothing is reordered across its start.
 *
 * @module mission/landing-sequence
 * @license GPL-3.0-only
 */

import type { PlanVehicleClass, Waypoint } from "@/lib/types/mission";
import { isFlownCommand } from "@/lib/mission/command-classes";

export const TAKEOFF_COMMANDS: Readonly<Record<string, true>> = { TAKEOFF: true, VTOL_TAKEOFF: true };
export const TERMINAL_COMMANDS: Readonly<Record<string, true>> = { RTL: true, LAND: true, VTOL_LAND: true };

const commandOf = (wp: Waypoint) => wp.command ?? "WAYPOINT";

/**
 * Index of the first item of the landing sequence, or `waypoints.length` when
 * the plan has none:
 * - a DO_LAND_START marker and everything after it, with an RTL or landing
 *   right before the marker;
 * - otherwise the closing RTL, LAND or VTOL_LAND;
 * - with the approach point in front of it when a wing descends from there: a
 *   VTOL_LAND, or a LAND flown by a plane or VTOL.
 */
export function landingSequenceStart(waypoints: readonly Waypoint[], vehicleClass?: PlanVehicleClass): number {
  const last = waypoints.length - 1;
  const marker = waypoints.findIndex((w) => commandOf(w) === "DO_LAND_START");
  if (marker < 0 && (last < 0 || !TERMINAL_COMMANDS[commandOf(waypoints[last])])) return waypoints.length;

  let start = marker >= 0 ? marker : last;
  while (start > 0 && TERMINAL_COMMANDS[commandOf(waypoints[start - 1])]) start--;

  const landing = commandOf(waypoints[start]);
  const winged = vehicleClass === "plane" || vehicleClass === "vtol";
  if (landing === "VTOL_LAND" || (landing === "LAND" && winged)) {
    const approach = start > 0 ? commandOf(waypoints[start - 1]) : undefined;
    if (approach !== undefined && isFlownCommand(waypoints[start - 1].command) && !TAKEOFF_COMMANDS[approach]) start--;
  }
  return start;
}
