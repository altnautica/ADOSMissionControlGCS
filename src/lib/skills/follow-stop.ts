/**
 * @module skills/follow-stop
 * @description Stopping the follow and releasing its target. A stop is always
 * written (`active = false`), whatever this window last heard of the follow: a
 * socket that has just come back knows nothing yet, and a toggle would then
 * start the follow it was asked to stop. It takes the same reach as every
 * plugin config write, a ground station's relay included.
 *
 * @license GPL-3.0-only
 */

import { FOLLOW_ME_PLUGIN_ID } from "@/hooks/use-nav-feed";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { specString } from "@/lib/cockpit/spec-strings";
import { FOLLOW_MODE_FORGET_MS } from "@/lib/hud/follow-chrome";
import type { FollowState } from "@/lib/hud/nav-types";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { useSelectedTargetStore } from "@/stores/selected-target-store";

import { writePluginConfigValue } from "./plugin-config-writer";
import { pluginSkillId } from "./plugin-skills";
import { useSkillRegistry } from "./registry";
import type { SkillContext } from "./types";

/** The follow's last report on a drone and how old it is. */
export function followReport(droneId: string, now: number = Date.now()): { follow: FollowState | null; ageMs: number } {
  const entry = useNavStreamStore.getState().byDrone[droneId]?.follow;
  return { follow: entry?.data ?? null, ageMs: entry ? now - entry.receivedAt : Infinity };
}

/** Switch the follow off. Resolves false, and says why, when the drone did not
 * take it. */
export async function stopFollowing(droneId: string, notify: SkillContext["notify"]): Promise<boolean> {
  let reason: string;
  try {
    const sent = await writePluginConfigValue({
      droneId: deviceIdFromNodeId(droneId) ?? droneId,
      pluginId: FOLLOW_ME_PLUGIN_ID,
      key: "active",
      value: false,
    });
    if (sent) return true;
    reason = specString("alert.agent_unreachable");
  } catch (e) {
    reason = e instanceof Error ? e.message : String(e);
  }
  notify(specString("follow.stop_failed", { reason }), "error");
  return false;
}

/**
 * Release the drone's target and stop the follow that flies on it. While a
 * follow is reported running the target stays shown until the drone took the
 * stop, so a released chip never sits over a drone that is still following.
 */
export async function releaseTarget(droneId: string, notify: SkillContext["notify"]): Promise<void> {
  const { follow, ageMs } = followReport(droneId);
  const running = follow !== null && follow.phase !== "idle" && ageMs <= FOLLOW_MODE_FORGET_MS;
  const drop = () => {
    const store = useSelectedTargetStore.getState();
    if (store.designated?.droneId === droneId) store.release();
  };
  if (!running) drop();
  const installed = useSkillRegistry.getState().skills.has(pluginSkillId(FOLLOW_ME_PLUGIN_ID, "follow-me"));
  if (!running && !installed) return;
  if ((await stopFollowing(droneId, notify)) && running) drop();
}
