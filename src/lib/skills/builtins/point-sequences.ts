/**
 * Land Here and Loiter Here skills: reposition over a map point, then land or
 * switch to LOITER there (the sequences `guided-target` runs).
 *
 * Armed-only and not bindable: they carry no meaning without a point, so the
 * map's point menu dispatches them. Going through the dispatcher gives them the
 * arm gate and debounce of every other flight command, and ends a follow or a
 * motion skill that would steer the vehicle away from the point again.
 *
 * @module skills/builtins/point-sequences
 * @license GPL-3.0-only
 */

import { useDroneManager } from "@/stores/drone-manager";
import type { Skill, SkillActivateArgs } from "../types";
import { landAtPoint, loiterAtPoint, type GuidedReport } from "../guided-target";
import { builtinConfirm, disabledIfNoLink, disabledInFailsafe, REASON } from "./_shared";

/** What the point menu passes to a point sequence. */
export interface PointSequenceSkillArgs extends SkillActivateArgs {
  lat: number;
  lon: number;
  /** Height to move at, metres above home: the vehicle's own. */
  altitudeM: number;
  /** Where the sequence reports its progress and how it ended. */
  report: GuidedReport;
}

function pointArgs(args?: SkillActivateArgs): PointSequenceSkillArgs | null {
  const { lat, lon, altitudeM, report } = args ?? {};
  if (typeof lat !== "number" || !Number.isFinite(lat)) return null;
  if (typeof lon !== "number" || !Number.isFinite(lon)) return null;
  if (typeof altitudeM !== "number" || !Number.isFinite(altitudeM)) return null;
  if (typeof report !== "function") return null;
  return { lat, lon, altitudeM, report: report as GuidedReport };
}

/** The parts the two sequences share; `run` reports its own refusals. */
function pointSequenceSkill(run: typeof landAtPoint) {
  return {
    category: "flight",
    source: "builtin",
    toggle: false,
    bindable: false,
    armRequirement: "armed",
    requiresAutonomousNav: true,
    getState: (ctx) => {
      const noLink = disabledIfNoLink(ctx);
      if (noLink) return noLink;
      if (ctx.armState !== "armed") return { kind: "disabled", reason: REASON.notArmed };
      return disabledInFailsafe(ctx) ?? { kind: "idle" };
    },
    activate: async (ctx, args) => {
      const point = pointArgs(args);
      if (!point) return { success: false, resultCode: -1, message: "refusal.bad_args" };
      const protocol = useDroneManager.getState().drones.get(ctx.droneId)?.protocol ?? null;
      await run({
        protocol,
        droneId: ctx.droneId,
        lat: point.lat,
        lon: point.lon,
        alt: point.altitudeM,
        report: point.report,
      });
    },
  } satisfies Partial<Skill>;
}

export const landHereSkill: Skill = {
  ...pointSequenceSkill(landAtPoint),
  id: "land-here",
  label: "skills.landHere",
  icon: "ArrowDownToLine",
  confirm: { ...builtinConfirm("land", "hold", "danger"), message: "skills.landHere.effect" },
};

export const loiterHereSkill: Skill = {
  ...pointSequenceSkill(loiterAtPoint),
  id: "loiter-here",
  label: "skills.loiterHere",
  icon: "Orbit",
};
