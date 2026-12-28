/**
 * @module video/tier-label
 * @description The `fleetVideo` message that names each video tier, so a tier
 * reads the same wherever it is shown or chosen.
 * @license GPL-3.0-only
 */

import type { VideoTier } from "@/lib/api/ground-station/fleet-members";

export const TIER_LABEL = {
  main: "tierMain",
  grid: "tierGrid",
  low: "tierLow",
  thumb: "tierThumb",
} as const satisfies Record<VideoTier, string>;
