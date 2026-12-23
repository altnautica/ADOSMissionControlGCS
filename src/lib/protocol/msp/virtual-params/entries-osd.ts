/**
 * Virtual-parameter definitions for the on-screen display's settings: units,
 * alarms, warnings, timers, the statistics after a flight and the profile in
 * use. Element positions are a table of their own.
 *
 * @module protocol/msp/virtual-params/entries-osd
 */

import { AFTER_WARNINGS, osdPlaces } from "./osd-layout";
import {
  MSP_OSD_CONFIG, MSP_SET_OSD_CONFIG,
  getS16, getU16, getU32, getU8, setU16, setU32, setU8,
  u16Param, u8Param,
  type VirtualParamDef,
} from "./types";

const OSD = { readCmd: MSP_OSD_CONFIG, writeCmd: MSP_SET_OSD_CONFIG } as const;
/** A board without an OSD answers with the flags alone, or with no elements. */
const hasOsd = (p: Uint8Array) => p.length > 10 && getU8(p, 7) > 0;

/** A field behind the lists, at `distance` from the warnings word. */
function after(distance: number, type: "uint8" | "uint16" | "int16" | "uint32", description: string, min?: number, max?: number): VirtualParamDef {
  const at = (p: Uint8Array) => osdPlaces(p).warnings + distance;
  const [get, set, bytes] = {
    uint8: [getU8, setU8, 1] as const, uint16: [getU16, setU16, 2] as const, int16: [getS16, setU16, 2] as const, uint32: [getU32, setU32, 4] as const,
  }[type];
  return {
    ...OSD, readEnd: 10, present: (p) => hasOsd(p) && p.length >= at(p) + bytes,
    decode: (p) => get(p, at(p)), encode: (v, p) => set(p, at(p), v), type, min, max, description,
  };
}

const head = (def: VirtualParamDef): VirtualParamDef => ({ ...def, present: hasOsd });

/** Four bits of source, four of precision, eight of minutes. */
function timer(index: number, shift: number, bits: number, description: string, max: number): VirtualParamDef {
  const at = (p: Uint8Array) => osdPlaces(p).timers + 2 * index;
  const mask = ((1 << bits) - 1) << shift;
  return {
    ...OSD, readEnd: 10, present: (p) => hasOsd(p) && osdPlaces(p).timerCount > index,
    decode: (p) => (getU16(p, at(p)) & mask) >> shift,
    encode: (v, p) => setU16(p, at(p), (getU16(p, at(p)) & ~mask) | ((v << shift) & mask)),
    type: "uint8", min: 0, max, description,
  };
}

/** One byte per statistic on the board, one bit each here. */
const statistics: VirtualParamDef = {
  ...OSD, readEnd: 10, present: (p) => hasOsd(p) && osdPlaces(p).statCount > 0,
  decode: (p) => {
    const { stats, statCount } = osdPlaces(p);
    let mask = 0;
    for (let i = 0; i < Math.min(statCount, 32); i++) if (p[stats + i]) mask |= 1 << i;
    return mask >>> 0;
  },
  encode: (v, p) => {
    const { stats, statCount } = osdPlaces(p);
    const out = new Uint8Array(p);
    for (let i = 0; i < Math.min(statCount, 32); i++) out[stats + i] = (v >>> i) & 1;
    return out;
  },
  type: "uint32", description: "OSD statistics after a flight",
};

export const entries: Array<[string, VirtualParamDef]> = [
  ["BF_OSD_UNITS", head(u8Param(MSP_OSD_CONFIG, MSP_SET_OSD_CONFIG, 2, 2, "OSD units", 0, 2))],
  ["BF_OSD_RSSI_ALARM", head(u8Param(MSP_OSD_CONFIG, MSP_SET_OSD_CONFIG, 3, 3, "OSD signal alarm", 0, 100))],
  ["BF_OSD_CAPACITY_ALARM", head(u16Param(MSP_OSD_CONFIG, MSP_SET_OSD_CONFIG, 4, 4, "OSD capacity alarm", 0, 20000))],
  ["BF_OSD_ALTITUDE_ALARM", head(u16Param(MSP_OSD_CONFIG, MSP_SET_OSD_CONFIG, 8, 8, "OSD height alarm", 0, 10000))],
  ["BF_OSD_LINK_QUALITY_ALARM", after(AFTER_WARNINGS.linkQuality, "uint16", "OSD link quality alarm", 0, 100)],
  ["BF_OSD_RSSI_DBM_ALARM", after(AFTER_WARNINGS.signalDbm, "int16", "OSD signal power alarm", -130, 0)],
  ["BF_OSD_WARNINGS", after(AFTER_WARNINGS.warnings, "uint32", "OSD warnings")],
  ["BF_OSD_STATS", statistics],
  ["BF_OSD_PROFILE", after(AFTER_WARNINGS.profile, "uint8", "OSD profile in use", 1, 3)],
  ["BF_OSD_STICK_OVERLAY", after(AFTER_WARNINGS.overlay, "uint8", "OSD stick overlay mode", 1, 4)],
  ["BF_OSD_CAMERA_FRAME_WIDTH", after(AFTER_WARNINGS.cameraWidth, "uint8", "OSD camera frame width", 2, 30)],
  ["BF_OSD_CAMERA_FRAME_HEIGHT", after(AFTER_WARNINGS.cameraHeight, "uint8", "OSD camera frame height", 2, 16)],
  ...[0, 1].flatMap((i): Array<[string, VirtualParamDef]> => [
    [`BF_OSD_TIMER${i + 1}_SOURCE`, timer(i, 0, 4, `OSD timer ${i + 1} counts`, 4)],
    [`BF_OSD_TIMER${i + 1}_PRECISION`, timer(i, 4, 4, `OSD timer ${i + 1} precision`, 2)],
    [`BF_OSD_TIMER${i + 1}_ALARM`, timer(i, 8, 8, `OSD timer ${i + 1} alarm`, 255)],
  ]),
];
