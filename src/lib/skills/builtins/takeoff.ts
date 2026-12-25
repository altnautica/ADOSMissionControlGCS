/**
 * Take-off skill — arms then commands an autonomous take-off to the requested
 * altitude (default: the spec's launch altitude). One-shot, disarmed-only,
 * hold-to-confirm on a sheet that carries the altitude stepper,
 * checklist-aware. Requires autonomous nav.
 *
 * @module skills/builtins/takeoff
 * @license GPL-3.0-only
 */

import { launchLimits } from "@/lib/cockpit/launch-spec";
import { noteModeOnSuccess } from "../flight-facts";
import type { Skill, SkillActivateArgs } from "../types";
import {
  pilotActionResult,
  specConfirm,
  launchViaPilot,
  disabledIfNoLink,
  disabledUnlessDisarmed,
} from "./_shared";
import { wasSuperseded } from "../superseded";

/** Take-off altitude bounds and default, metres above home, from the spec's
 * launch limits. */
export const TAKEOFF_ALTITUDE_M = {
  min: launchLimits.altMinM,
  max: launchLimits.altMaxM,
  default: launchLimits.altDefaultM,
} as const;

/**
 * Parse a typed take-off altitude. Returns metres, or `null` when the entry is
 * blank, not a number, or outside {@link TAKEOFF_ALTITUDE_M}.
 */
export function parseTakeoffAltitude(text: string): number | null {
  const alt = Number(text);
  if (text.trim() === "" || !Number.isFinite(alt)) return null;
  return alt >= TAKEOFF_ALTITUDE_M.min && alt <= TAKEOFF_ALTITUDE_M.max ? alt : null;
}

function takeoffAltitude(args?: SkillActivateArgs): number {
  return typeof args?.altitudeM === "number" && args.altitudeM > 0
    ? args.altitudeM
    : TAKEOFF_ALTITUDE_M.default;
}

export const takeoffSkill: Skill = {
  id: "takeoff",
  label: "skills.takeoff",
  icon: "ArrowUpFromLine",
  category: "flight",
  source: "builtin",
  toggle: false,
  armRequirement: "disarmed",
  requiresAutonomousNav: true,
  confirm: specConfirm("takeoff", "danger", {
    checklistAware: true,
    altitude: {
      defaultM: TAKEOFF_ALTITUDE_M.default,
      minM: TAKEOFF_ALTITUDE_M.min,
      maxM: TAKEOFF_ALTITUDE_M.max,
      stepM: 1,
    },
  }),
  // The dialog names the altitude that will be commanded, so a mistyped value
  // is visible before the operator confirms.
  confirmValues: (args) => ({ altitude: takeoffAltitude(args) }),
  getState: (ctx) => disabledIfNoLink(ctx) ?? disabledUnlessDisarmed(ctx) ?? { kind: "idle" },
  activate: async (ctx, args) => {
    const altitudeM = takeoffAltitude(args);
    // With a pilot on the stream, in any control mode, the take-off is its
    // launch: checks, arm, the supervised lift-off, then hold at the
    // altitude. Arm and NAV_TAKEOFF go to the flight controller only
    // without one.
    if (launchViaPilot(ctx.droneId, ctx.protocol != null)) {
      return pilotActionResult("launch", { after: "hold", alt_m: altitudeM });
    }
    if (!ctx.protocol) return;
    // ArduCopter, the one firmware with a BRAKE mode, climbs only in a mode
    // that holds a position, and cannot arm at all in the RTL or LAND the last
    // flight ended in. PX4 changes mode by itself.
    if (ctx.availableModes.includes("BRAKE") && ctx.flightMode !== "GUIDED") {
      const guided = await noteModeOnSuccess(ctx.droneId, "GUIDED", ctx.protocol.setFlightMode("GUIDED"));
      if (guided.success === false) return guided;
    }
    // A refused arm ends the take-off: commanding a climb after the vehicle
    // declined to arm would dispatch blind, so the refusal is what goes back
    // to the dispatcher (which surfaces it and spends nothing).
    const armed = await ctx.protocol.arm();
    if (armed.success === false) return armed;
    const climbing = await ctx.protocol.takeoff(altitudeM);
    // A vehicle that will not climb is not left armed on the ground. Without
    // force the autopilot refuses this in the air, so it cannot stop a flight.
    // A climb a newer command replaced is the operator's: a disarm sent now
    // would replace that command in turn.
    if (climbing.success === false && !wasSuperseded(climbing)) await ctx.protocol.disarm();
    return climbing;
  },
};
