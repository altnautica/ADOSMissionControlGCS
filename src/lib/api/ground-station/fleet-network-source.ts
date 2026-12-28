/**
 * @module api/ground-station/fleet-network-source
 * @description Resolves the client that reads and sets the two Wi-Fi networks a
 * fleet can use: the station's hotspot and the operator's router.
 *
 * Off demo this is exactly `groundStationApiFromAgent`. In demo that returns
 * null (the demo agent URL has no ground-station REST endpoint), so the demo
 * installs in-memory stations here instead, one for each station's address;
 * they live under `src/mock/` and reach this module only through the demo seed,
 * so no production path imports demo data.
 * @license GPL-3.0-only
 */

import { isDemoMode } from "@/lib/utils";
import { groundStationApiFromAgent, type GroundStationApi } from "../ground-station-api";

export type FleetNetworkApi = Pick<GroundStationApi, "baseUrl" | "getNetwork" | "getFleetRouter" | "setFleetRouter">;

let demoStations: ((baseUrl: string) => FleetNetworkApi) | null = null;

/** Install (or clear) the demo stations. Called only by the demo. */
export function setDemoFleetNetworks(stations: ((baseUrl: string) => FleetNetworkApi) | null): void {
  demoStations = stations;
}

/** The client for the station at `agentUrl`, null without an address. */
export function fleetNetworkApi(agentUrl: string | null, apiKey: string | null): FleetNetworkApi | null {
  // DEMO-MODE BRANCH (gated on isDemoMode, real fleets unaffected).
  if (isDemoMode()) return agentUrl ? (demoStations?.(agentUrl) ?? null) : null;
  return groundStationApiFromAgent(agentUrl, apiKey);
}
