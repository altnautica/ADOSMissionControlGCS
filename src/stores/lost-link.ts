/**
 * @module stores/lost-link
 * @description What a drone's node row keeps when its session closes without
 * anyone asking. The session, its telemetry and its FC sub-state all go; the
 * registry's `lostLink` stays, and the cockpit alerts, the link cell, the maps
 * and the fleet rows read it. It ends when a session attaches again
 * (`attachFc`) or the operator lets the drone go.
 * @license GPL-3.0-only
 */

import { sameEndpoint, type ConnectionMeta } from "@/lib/connection-meta";
import { useNodeRegistryStore } from "./node-registry";
import type { ManagedDrone } from "./drone-manager";

/** Keep what is known of `drone`, before its session is torn down. */
export function noteLostLink(drone: ManagedDrone): void {
  const registry = useNodeRegistryStore.getState();
  const fc = registry.getEntry(drone.id)?.fc;
  const position = fc?.position;
  registry.noteLostLink(drone.id, {
    at: Date.now(),
    armedAtLoss: fc?.armedAt !== undefined,
    armedAt: fc?.armedAt,
    // 0,0 is the autopilot's "no position estimate yet", not a place.
    lastPosition: position && (position.lat !== 0 || position.lon !== 0) ? { ...position } : null,
    lastHeartbeat: fc?.lastHeartbeat ?? 0,
    name: drone.name,
    frameType: fc?.frameType ?? drone.vehicleInfo.vehicleClass,
    endpoint: drone.connectionMeta,
  });
}

/** Lost drones with no agent row whose endpoint a new link now reaches: the
 * operator connected to that same link again under a new id. */
export function lostDronesAt(meta: ConnectionMeta, exceptId: string): string[] {
  return Object.values(useNodeRegistryStore.getState().nodes)
    .filter(
      (n) =>
        n.nodeId !== exceptId &&
        n.presence.sources.length === 0 &&
        n.lostLink?.endpoint !== undefined &&
        sameEndpoint(n.lostLink.endpoint, meta),
    )
    .map((n) => n.nodeId);
}

/** Forget every lost link: the whole fleet was torn down. */
export function clearLostLinks(): void {
  const registry = useNodeRegistryStore.getState();
  for (const node of Object.values(registry.nodes)) {
    if (node.lostLink) registry.clearLostLink(node.nodeId);
  }
}
