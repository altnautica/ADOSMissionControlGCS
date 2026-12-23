/**
 * @module hardware/radio/constants
 * @description Shared constants and small helpers for the WFB-ng radio
 * sub-panels. Pulled out so the per-section components don't have to
 * each redeclare the threshold and label values.
 * @license GPL-3.0-only
 */

import type { StatTone } from "@/components/ui/stat";

/** Signal strength, bitrate and error counts: live readings, once a second. */
export const LINK_POLL_MS = 1000;
/** Transmit power, radio backend and driver version change only when someone sets them. */
export const RADIO_CONFIG_POLL_MS = 5000;
/** The bind and unpair actions read the pair state themselves; this finds a change made elsewhere. */
export const PAIR_POLL_INTERVAL_MS = 5000;

// Threshold: RSSI green when at or above this many dBm.
export const RSSI_GREEN_DBM = -55;
// Threshold: RSSI yellow at or above this. Below this is red.
export const RSSI_YELLOW_DBM = -75;

// Brownout warning fires when host-VBUS topology is paired with TX
// power above the soft floor. The agent caps the slider at 15 dBm in
// this topology; the warning is informational.
export const BROWNOUT_TX_FLOOR_DBM = 12;

// Default safe-floor cap when the agent has not reported a per-driver
// maximum yet. The slider exposes this much head-room conservatively;
// agents that advertise a higher cap unlock more.
export const DEFAULT_TX_MAX_DBM = 15;

/** A healthy signal is neutral; only a weak one takes a colour. */
export function rssiTone(dbm: number | null): StatTone {
  if (dbm == null || dbm >= RSSI_GREEN_DBM) return "default";
  return dbm >= RSSI_YELLOW_DBM ? "warning" : "error";
}
