/**
 * @module hooks/use-suggested-region
 * @description The operating region to suggest for a node whose radio reports
 * none: the one set on it from here before (a re-flash clears it), else the
 * region the operator chose in setup. A suggestion only fills a picker or an
 * offer; it is never written without a press.
 * @license GPL-3.0-only
 */

import { reportedRegion } from "@/lib/operating-region";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useSettingsStore } from "@/stores/settings-store";

/** Null when the node has a region, has not described its radio, or the
 * operator chose unrestricted for it or in setup. */
export function useSuggestedRegion(nodeDeviceId: string | null): string | null {
  const operatorRegion = useSettingsStore((s) => s.operatorRegion);
  const hasNone = useAgentCapabilitiesStore(
    (s) => reportedRegion(selectDeviceCapabilities(s, nodeDeviceId)?.radio) === null,
  );
  const setBefore = useLocalNodesStore((s) =>
    nodeDeviceId === null ? undefined : s.nodes.find((n) => n.deviceId === nodeDeviceId)?.region,
  );
  if (!hasNone) return null;
  return setBefore === undefined ? operatorRegion : setBefore;
}
