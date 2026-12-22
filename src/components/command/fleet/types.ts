/**
 * @module fleet/types
 * @description Shared types and helpers for fleet sidebar sub-components.
 * @license GPL-3.0-only
 */

import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { selectNodeLiveness, type CommandAgentLiveness } from "@/lib/nodes/presence";

/** How live a fleet row's node is: the one answer every fleet surface shows. */
export function droneLiveness(
  drone: Pick<FleetNodeEntry, "_id" | "lastSeen" | "isDirectFc">,
): CommandAgentLiveness {
  return selectNodeLiveness(drone._id, drone);
}
