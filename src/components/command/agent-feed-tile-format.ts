/**
 * @module agent-feed-tile-format
 * @description What one tile of the video wall shows, as flat values: a tile
 * renders again only when one of them changes. The figures that move every
 * second (rate, frame age) are read by their own small component.
 * @license GPL-3.0-only
 */

import { formatCommandAge, type CommandAgentRole, type CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import type { Bearer, VideoTier } from "@/lib/api/ground-station/fleet-members";
import { agentEffProfile, type EffProfile } from "@/lib/nodes/node-profile";
import type { CommandAgentLiveness } from "@/lib/nodes/presence";
import { linkStateReach, type RadioLinkReach } from "@/lib/nodes/radio-reach";
import type { FleetMemberRef, GroundFleet } from "@/stores/ground-station/fleet-members-store";

/** Profiles that can carry a picture. */
export const VIDEO_PROFILES: Partial<Record<EffProfile, true>> = { drone: true, "ground-station": true };
/** Profiles with a flight controller to draw. */
export const FC_PROFILES: Partial<Record<EffProfile, true>> = { drone: true, "flight-controller": true };

/** A table older than this no longer proves that a drone's video is there. One
 * missed poll does not close a picture that still plays. */
const FLEET_TABLE_MAX_AGE_MS = 10_000;

/**
 * Pick the presentation profile for a fleet tile from the summary, mirroring
 * the node-detail `effectiveNodeProfile` view-model (which keys on a
 * `SurfaceContext` this fleet tile does not have). A `drone`-profile node with
 * a live flight controller but no companion computer (no CPU/Mem/Temp and no
 * camera pipeline) is a bare flight controller, surfaced as its own kind.
 */
export function tileEffProfile(agent: CommandAgentSummary): EffProfile {
  const profile = agentEffProfile(agent.profile);
  if (profile !== "drone") return profile;
  const noCompanion =
    agent.system.cpuPercent == null &&
    agent.system.memoryPercent == null &&
    agent.system.temperature == null;
  if (agent.system.fcReachable && noCompanion && !agent.video.whepUrl) {
    return "flight-controller";
  }
  return "drone";
}

/** Whether the ground station's table says this drone has video to play. */
export function memberPlayable(ref: FleetMemberRef | null, fleet: GroundFleet | undefined, now: number): boolean {
  return (
    ref !== null &&
    fleet !== undefined &&
    now - fleet.fetchedAt <= FLEET_TABLE_MAX_AGE_MS &&
    ref.member.bearer !== "none" &&
    ref.member.video.grid_path !== null
  );
}

/**
 * Where a tile's picture comes from. A drone paired with this browser plays
 * from its own address while it answers; every other fleet member plays through
 * the ground station that lists it.
 */
export function videoSource(
  agent: CommandAgentSummary,
  relayed: boolean,
  playableMember: boolean,
): "station" | "node" | null {
  const node = agent.video.state === "live";
  if (playableMember && (relayed || !node)) return "station";
  return node ? "node" : null;
}

export interface TileModel {
  /** Fleet row id: keys the drone's telemetry and detections. */
  nodeId: string;
  name: string;
  profile: EffProfile;
  liveness: CommandAgentLiveness;
  /** When it was last heard from; null while it is live. */
  heard: string | null;
  source: "station" | "node" | null;
  whepUrl: string | null;
  lastIp: string | undefined;
  /** The link that carries it; "direct" for a node this browser reaches itself,
   * null when that is not a link question. */
  bearer: Bearer | "direct" | null;
  armed: boolean;
  /** Percent; null when not reported. */
  battery: number | null;
  fcMissing: boolean;
  role: CommandAgentRole;
  /** A ground station's own radio link. */
  radio: RadioLinkReach | null;
  /** Its attitude is the better stand-in for a picture than its load. */
  hasLoad: boolean;
}

export function tileModel(
  agent: CommandAgentSummary,
  relayed: boolean,
  ref: FleetMemberRef | null,
  playableMember: boolean,
): TileModel {
  const profile = tileEffProfile(agent);
  const live = agent.liveness === "live";
  const ground = profile === "ground-station";
  const battery = agent.telemetry.batteryRemaining;
  // A ground station's word on an armed drone counts when the drone's own
  // telemetry has not arrived.
  const armed = agent.telemetry.armed ?? ref?.member.armed ?? false;
  const source = videoSource(agent, relayed, playableMember);
  return {
    nodeId: agent.identity.id,
    name: agent.identity.name,
    profile,
    liveness: agent.liveness,
    heard: live ? null : formatCommandAge(agent.lastSeen),
    source,
    whepUrl: agent.video.whepUrl,
    lastIp: agent.identity.lastIp,
    bearer: ref && source !== "node" ? ref.member.bearer : FC_PROFILES[profile] && !relayed ? "direct" : null,
    // Armed is stated only for a node heard from now, never from its last snapshot.
    armed: live && armed,
    battery: battery === null ? null : Math.round(battery),
    fcMissing: profile === "drone" && live && !agent.system.fcReachable,
    role: ground ? agent.role : null,
    radio: ground && live ? (agent.radio ? linkStateReach(agent.radio.state) : "down") : null,
    hasLoad: agent.system.cpuPercent !== null,
  };
}

/** The picture's size per tier, which reads the same in every language. */
export const TIER_LABEL: Record<VideoTier, string> = { main: "720p", grid: "480p", low: "360p", thumb: "180p" };

/** An age in ms as a tile shows it. */
export function formatFrameAge(ms: number): string {
  return ms < 1000 ? `${Math.round(ms / 10) * 10} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatKbps(kbps: number): string {
  return kbps < 1000 ? `${Math.round(kbps)} kbps` : `${(kbps / 1000).toFixed(1)} Mbps`;
}
