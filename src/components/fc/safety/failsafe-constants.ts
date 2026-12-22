// ── Failsafe Constants ───────────────────────────────────────
// Each firmware and vehicle reads only the failsafe parameters it has, so a
// Rover never asks for an altitude fence and a Sub never asks for FS_OPTIONS.

import type { VehicleClass } from "@/lib/protocol/types";

export const RC_CHANNEL_COUNT = 8;

/** The ArduPilot failsafe sets that differ in shape. */
export type ApFailsafeSet = "copter" | "plane" | "rover" | "sub";

export function apFailsafeSet(vehicleClass: VehicleClass | null | undefined): ApFailsafeSet {
  if (vehicleClass === "plane" || vehicleClass === "vtol") return "plane";
  if (vehicleClass === "rover" || vehicleClass === "sub") return vehicleClass;
  return "copter";
}

const ALTITUDE_FENCE = ["FENCE_ALT_MAX", "FENCE_ALT_MIN"];
const RC_GCS_EKF = [
  "FS_THR_ENABLE", "FS_THR_VALUE", "FS_GCS_ENABLE", "FS_GCS_TIMEOUT",
  "FS_EKF_ACTION", "FS_EKF_THRESH", "FS_CRASH_CHECK",
];

export const AP_FS_PARAMS: Record<ApFailsafeSet, readonly string[]> = {
  copter: [...RC_GCS_EKF, "FS_OPTIONS", "TERRAIN_ENABLE", ...ALTITUDE_FENCE],
  plane: [
    "FS_SHORT_ACTN", "FS_LONG_ACTN", "FS_LONG_TIMEOUT", "FS_GCS_ENABL",
    "THR_FAILSAFE", "THR_FS_VALUE", "TERRAIN_ENABLE", ...ALTITUDE_FENCE,
  ],
  rover: [...RC_GCS_EKF, "FS_ACTION", "FS_TIMEOUT", "FS_OPTIONS"],
  sub: [...RC_GCS_EKF, "FS_PILOT_INPUT", "FS_PILOT_TIMEOUT", "FS_TERRAIN_ENAB", "TERRAIN_ENABLE", ...ALTITUDE_FENCE],
};

/** RC_FS_TIMEOUT is the RC_Channels failsafe timeout of current releases. */
export const AP_FS_OPTIONAL_PARAMS = ["RC_FS_TIMEOUT"];

/** ArduPilot params common to every vehicle. */
export const AP_SHARED_FS_PARAMS = [
  "BATT_FS_VOLTSRC", "BATT_LOW_VOLT", "BATT_FS_LOW_ACT",
  "FENCE_ENABLE", "FENCE_TYPE", "FENCE_ACTION", "FENCE_RADIUS",
  ...Array.from({ length: RC_CHANNEL_COUNT }, (_, i) => `RC${i + 1}_OPTION`),
];

/**
 * PX4, by the canonical names the PX4 handler maps (BATT_FS_LOW_ACT is
 * COM_LOW_BAT_ACT, BATT_LOW_VOLT is the BAT_LOW_THR fraction) plus the
 * PX4-native EKF limits. Its fence is on the Geofence page.
 */
export const PX4_FS_PARAMS = ["BATT_LOW_VOLT", "BATT_FS_LOW_ACT", "COM_POS_FS_EPH", "COM_VEL_FS_EVH"];
