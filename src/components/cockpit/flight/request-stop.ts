/**
 * @module cockpit/flight/request-stop
 * @description The emergency stop's one entry point, shared by the top bar's
 * STOP and the one that stands in for it when the bar cannot be drawn.
 * @license GPL-3.0-only
 */

import layoutSpec from "@/lib/cockpit-spec/layout.json";
import { activate, buildSkillContext, useSkillRegistry } from "@/lib/skills";
import { useDroneManager } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";

export const STOP_HOLD_MS = layoutSpec.holds_ms.stop;

/** The name the stop's confirm names the drone by. */
function stopTargetName(droneId: string): string {
  const managed = useDroneManager.getState().drones.get(droneId);
  if (managed?.name) return managed.name;
  return useNodeRegistryStore.getState().getEntry(droneId)?.presence?.name ?? droneId;
}

/**
 * Open the emergency stop's hold-to-confirm, whatever the vehicle state, and
 * hand the confirmed stop to the dispatcher (which re-reads the vehicle and
 * refuses with the reason when it cannot be sent).
 */
export async function requestStop(droneId: string): Promise<void> {
  const policy = useSkillRegistry.getState().skills.get("kill")?.confirm;
  if (!policy) return;
  const ctx = buildSkillContext(droneId);
  const confirmed = await ctx.confirm({
    ...policy,
    holdMs: STOP_HOLD_MS,
    values: { ...policy.values, drone: stopTargetName(droneId) },
  });
  if (!confirmed) return;
  await activate("kill", { ...buildSkillContext(droneId), confirm: async () => true });
}
