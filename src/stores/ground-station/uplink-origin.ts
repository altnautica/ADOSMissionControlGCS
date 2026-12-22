/**
 * @module stores/ground-station/uplink-origin
 * @description Which node the network slices belong to. The access point,
 * network snapshot, modem, uplink and Ethernet values are one node's; naming
 * another node drops them at once, and an answer from a node that is no longer
 * the named one is discarded, so one ground station's network never shows (or
 * is saved) under another's name.
 * @license GPL-3.0-only
 */

import type { GroundStationApi } from "@/lib/api/ground-station-api";
import { INITIAL_UPLINK, INITIAL_WIFI_SCAN } from "./initial-state";
import type { GroundStationState } from "./state";

type Set = (partial: Partial<GroundStationState>) => void;
type Get = () => GroundStationState;

/** Point the network slices at `api`'s node. */
export function claimUplink(api: GroundStationApi, set: Set, get: Get): void {
  if (get().uplinkFor === api.baseUrl) return;
  set({
    uplinkFor: api.baseUrl,
    network: null,
    ap: null,
    modem: null,
    ethernetConfig: null,
    uplink: INITIAL_UPLINK,
    wifiScan: INITIAL_WIFI_SCAN,
    lastError: null,
  });
}

/** Whether the network slices still belong to `api`'s node. */
export function ownsUplink(api: GroundStationApi, get: Get): boolean {
  return get().uplinkFor === api.baseUrl;
}
