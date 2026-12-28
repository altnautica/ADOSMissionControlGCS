/**
 * @module agent/pilot-stream-target
 * @description Which pilot stream reaches a drone. A drone paired with this
 * browser serves its own. A drone carried by a ground station is flown through
 * the station's stream, whose frames name the drone by its device id; the
 * station picks the link, so a drone that changes link keeps its stream.
 *
 * Only a station with a fleet table takes a drone by name. One without it would
 * send a frame to whichever drone it heard last, so it is sent nothing.
 * @license GPL-3.0-only
 */

import { resolveLanAgentUrl, resolvePairedApiKey } from "@/lib/agent/resolve-agent";
import { TARGET_UNKNOWN } from "@/lib/input/pilot-wire";
import { memberOf } from "@/stores/ground-station/fleet-members-store";
import { slotRowFor, useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";

export interface PilotStreamTarget {
  agentUrl: string;
  apiKey: string | null;
  /** The device id every frame names; null on a drone's own stream, and while
   * `blocked`. */
  deviceId: string | null;
  /** Why the drone cannot be named (a refusal code), or null. */
  blocked: string | null;
}

/** The stream for the drone `deviceId`, or null when this page reaches none. */
export function pilotStreamTarget(deviceId: string): PilotStreamTarget | null {
  const own = resolveLanAgentUrl(deviceId);
  if (own) return { agentUrl: own, apiKey: resolvePairedApiKey(deviceId), deviceId: null, blocked: null };

  const listedBy = memberOf(deviceId)?.groundDeviceId;
  const { byGround } = useFleetSlotsStore.getState();
  const groundDeviceId =
    listedBy ?? Object.keys(byGround).find((id) => slotRowFor(byGround, id, deviceId) !== null);
  const agentUrl = groundDeviceId ? resolveLanAgentUrl(groundDeviceId) : null;
  if (!groundDeviceId || !agentUrl) return null;
  return {
    agentUrl,
    apiKey: resolvePairedApiKey(groundDeviceId),
    deviceId: listedBy ? deviceId : null,
    blocked: listedBy ? null : TARGET_UNKNOWN,
  };
}
