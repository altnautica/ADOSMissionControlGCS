/**
 * @module FleetDetectionsWs
 * @description One socket per ground station that carries the detections of
 * every drone behind it (`WS /api/v1/ground-station/fleet/detections/ws`).
 * Each frame is `{device_id, batch}`, where `batch` is the drone's own wire
 * batch, so it is stored through the same `ingestWireBatch` a directly paired
 * drone's feed uses.
 *
 * The station keeps every drone's detector running while a client is connected,
 * so the caller holds this open only while a view shows detections.
 * @license GPL-3.0-only
 */

import type { RequestContext } from "@/lib/api/ground-station/request";
import { subscribeWebSocket } from "@/lib/api/ground-station/ws";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import {
  ingestWireBatch,
  type VisionDetectionsConnection,
  type WireDetectionBatch,
} from "@/lib/agent/vision-detections-ws";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";

/** A frame's drone and batch, or null when it is not a fleet frame. */
function parseFrame(raw: unknown): { deviceId: string; batch: WireDetectionBatch } | null {
  if (!raw || typeof raw !== "object" || !("device_id" in raw) || !("batch" in raw)) return null;
  const { device_id: deviceId, batch } = raw;
  if (typeof deviceId !== "string" || !batch || typeof batch !== "object" || Array.isArray(batch)) return null;
  return { deviceId, batch };
}

/**
 * Feed the detection store from `groundDeviceId`'s fleet socket until `close()`.
 * A frame for a drone the station does not list is ignored, and a drone that
 * leaves the fleet has its boxes dropped at once.
 */
export function connectFleetDetections(groundDeviceId: string, ctx: RequestContext): VisionDetectionsConnection {
  const membersNow = () => useFleetMembersStore.getState().byGround[groundDeviceId]?.doc.members;
  const isMember = (deviceId: string) => membersNow()?.some((m) => m.device_id === deviceId) ?? false;
  /** Drones with anything in the store from this socket, by device id. */
  const fed = new Set<string>();

  const drop = (deviceId: string) => {
    fed.delete(deviceId);
    useVisionDetectionsStore.getState().clearBatch(nodeIdForDevice(deviceId));
  };

  const unsubscribeSocket = subscribeWebSocket<unknown>({
    ctx,
    path: "/api/v1/ground-station/fleet/detections/ws",
    scope: "vision.detections",
    onEvent: (raw) => {
      const frame = parseFrame(raw);
      if (!frame || !isMember(frame.deviceId)) return;
      // Recorded even when the batch is refused: that flags the drone's
      // version, which leaves the store with the drone too.
      fed.add(frame.deviceId);
      ingestWireBatch(nodeIdForDevice(frame.deviceId), frame.batch);
    },
    // A backward frame time on the next connection is a restarted drone, not a
    // late frame.
    onClose: () => {
      const { markReconnect } = useVisionDetectionsStore.getState();
      for (const deviceId of fed) markReconnect(nodeIdForDevice(deviceId));
    },
    peerSendsKeepalive: true,
  });

  let members = membersNow();
  const unsubscribeMembers = useFleetMembersStore.subscribe(() => {
    const next = membersNow();
    if (next === members) return;
    members = next;
    for (const deviceId of fed) if (!isMember(deviceId)) drop(deviceId);
  });

  return {
    close: () => {
      unsubscribeSocket();
      unsubscribeMembers();
      for (const deviceId of fed) drop(deviceId);
    },
  };
}
