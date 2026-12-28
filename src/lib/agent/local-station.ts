/**
 * @module agent/local-station
 * @description The ground station that may run on this very computer: where it
 * answers, and whether this page may ask it unprompted.
 * @license GPL-3.0-only
 */

import { isLoopbackHost } from "@/lib/nodes/loopback";
import { isElectron } from "@/lib/utils";

/** Where a ground station served from this computer answers. */
export const LOCAL_GROUND_STATION_URL = "http://127.0.0.1:8080";

/** Whether this page is served from this computer (or is the desktop app), in
 * which case a probe of the local agent costs nothing and needs no permission
 * prompt. On the hosted site the probe waits for the button, because the
 * browser's private-network prompt should follow a user gesture and a visitor
 * with no agent should never see it. */
export function shouldAutoProbeLocal(): boolean {
  if (isElectron()) return true;
  if (typeof window === "undefined") return false;
  return isLoopbackHost(window.location.origin);
}
