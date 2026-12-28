"use client";

/**
 * @module PilotStreamBridge
 * @description Always-mounted opener of the selected drone's pilot stream
 * (`WS /api/v1/pilot/stream`, ticket scope `pilot.control`), at the drone
 * itself or at the ground station that carries it (`pilotStreamTarget`). The
 * stream carries this surface's sticks and flight actions to the drone's
 * pilot and brings back the pilot state. Renders null; inert in demo (the
 * demo pilot answers in its place).
 * @license GPL-3.0-only
 */

import { useEffect, useMemo } from "react";

import { connectPilotStream } from "@/lib/input/pilot-stream";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { pilotStreamTarget } from "@/lib/agent/pilot-stream-target";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";

export function PilotStreamBridge() {
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const nodes = useLocalNodesStore((s) => s.nodes);
  const bases = useLiveBaseStore((s) => s.base);
  const fleets = useFleetMembersStore((s) => s.byGround);
  const slots = useFleetSlotsStore((s) => s.byGround);

  const target = useMemo(
    () => {
      const deviceId = droneId ? deviceIdFromNodeId(droneId) : null;
      return deviceId ? pilotStreamTarget(deviceId) : null;
    },
    // The stores are the reactive trigger; the resolver reads them itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [droneId, nodes, bases, fleets, slots],
  );

  const agentUrl = target?.agentUrl ?? null;
  const apiKey = target?.apiKey ?? null;
  const deviceId = target?.deviceId ?? null;
  const blocked = target?.blocked ?? null;

  useEffect(() => {
    if (!droneId || !agentUrl) return;
    const conn = connectPilotStream({ droneId, agentUrl, apiKey, deviceId, blocked });
    return () => conn.close();
  }, [droneId, agentUrl, apiKey, deviceId, blocked]);

  return null;
}
