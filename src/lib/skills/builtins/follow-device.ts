/**
 * Follow this device skill: the drone follows the position of the computer,
 * tablet or phone Mission Control runs on. A toggle, for a drone that is
 * armed, in the air and flown by its flight controller.
 *
 * The device's position is read before the confirm sheet opens, so a refused
 * permission or an imprecise fix is said at the press, and the sheet names the
 * height the drone will hold. `follow-me` owns the session and ends it by
 * itself when the fix, the link or the drone's mode goes.
 *
 * @module skills/builtins/follow-device
 * @license GPL-3.0-only
 */

import { checkFollowMe, startFollowMe, stopFollowMe } from "@/lib/follow-me";
import { refusalText } from "@/lib/hud/refusal";
import { useDroneManager } from "@/stores/drone-manager";
import { useFollowMeStore } from "@/stores/follow-me-store";
import type { Skill } from "../types";
import { vehicleLanded } from "../flight-facts";
import { disabledIfNoLink, disabledInFailsafe, REASON, viaPilot } from "./_shared";

export const followDeviceSkill: Skill = {
  id: "follow-device",
  label: "skills.followDevice",
  icon: "LocateFixed",
  category: "flight",
  source: "builtin",
  toggle: true,
  armRequirement: "armed",
  requiresAutonomousNav: true,
  // A slide, like the start of a mission: the drone moves off on its own.
  confirm: {
    title: "skills.followDevice.confirm.title",
    message: "skills.followDevice.confirm.message",
    confirmLabel: "skills.followDevice.confirm.button",
    variant: "primary",
    gesture: "slide",
  },
  confirmValues: (args) => ({ altitude: args?.altitudeM ?? "" }),
  getState: (ctx) => {
    // First, so a running session can be stopped whatever else is wrong.
    if (useFollowMeStore.getState().droneId === ctx.droneId) return { kind: "active" };
    const noLink = disabledIfNoLink(ctx);
    if (noLink) return noLink;
    // The stream needs the direct connection only the selected drone has.
    if (useDroneManager.getState().selectedDroneId !== ctx.droneId) {
      return { kind: "disabled", reason: REASON.noFcLink };
    }
    if (ctx.armState !== "armed") return { kind: "disabled", reason: REASON.notArmed };
    const failsafe = disabledInFailsafe(ctx);
    if (failsafe) return failsafe;
    if (viaPilot(ctx)) return { kind: "disabled", reason: "skills.followDevice.refused.pilotControl" };
    const landed = vehicleLanded(ctx.droneId);
    if (landed !== false) {
      return { kind: "disabled", reason: refusalText(landed === null ? "landed_unknown" : "landed") };
    }
    return { kind: "idle" };
  },
  prepare: async (ctx) => {
    const ready = await checkFollowMe(ctx.droneId);
    return ready.ok ? { ok: true, args: { altitudeM: ready.altitudeM } } : ready;
  },
  activate: async (ctx, args) => {
    if (args?.altitudeM === undefined) return { success: false, resultCode: -1, message: "refusal.bad_args" };
    const started = await startFollowMe(ctx.droneId, args.altitudeM);
    return started.ok
      ? { success: true, resultCode: 0, message: "" }
      : { success: false, resultCode: -1, message: started.reason };
  },
  deactivate: async () => stopFollowMe(),
};
