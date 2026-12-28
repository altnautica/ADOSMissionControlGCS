/**
 * @module agent/fleet-carried
 * @description What a ground station's fleet table says of one drone, in the
 * terms the relayed nodes, their flight links and their video need. Pure.
 * @license GPL-3.0-only
 */

import { agentMediaBase } from "@/lib/agent/video-url";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import { whepUrlFor } from "@/lib/video/webrtc/whep";
import type { GroundFleet } from "@/stores/ground-station/fleet-members-store";

/**
 * Epoch ms the drone was last heard, by this browser's clock, or null when the
 * station never heard it. A station that names a link hears the drone now, so
 * its answer dates the drone; the station's own time counts only once the link
 * is gone, and never past that answer, as the two clocks may disagree.
 */
export function memberHeardAt(member: FleetMember, fleet: GroundFleet): number | null {
  if (member.bearer !== "none") return fleet.fetchedAt;
  return member.last_seen_ms === null ? null : Math.min(member.last_seen_ms, fleet.fetchedAt);
}

/** The drone's always-on stream at the station that carries it, or null while
 * it has no link or no stream there. */
export function memberVideoUrl(
  member: FleetMember,
  groundDeviceId: string,
  groundIp: string | undefined,
): string | null {
  if (member.bearer === "none" || !member.video.grid_path) return null;
  const base = agentMediaBase(groundDeviceId, groundIp);
  return base && whepUrlFor(`${base}/whep`, member.video.grid_path);
}
