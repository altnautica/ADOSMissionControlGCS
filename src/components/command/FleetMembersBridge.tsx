"use client";

/**
 * @module FleetMembersBridge
 * @description Reads the fleet table of every ground station this browser is
 * paired with into `fleet-members-store`: every second while a screen shows it,
 * every five otherwise. Each station has a poll of its own, so one that does
 * not answer never holds back another's drones. Renders null.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect } from "react";
import { usePoll } from "@/hooks/use-poll";
import { getFleetMembers } from "@/lib/api/ground-station/fleet-members";
import { useDemoFleetStore } from "@/stores/demo-fleet-store";
import { fleetContext, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

const LIVE_POLL_MS = 1000;
const IDLE_POLL_MS = 5000;
/** Slower in a hidden page, but never off: the drones' presence and their
 * flight links live on these rows. */
const HIDDEN_POLL_MS = 30_000;

/** The device ids of the ground stations, as one string that changes only when
 * the set does. */
const stationIds = (nodes: readonly { deviceId: string; profile?: string }[]) =>
  nodes.filter((n) => n.profile === "ground-station").map((n) => n.deviceId).join("\n");

function StationPoll({ groundDeviceId }: { groundDeviceId: string }) {
  const live = useFleetMembersStore((s) => s.watchers > 0);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const ctx = fleetContext(groundDeviceId);
      const doc = ctx && (await getFleetMembers(ctx).catch(() => null));
      if (!signal.aborted) useFleetMembersStore.getState().setGround(groundDeviceId, doc);
    },
    [groundDeviceId],
  );
  usePoll({ fn: read, intervalMs: live ? LIVE_POLL_MS : IDLE_POLL_MS, hiddenIntervalMs: HIDDEN_POLL_MS });
  return null;
}

export function FleetMembersBridge() {
  const local = useLocalNodesStore((s) => stationIds(s.nodes));
  const demo = useDemoFleetStore((s) => stationIds(s.agents));
  const ids = `${local}\n${demo}`;

  useEffect(() => {
    useFleetMembersStore.getState().retainGrounds(new Set(ids.split("\n")));
  }, [ids]);

  return [...new Set(ids.split("\n"))]
    .filter(Boolean)
    .map((groundDeviceId) => <StationPoll key={groundDeviceId} groundDeviceId={groundDeviceId} />);
}
