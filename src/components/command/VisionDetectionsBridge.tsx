"use client";

/**
 * @module VisionDetectionsBridge
 * @description Always-mounted, route-agnostic opener of the detection feeds.
 * Renders nothing visible and is not mounted in demo mode, where the mock
 * stream feeds the store.
 *
 * Two kinds of feed fill the same store:
 *  - A drone behind a ground station: one socket per station carries every
 *    drone's boxes. It is open only while a view shows detections for one of
 *    that station's drones (`detection-watch-store`), because the station runs
 *    every drone's detector while a client is connected. It does not depend on
 *    which link carries the drone.
 *  - The selected drone, when no ground station lists it: its own socket, at
 *    the address and key it is paired with in this browser.
 *
 * A plain-HTTP address an https page cannot reach is never dialled; a node
 * published at its Tailscale HTTPS address is.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";

import { connectFleetDetections } from "@/lib/agent/fleet-detections-ws";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { resolveLanAgentUrl, resolvePairedApiKey } from "@/lib/agent/resolve-agent";
import { connectVisionDetections } from "@/lib/agent/vision-detections-ws";
import { targetRoute } from "@/lib/nodes/target-reach";
import { useDetectionWatchStore } from "@/stores/detection-watch-store";
import { useDroneManager } from "@/stores/drone-manager";
import { fleetContext, memberOf, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";

/** The two stores a node's address and key are resolved from. */
function subscribeReach(onChange: () => void): () => void {
  const stops = [useLocalNodesStore.subscribe(onChange), useLiveBaseStore.subscribe(onChange)];
  return () => stops.forEach((stop) => stop());
}

/** Holds one ground station's fleet detection socket while mounted. */
function FleetDetectionsFeed({ groundDeviceId }: { groundDeviceId: string }) {
  const ctx = useSyncExternalStore(
    subscribeReach,
    () => fleetContext(groundDeviceId),
    () => null,
  );
  useEffect(() => {
    if (!ctx || targetRoute(ctx.baseUrl) === "blocked") return;
    const conn = connectFleetDetections(groundDeviceId, ctx);
    return () => conn.close();
  }, [groundDeviceId, ctx]);
  return null;
}

/** Holds the selected drone's own socket while no ground station lists it. */
function useDirectDetections(): void {
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  // The trigger for the resolvers, which read the store: the feed reconnects
  // the moment the node's address or key appears or changes.
  const nodes = useLocalNodesStore((s) => s.nodes);
  const deviceId = deviceIdFromNodeId(selectedDroneId);
  const behindStation = useFleetMembersStore(() => deviceId !== null && memberOf(deviceId) !== null);

  const { agentUrl, apiKey } = useMemo(
    () =>
      deviceId === null || behindStation
        ? { agentUrl: null, apiKey: null }
        : { agentUrl: resolveLanAgentUrl(deviceId), apiKey: resolvePairedApiKey(deviceId) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deviceId, behindStation, nodes],
  );

  useEffect(() => {
    if (!selectedDroneId || !agentUrl) return;
    const conn = connectVisionDetections({ droneId: selectedDroneId, agentUrl, apiKey });
    return () => conn.close();
  }, [selectedDroneId, agentUrl, apiKey]);
}

export function VisionDetectionsBridge() {
  useDirectDetections();
  const watched = useDetectionWatchStore((s) => s.watched);
  const grounds = useFleetMembersStore(
    useShallow(() => [
      ...new Set(Object.keys(watched).flatMap((deviceId) => memberOf(deviceId)?.groundDeviceId ?? [])),
    ].sort()),
  );
  return grounds.map((id) => <FleetDetectionsFeed key={id} groundDeviceId={id} />);
}
