/**
 * @module mock/swarm-stop
 * @description The demo swarm's latched stop: what `POST /api/swarm/stop` and
 * `/api/swarm/resume` do on the simulated bus. Every drone the bus hears takes
 * them; the one that went silent takes nothing, so the demo shows a slot that
 * stays not confirmed.
 *
 * Demo only: loaded on demand, never in a production bundle.
 *
 * @license GPL-3.0-only
 */

import type { SwarmStopAnswer, SwarmVerb } from "@/lib/swarm/stop-lanes";
import { OFFLINE_ID } from "./swarm-fleet";

let stop = { latched: false, epoch: 1 };
/** What the silent drone held when it was last heard. */
const SILENT_STOP = { latched: false, epoch: 1 };

/** The stop state one drone beacons, or the ground station's own (`null`). */
export function demoSwarmStop(deviceId: string | null): { latched: boolean; epoch: number } {
  return deviceId === OFFLINE_ID ? SILENT_STOP : stop;
}

/** One node's answer to a stop or a resume; the silent drone never answers. */
export async function demoSwarmPost(verb: SwarmVerb, deviceId: string | null): Promise<SwarmStopAnswer> {
  demoSwarmReach(deviceId);
  const latched = verb === "stop";
  // The press reaches many nodes at once: only the first one changes the fleet.
  if (stop.latched !== latched) stop = { latched, epoch: stop.epoch + 1 };
  return { epoch: stop.epoch, onAir: true };
}

/** Throws for the drone the demo fleet cannot reach. */
export function demoSwarmReach(deviceId: string | null): void {
  if (deviceId === OFFLINE_ID) throw new Error("No answer from this drone");
}
