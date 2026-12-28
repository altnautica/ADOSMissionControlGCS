/**
 * @module video/fleet-whep-url
 * @description The WHEP endpoint of one stream a ground station carries for a
 * drone. The station's own front serves every drone's streams by name
 * (`d03-grid`, `d03-main`), so the request goes to the station with the
 * station's key.
 * @license GPL-3.0-only
 */

import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { targetRoute } from "@/lib/nodes/target-reach";
import { whepUrlFor } from "./webrtc/whep";

/** The URL to dial for `path`, or null when there is no stream or this page
 *  cannot reach the station. */
export function fleetWhepUrl(ctx: RequestContext, path: string | null | undefined): string | null {
  if (!path || targetRoute(ctx.baseUrl) === "blocked") return null;
  return whepUrlFor(`${ctx.baseUrl.replace(/\/+$/, "")}/whep`, path);
}

/** The WHEP URLs of the streams a ground station carries for one drone. */
export interface FleetStreams {
  /** The always-on stream. */
  grid: string | null;
  /** The full-quality stream. */
  main: string | null;
}

/** A drone's streams at its station, or null for one on the long-range radio
 *  without streams of its own: the station then serves only the drone it has
 *  selected, on the unnamed camera. */
export function stationStreams(ctx: RequestContext, member: FleetMember): FleetStreams | null {
  const { grid_path, main_path } = member.video;
  if (member.bearer === "rtl" && !grid_path && !main_path) return null;
  return { grid: fleetWhepUrl(ctx, grid_path), main: fleetWhepUrl(ctx, main_path) };
}
