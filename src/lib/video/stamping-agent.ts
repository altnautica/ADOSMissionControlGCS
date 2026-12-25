/**
 * @module video/stamping-agent
 * @description Which agent wrote the capture stamps in the video on screen, and
 * how this page reaches it.
 *
 * Every stamp is the wall clock of the drone that encoded the frame. A ground
 * station relays those frames untouched, so its own clock says nothing about
 * them: with a ground station focused, the stamping agent is the drone whose
 * video the station serves.
 *
 * @license GPL-3.0-only
 */

import { resolveLanAgent } from "@/lib/agent/resolve-agent";
import { relayProxyBaseUrl } from "@/lib/nodes/relay-reach";

export interface StampingAgent {
  /** The drone's device id; null when a hand-typed address has none yet. */
  deviceId: string | null;
  baseUrl: string;
  apiKey: string | null;
  /** The base is a ground station's relay prefix, reached over the radio. */
  relay: boolean;
}

/** The focused agent connection. `relay`: its base is already a relay prefix. */
export interface FocusedAgent {
  nodeDeviceId: string | null;
  agentUrl: string | null;
  apiKey: string | null;
  relay: boolean;
}

/**
 * Resolve the stamping agent, or null when it is not known or not reachable.
 *
 * @param servedDroneId the drone whose video the focused ground station serves,
 *   null while unknown. Read only when `isGroundStation` is set.
 */
export function resolveStampingAgent(
  focus: FocusedAgent,
  isGroundStation: boolean,
  servedDroneId: string | null,
): StampingAgent | null {
  const { nodeDeviceId, agentUrl, apiKey, relay } = focus;
  if (!agentUrl) return null;
  if (!isGroundStation) return { deviceId: nodeDeviceId, baseUrl: agentUrl, apiKey, relay };
  if (!servedDroneId) return null;

  // A drone paired here answers directly; the radio adds delay and airtime.
  const direct = resolveLanAgent(servedDroneId);
  if (direct) {
    return { deviceId: servedDroneId, baseUrl: direct.agentUrl, apiKey: direct.apiKey, relay: false };
  }
  return {
    deviceId: servedDroneId,
    baseUrl: relayProxyBaseUrl({ baseUrl: agentUrl, apiKey: apiKey ?? "", peerDeviceId: servedDroneId }),
    apiKey,
    relay: true,
  };
}
