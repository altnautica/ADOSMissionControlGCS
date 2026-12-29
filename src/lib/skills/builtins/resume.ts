/**
 * Resume skill. On the ADOS pilot it resumes (a paused FC mission goes back to
 * AUTO). Without the pilot it continues a mission paused inside AUTO, and puts
 * a vehicle that left the mission to hold back into AUTO, where it goes on
 * from the item it was on. One-shot, armed-only, tap (shared spec). Refused
 * while the FC flies a failsafe return or landing, as Pause is.
 *
 * @module skills/builtins/resume
 * @license GPL-3.0-only
 */

import type { Skill } from "../types";
import { useMissionStateStore } from "@/lib/mission/mission-state";
import { vehicleRefused } from "../superseded";
import { disabledIfNoLink, disabledInFailsafe, pilotActionResult, REASON, viaPilot } from "./_shared";

export const resumeSkill: Skill = {
  id: "resume",
  label: "skills.resume",
  icon: "Play",
  category: "flight",
  source: "builtin",
  toggle: false,
  armRequirement: "armed",
  requiresAutonomousNav: true,
  getState: (ctx) => {
    const noLink = disabledIfNoLink(ctx);
    if (noLink) return noLink;
    if (ctx.armState === "disarmed") {
      return { kind: "disabled", reason: REASON.notArmed };
    }
    const failsafe = disabledInFailsafe(ctx);
    if (failsafe) return failsafe;
    if (!viaPilot(ctx) && ctx.missionState !== "paused") {
      return { kind: "disabled", reason: REASON.noPausedMission };
    }
    return { kind: "idle" };
  },
  activate: async (ctx) => {
    if (viaPilot(ctx)) return pilotActionResult("resume");
    if (!ctx.protocol || ctx.missionState !== "paused") return;
    const r = await ctx.protocol.resumeMission();
    if (r.success) useMissionStateStore.getState().observe(ctx.droneId, { apPause: false });
    // In AUTO already the mode change would be accepted and change nothing.
    if (ctx.flightMode === "AUTO" || !vehicleRefused(r)) return r;
    return ctx.protocol.setFlightMode("AUTO");
  },
};
