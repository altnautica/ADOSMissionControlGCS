/**
 * Land skill — commands a landing at the current position; on a fixed-wing
 * the pilot flies the mission's landing sequence, or returns home and
 * circles, and the confirm says which. One-shot, armed-only, hold-to-confirm.
 * Requires autonomous nav. A last-resort command: on a stale link it stays
 * fireable and is sent blind, with a stale-link warning.
 *
 * @module skills/builtins/land
 * @license GPL-3.0-only
 */

import { landActionKeys, type LandAction } from "@/lib/hud/cockpit-frames";
import { useNavStreamStore } from "@/stores/nav-stream-store";

import type { Skill } from "../types";
import { noteModeOnSuccess } from "../flight-facts";
import { disabledIfNoLink, pilotActionResult, pilotLive, REASON, specConfirm, viaPilot } from "./_shared";

const CONFIRM = specConfirm("land", "danger");

/** What Land does on this vehicle now, from a fresh pilot. */
function freshLandAction(droneId: string): LandAction | null {
  if (!pilotLive(droneId)) return null;
  return useNavStreamStore.getState().byDrone[droneId]?.pilot?.data?.landAction ?? null;
}

export const landSkill: Skill = {
  id: "land",
  label: "skills.land",
  icon: "ArrowDownToLine",
  category: "flight",
  source: "builtin",
  toggle: false,
  armRequirement: "armed",
  requiresAutonomousNav: true,
  confirm: CONFIRM,
  confirmFor: (_args, ctx) => {
    const words = landActionKeys(ctx ? freshLandAction(ctx.droneId) : null);
    return CONFIRM && words ? { ...CONFIRM, title: words.label, message: words.message } : CONFIRM;
  },
  getState: (ctx) => {
    // The shared spec disables Land on a stale link, with the reason.
    const noLink = disabledIfNoLink(ctx);
    if (noLink) return ctx.linkStale ? { kind: "disabled", reason: REASON.linkStaleDisabled } : noLink;
    if (ctx.armState === "disarmed") {
      return { kind: "disabled", reason: REASON.notArmed };
    }
    return { kind: "idle" };
  },
  // The vehicle's answer goes back to the dispatcher, which surfaces a
  // refusal and spends nothing on it.
  activate: async (ctx) =>
    noteModeOnSuccess(ctx.droneId, "LAND", viaPilot(ctx) ? pilotActionResult("land") : ctx.protocol?.land()),
};
