"use client";

/**
 * @module home/GroundStationReads
 * @description Keeps a ground station's radio, mesh and uplink readings current
 * while its home page is open. Their other writers are the Radio, Mesh and
 * Network tabs, so without this the page would show what those last left.
 * Renders nothing.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useLoraStore } from "@/stores/ground-station/lora-store";
import { useGroundStationPoll } from "../nodes/ground-station/use-gs-poll";
import { GroundStationLoraChip } from "../nodes/ground-station/lora/LoraOverviewChip";
import { useNodeDirectAgent } from "../settings/use-node-direct-agent";
import { GroundStationLinkCard } from "../shared/GroundStationLinkCard";

/** Cadence of the summary poll; the cards age out after a few misses. */
const GS_SUMMARY_POLL_MS = 3000;

/** Whether this node itself advertises a LoRa lane, read from its own
 * remembered capabilities so another node's flag cannot gate it. */
function useAdvertisesLora(nodeDeviceId: string | null): boolean {
  return useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId)?.lora === true);
}

export function GroundStationReads({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const direct = useNodeDirectAgent(nodeDeviceId);
  const loraAdvertised = useAdvertisesLora(nodeDeviceId);
  // A failed status read drops the link snapshot rather than leaving the last
  // one standing; every other slice keeps its refresh stamp and ages out.
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  const loadStatus = useGroundStationStore((s) => s.loadStatus);
  const invalidateLinkHealth = useGroundStationStore((s) => s.invalidateLinkHealth);
  const loadRole = useGroundStationStore((s) => s.loadRole);
  const loadMesh = useGroundStationStore((s) => s.loadMesh);
  const loadNetwork = useGroundStationStore((s) => s.loadNetwork);
  const loadLora = useLoraStore((s) => s.load);
  useGroundStationPoll(agentUrl, apiKey, GS_SUMMARY_POLL_MS, async (api, live) => {
    try {
      const gs = await api.getStatus();
      // Another node's page is open now: its status must not read as this one's.
      if (!live()) return;
      loadStatus(
        {
          paired_drone: gs.paired_drone ?? null,
          profile: gs.profile ?? "unconfigured",
          uplink_active: gs.uplink_active ?? null,
          pair_rearm: gs.pair_rearm ?? null,
        },
        gs.link_health,
      );
    } catch (err) {
      if (!live()) return;
      invalidateLinkHealth(err instanceof Error ? err.message : "status read failed");
      throw err;
    }
    await loadRole(api);
    if (!live()) return;
    await loadMesh(api);
    if (!live()) return;
    await loadNetwork(api);
    // The LoRa chip's governor state, only on a node that advertises the lane.
    if (loraAdvertised && live()) await loadLora(api);
  });

  // Uplink health (ok / degraded / down) and the failover log arrive only on
  // the uplink event stream; the REST network read does not carry them, so
  // subscribe while the overview is mounted.
  const subscribeUplinkWs = useGroundStationStore((s) => s.subscribeUplinkWs);
  useEffect(() => {
    const api = groundStationApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    return subscribeUplinkWs(api);
  }, [agentUrl, apiKey, subscribeUplinkWs]);

  return null;
}

/** The radio link as a panel, with the LoRa governor's state when it has one. */
export function GroundLinkPanel({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const direct = useNodeDirectAgent(nodeDeviceId);
  const loraAdvertised = useAdvertisesLora(nodeDeviceId);
  return (
    <GroundStationLinkCard
      nodeDeviceId={nodeDeviceId}
      lora={
        loraAdvertised && (
          <GroundStationLoraChip agentUrl={direct?.agentUrl ?? null} apiKey={direct?.apiKey ?? null} />
        )
      }
    />
  );
}
