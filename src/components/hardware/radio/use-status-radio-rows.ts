"use client";

/**
 * @module hardware/radio/use-status-radio-rows
 * @description Every fleet status row that carries a radio block, named by its
 * node's pairing record.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import type { RadioState } from "@/lib/api/ground-station/types";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import type { StatusRadioRow } from "./status-radio";

export function useStatusRadioRows(): StatusRadioRow[] {
  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  return useMemo(
    () =>
      Object.values(nodeStatuses).map((st) => {
        const node = localNodes.find((n) => n.deviceId === st.deviceId);
        return {
          status: {
            deviceId: st.deviceId,
            radio: (st.radio ?? undefined) as RadioState | undefined,
            updatedAt: st.updatedAt,
            peers: [st.peerDeviceId, ...(st.linkedPeers ?? []).map((p) => p.deviceId)].filter((p) => p != null),
          },
          drone: { deviceId: st.deviceId, name: node?.name, mdnsHost: node?.mdnsHost },
        };
      }),
    [nodeStatuses, localNodes],
  );
}
