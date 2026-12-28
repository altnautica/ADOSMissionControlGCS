/**
 * @module ground-station/links/link-health
 * @description How a drone's link to its ground station is judged, so its seat
 * on the hotspot card and its row in the table always agree. A figure nobody
 * read judges nothing.
 * @license GPL-3.0-only
 */

import type { StatThresholds, StatTone } from "@/components/ui/stat";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";

/** Below these a 5 GHz client drops to its slow rates, then off the network, dBm. */
const SIGNAL: StatThresholds = { warn: -72, crit: -80 };
/** Share of frames sent again, percent. */
export const RETRY: StatThresholds = { warn: 15, crit: 30 };

export function signalTone(dbm: number | null): StatTone {
  if (dbm === null) return "muted";
  if (dbm <= SIGNAL.crit) return "error";
  return dbm <= SIGNAL.warn ? "warning" : "default";
}

export type LinkLevel = "good" | "weak" | "poor" | "none";

export function linkLevel(member: FleetMember): LinkLevel {
  if (member.bearer === "none") return "none";
  const signal = signalTone(member.signal_dbm);
  const retry = member.retry_pct ?? 0;
  if (signal === "error" || retry > RETRY.crit) return "poor";
  return signal === "warning" || retry > RETRY.warn ? "weak" : "good";
}
