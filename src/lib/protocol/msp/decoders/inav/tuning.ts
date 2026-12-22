/**
 * iNav tuning decoders: rate profile, rate dynamics, EZ-Tune, MC braking,
 * and per-axis PID gains.
 *
 * @module protocol/msp/decoders/inav/tuning
 */

import { readU8, readU16 } from "./helpers";
import type { INavRateProfile, INavPid } from "@/lib/protocol/types/inav";

// ── iNav RATE PROFILE decoder ────────────────────────────────

/**
 * MSP2_INAV_RATE_PROFILE (0x2007)
 *
 * U8  throttleMid
 * U8  throttleExpo
 * U8  dynamicThrottlePid
 * U8  rcRateRoll
 * U8  rcRatePitch
 * U8  rcRateYaw
 * U8  rcExpoRoll
 * U8  rcExpoPitch
 * U8  rcExpoYaw
 * U8  rateRoll
 * U8  ratePitch
 * U8  rateYaw
 */
export function decodeMspINavRateProfile(dv: DataView): INavRateProfile {
  return {
    throttleMid: readU8(dv, 0),
    throttleExpo: dv.byteLength > 1 ? readU8(dv, 1) : 0,
    dynamicThrottlePid: dv.byteLength > 2 ? readU8(dv, 2) : 0,
    rcRateRoll: dv.byteLength > 3 ? readU8(dv, 3) : 0,
    rcRatePitch: dv.byteLength > 4 ? readU8(dv, 4) : 0,
    rcRateYaw: dv.byteLength > 5 ? readU8(dv, 5) : 0,
    rcExpoRoll: dv.byteLength > 6 ? readU8(dv, 6) : 0,
    rcExpoPitch: dv.byteLength > 7 ? readU8(dv, 7) : 0,
    rcExpoYaw: dv.byteLength > 8 ? readU8(dv, 8) : 0,
    rateRoll: dv.byteLength > 9 ? readU8(dv, 9) : 0,
    ratePitch: dv.byteLength > 10 ? readU8(dv, 10) : 0,
    rateYaw: dv.byteLength > 11 ? readU8(dv, 11) : 0,
  };
}

// ── iNav MC BRAKING decoder ──────────────────────────────────

// ── iNav PID decoder ─────────────────────────────────────────

/**
 * MSP2_INAV_PID (0x2030)
 *
 * Repeated per axis (5 bytes each):
 *   U8 P
 *   U8 I
 *   U8 D
 *   U8 FF
 *   (axis index is the iteration index: 0=ROLL...9=VEL_Z)
 *
 * Axes: 0=ROLL, 1=PITCH, 2=YAW, 3=POS_Z, 4=POS_XY, 5=VEL_XY,
 *       6=SURFACE, 7=LEVEL, 8=HEADING, 9=VEL_Z
 */
export function decodeMspINavPid(dv: DataView): INavPid[] {
  const result: INavPid[] = [];
  let offset = 0;
  let axis = 0;
  while (offset + 3 < dv.byteLength) {
    result.push({
      axis,
      P: readU8(dv, offset),
      I: readU8(dv, offset + 1),
      D: readU8(dv, offset + 2),
      FF: dv.byteLength > offset + 3 ? readU8(dv, offset + 3) : 0,
    });
    offset += 4;
    axis++;
  }
  return result;
}

// ── iNav RATE DYNAMICS decoder ────────────────────────────────

// ── iNav EZ TUNE decoder ──────────────────────────────────────
