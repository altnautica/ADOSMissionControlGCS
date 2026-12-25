/**
 * @module skills/designate-target
 * @description Locking the vision engine onto a picked target. A pick is sent
 * as the target stands when it is sent (`currentPick`), not as it stood when it
 * was clicked: the operator may have held a confirm since. One that would take
 * a running follow to another subject waits for "Change target?" first, since
 * the drone moves to whatever is locked.
 *
 * @license GPL-3.0-only
 */

import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { VisionAgentError } from "@/lib/agent/vision-client";
import { hasSpecString } from "@/lib/cockpit/spec-strings";
import { refusalText } from "@/lib/hud/refusal";
import { changesFollowed, currentPick } from "@/lib/hud/target-pick";
import { resolveNodeAgentReach, visionClientForReach } from "@/lib/plugins/node-agent-reach";
import { isDemoMode } from "@/lib/utils";
import { freshDetections } from "@/lib/vision/camera-batch";
import { useSelectedTargetStore, type SelectedTarget } from "@/stores/selected-target-store";

import { followReport } from "./follow-stop";
import { PLUGIN_REACH_REQUIRED_REASON } from "./plugin-config-writer";
import { buildSkillContextFor } from "./registry";
import type { ConfirmPolicy, SkillContext } from "./types";

/** Asked before a running follow is moved to another subject. */
export const CHANGE_TARGET_POLICY: ConfirmPolicy = {
  title: "follow.change_target.title",
  message: "follow.change_target.message",
  confirmLabel: "follow.change_target.confirm",
  variant: "primary",
  gesture: "hold",
};

/** Over a radio relay the follow's own report must be this recent. */
export const RELAY_FOLLOW_REPORT_MS = 5000;

/**
 * Whether a target can be locked on this drone from here: at its own address,
 * or through its ground station's relay once the follow's state arrives over
 * it, so nothing is started that this window could not see running.
 */
export function canDesignate(target: Pick<SelectedTarget, "droneId">): boolean {
  if (isDemoMode()) return true;
  const reach = resolveNodeAgentReach(deviceIdFromNodeId(target.droneId) ?? target.droneId);
  if (!reach) return false;
  return reach.peerDeviceId === null || followReport(target.droneId).ageMs <= RELAY_FOLLOW_REPORT_MS;
}

/** Whether locking `target` would take a running follow off its subject. */
export function changesTarget(target: SelectedTarget): boolean {
  const { follow, ageMs } = followReport(target.droneId);
  return changesFollowed(follow, ageMs, target.trackId);
}

/** The target as it stands now, or null when it moved and must be picked again. */
function targetNow(target: SelectedTarget): SelectedTarget | null {
  const now = Date.now();
  const age = target.pickedAt === undefined ? Infinity : now - target.pickedAt;
  const pick = currentPick(target, age, freshDetections(target.droneId, target.cameraId, now));
  return pick && { ...target, ...pick };
}

/**
 * Lock the vision engine's tracker onto a picked target, so any consumer (the
 * follow, a gimbal, …) uses what is locked. Shared by the drag, the reticle,
 * the built-in Designate and every plugin target action. Tells the operator
 * only of a failure; resolves whether the lock took, and then the target is the
 * cockpit's designated one with the track the engine locked. `confirmed` says
 * the operator has just agreed to this pick, so nothing is asked again. Demo
 * mode acknowledges without a network call.
 */
export async function designateTarget(
  target: SelectedTarget,
  notify: SkillContext["notify"],
  { confirmed = false }: { confirmed?: boolean } = {},
): Promise<boolean> {
  if (!canDesignate(target)) {
    notify(PLUGIN_REACH_REQUIRED_REASON, "error");
    return false;
  }
  if (!confirmed && changesTarget(target)) {
    if (!(await buildSkillContextFor(target.droneId).confirm(CHANGE_TARGET_POLICY))) return false;
  }
  const live = targetNow(target);
  if (!live) {
    notify(refusalText("track_gone"), "warning");
    return false;
  }
  if (isDemoMode()) {
    useSelectedTargetStore.getState().setDesignated(live);
    return true;
  }
  const reach = resolveNodeAgentReach(deviceIdFromNodeId(target.droneId) ?? target.droneId);
  if (!reach) {
    notify(PLUGIN_REACH_REQUIRED_REASON, "error");
    return false;
  }
  try {
    const result = await visionClientForReach(reach).designate(live.cameraId, live.bbox, {
      trackId: live.trackId,
      classLabel: live.classLabel || undefined,
      confidence: live.confidence || undefined,
    });
    if (!result.designated) {
      notify("vision.targetActions.designateRejected", "warning");
      return false;
    }
    useSelectedTargetStore.getState().setDesignated({ ...live, trackId: result.trackId ?? live.trackId });
    return true;
  } catch (e) {
    const code = e instanceof VisionAgentError ? e.code : null;
    if (code && hasSpecString(`refusal.${code}`)) notify(refusalText(code), "warning");
    else notify(e instanceof Error ? e.message : "vision.targetActions.designateFailed", "error");
    return false;
  }
}
