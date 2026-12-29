/**
 * Pause (brake) skill. On the ADOS pilot it brakes to a hold (and pauses an
 * FC mission). Without the pilot, an active mission is paused inside the
 * mission where the firmware can (ArduCopter, iNav); every other vehicle, and
 * one that refuses that pause, leaves the mission for its holding mode.
 * One-shot, armed-only, no confirm, and sent blind over a stale link (shared
 * spec).
 *
 * @module skills/builtins/pause
 * @license GPL-3.0-only
 */

import type { Skill, SkillContext } from "../types";
import type { CommandResult, UnifiedFlightMode } from "@/lib/protocol/types";
import { useMissionStateStore } from "@/lib/mission/mission-state";
import { refusalText } from "@/lib/hud/refusal";
import {
  disabledIfNoBlindLink,
  disabledInFailsafe,
  inFailsafe,
  lastResortPath,
  pilotActionResult,
  REASON,
  viaPilot,
  withStaleLinkWarning,
} from "./_shared";
import { vtolHovering } from "../flight-facts";
import type { SkillProtocol } from "../skill-protocol";
import { vehicleRefused, wasSuperseded } from "../superseded";

export const pauseSkill: Skill = {
  id: "pause",
  label: "skills.pause",
  icon: "Pause",
  category: "flight",
  source: "builtin",
  toggle: false,
  armRequirement: "armed",
  requiresAutonomousNav: true,
  getState: (ctx) => {
    const noLink = disabledIfNoBlindLink(ctx);
    if (noLink) return noLink;
    if (ctx.armState === "disarmed") {
      return { kind: "disabled", reason: REASON.notArmed };
    }
    // A failsafe return or landing is never paused, on any route.
    const failsafe = disabledInFailsafe(ctx);
    if (failsafe) return failsafe;
    return withStaleLinkWarning(ctx, { kind: "idle" });
  },
  // Either branch's answer goes back to the dispatcher, which surfaces a
  // refusal and spends nothing on it. A pilot that gives no answer at all
  // hands the brake to the flight controller.
  activate: async (ctx) => {
    if (viaPilot(ctx)) return pilotActionResult("pause", undefined, () => fcPause(ctx));
    return fcPause(ctx);
  },
};

/** Modes that stop a vehicle where it is, best first. BRAKE (ArduCopter) holds
 *  whatever the sticks say; LOITER is PX4's Hold and a plane's circle, and
 *  ArduSub's is POSHOLD. */
const HOLD_MODES: readonly UnifiedFlightMode[] = ["BRAKE", "LOITER", "POSHOLD"];

/** The holding mode of this vehicle, or null when its firmware has none. */
function holdMode(ctx: SkillContext): UnifiedFlightMode | null {
  // Nothing is known of the firmware: LOITER exists on all that can navigate.
  if (ctx.availableModes.length === 0) return "LOITER";
  // LOITER sends a hovering VTOL off on its wings, low over the ground. QLOITER
  // keeps its place and follows the throttle stick.
  if (ctx.availableModes.includes("QLOITER") && vtolHovering(ctx.droneId)) return "QLOITER";
  return HOLD_MODES.find((mode) => ctx.availableModes.includes(mode)) ?? null;
}

/** Stop the vehicle where it is, in its holding mode. */
export async function holdInPlace(ctx: SkillContext, path: SkillProtocol): Promise<CommandResult> {
  const mode = holdMode(ctx);
  if (mode === null) return { success: false, resultCode: -1, message: REASON.modeUnavailable };
  const r = await path.setFlightMode(mode);
  // A refused BRAKE is reported, never replaced by a mode that can descend.
  if (mode !== "BRAKE" || r.success || wasSuperseded(r)) return r;
  return { ...r, message: "skills.pause.brakeRefused" };
}

/** The flight-controller brake. Refused while the FC flies a failsafe: a pause
 *  or a mode change would cancel it. */
function fcPause(ctx: SkillContext): Promise<CommandResult> | undefined {
  const now = ctx.refresh?.() ?? ctx;
  if (inFailsafe(now)) {
    return Promise.resolve({ success: false, resultCode: 4, message: refusalText("failsafe") });
  }
  const path = lastResortPath(ctx);
  if (!path) return undefined;
  return ctx.missionState === "active" ? pauseInMission(ctx, path) : holdInPlace(now, path);
}

/** Pause inside the mission; a vehicle that refuses leaves it to hold. */
async function pauseInMission(ctx: SkillContext, path: SkillProtocol): Promise<CommandResult> {
  const r = await path.pauseMission();
  if (r.success) useMissionStateStore.getState().observe(ctx.droneId, { apPause: true });
  return vehicleRefused(r) ? holdInPlace(ctx, path) : r;
}
