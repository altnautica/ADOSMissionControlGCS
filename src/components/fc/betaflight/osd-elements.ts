// ── Betaflight OSD editor constants and position encoding ──

// ── Types ───────────────────────────────────────────────────

export interface BfOsdElement {
  /** Firmware `osd_items_e` value; the MSP_SET_OSD_CONFIG address. */
  id: number;
  name: string;
  shortLabel: string;
  x: number;
  y: number;
  /** Per-OSD-profile visibility, bit 0 = profile 1 (position bits 11-13). */
  profiles: number;
  /** Element variant (position bits 14-15), preserved on write. */
  variant: number;
}

/** Betaflight `videoSystem_e`: 0 AUTO, 1 PAL, 2 NTSC, 3 HD. */
export type VideoSystem = "AUTO" | "PAL" | "NTSC" | "HD";

export const VIDEO_SYSTEM_CODES: Record<VideoSystem, number> = { AUTO: 0, PAL: 1, NTSC: 2, HD: 3 };

export function videoSystemFromCode(code: number): VideoSystem {
  return (Object.keys(VIDEO_SYSTEM_CODES) as VideoSystem[]).find((vs) => VIDEO_SYSTEM_CODES[vs] === code) ?? "AUTO";
}

// ── Constants ───────────────────────────────────────────────

/** Canvas size: SD MAX7456 is 30 columns; the HD default canvas is 53x20. */
export const VIDEO_COLS: Record<VideoSystem, number> = { AUTO: 30, PAL: 30, NTSC: 30, HD: 53 };
export const VIDEO_ROWS: Record<VideoSystem, number> = { AUTO: 16, PAL: 16, NTSC: 13, HD: 20 };

/** OSD profiles the position word can address (bits 11-13). */
export const OSD_PROFILE_COUNT = 3;

/**
 * Betaflight OSD elements in `osd_items_e` order (osd/osd.h). The enum is
 * append-only, so the array index is the element id on every firmware
 * version; the FC's reported OSD_ITEM_COUNT decides how many exist.
 * Tuple: name, grid label.
 */
const OSD_ITEMS: ReadonlyArray<readonly [string, string]> = [
  ["Signal strength", "RSSI"],
  ["Battery voltage", "BATT"],
  ["Crosshairs", "+"],
  ["Artificial horizon", "AH"],
  ["Horizon sidebars", "AH|"],
  ["Timer 1", "TIM1"],
  ["Timer 2", "TIM2"],
  ["Flight mode", "MODE"],
  ["Craft name", "NAME"],
  ["Throttle", "THR"],
  ["VTX channel", "VTX"],
  ["Current", "CURR"],
  ["Capacity used", "mAh"],
  ["GPS speed", "SPD"],
  ["Satellites", "SAT"],
  ["Altitude", "ALT"],
  ["Roll gains", "P.R"],
  ["Pitch gains", "P.P"],
  ["Yaw gains", "P.Y"],
  ["Power", "PWR"],
  ["PID and rate profile", "PRF"],
  ["Warnings", "WARN"],
  ["Cell voltage", "CELL"],
  ["Longitude", "LON"],
  ["Latitude", "LAT"],
  ["Debug", "DBG"],
  ["Pitch angle", "PTCH"],
  ["Roll angle", "ROLL"],
  ["Capacity bar", "B.U"],
  ["Disarmed", "DSRM"],
  ["Direction home", "H.D"],
  ["Distance home", "DIST"],
  ["Heading", "HDG"],
  ["Vertical speed", "VARI"],
  ["Compass bar", "CMP"],
  ["ESC temperature", "ETMP"],
  ["ESC speed", "ERPM"],
  ["Flight time left", "REM"],
  ["Date and time", "RTC"],
  ["Adjustment", "ADJ"],
  ["Processor temperature", "CTMP"],
  ["Anti-gravity", "AG"],
  ["G-force", "G"],
  ["Motor diagnostics", "MDIA"],
  ["Blackbox status", "LOG"],
  ["Flip arrow", "FLIP"],
  ["Link quality", "LQ"],
  ["Distance flown", "FDST"],
  ["Left stick", "S.L"],
  ["Right stick", "S.R"],
  ["Pilot name", "PNAM"],
  ["ESC speed in Hz", "EHZ"],
  ["Rate profile name", "RNAM"],
  ["PID profile name", "PIDN"],
  ["OSD profile name", "OSDN"],
  ["Signal in dBm", "dBm"],
  ["RC channels", "RCCH"],
  ["Camera frame", "CAM"],
  ["Efficiency", "EFF"],
  ["Flights in total", "FNUM"],
  ["Up and down reference", "U/D"],
  ["Transmitter power", "TXPW"],
  ["Energy used", "Wh"],
  ["AUX value", "AUX"],
  ["Ready", "RDY"],
  ["Signal to noise", "RSNR"],
  ["Goggles voltage", "GVLT"],
  ["VTX voltage", "VVLT"],
  ["Video bitrate", "BITR"],
  ["Video delay", "DLY"],
  ["Link distance", "LDST"],
  ["Link quality (HD)", "HDLQ"],
  ["Goggles recording", "GDVR"],
  ["VTX recording", "VDVR"],
  ["HD system warnings", "HDWN"],
  ["VTX temperature", "VTMP"],
  ["Fan speed", "FAN"],
  ["Lap time now", "LAPC"],
  ["Last lap time", "LAPP"],
  ["Best three laps", "LAP3"],
];

export const BF_OSD_ELEMENT_DEFS: Array<{
  id: number;
  name: string;
  shortLabel: string;
}> = OSD_ITEMS.map(([name, shortLabel], id) => ({ id, name, shortLabel }));

/** Definition for an element id, including ids newer than this table. */
export function osdElementDef(id: number): (typeof BF_OSD_ELEMENT_DEFS)[number] {
  return BF_OSD_ELEMENT_DEFS[id] ?? { id, name: `Element ${id}`, shortLabel: `E${id}` };
}

export const VIDEO_SYSTEM_OPTIONS = [
  { value: "AUTO", label: "Automatic" },
  { value: "PAL", label: "PAL (30x16)" },
  { value: "NTSC", label: "NTSC (30x13)" },
  { value: "HD", label: "HD (53x20)" },
];

// ── Position encoding/decoding ──────────────────────────────
//
// Betaflight element position word (osd/osd.h OSD_POS / OSD_X / OSD_Y):
//   bits 0-4   x (low 5 bits)
//   bits 5-9   y
//   bit  10    x bit 5 (HD canvases wider than 32 columns)
//   bits 11-13 visible in OSD profile 1..3
//   bits 14-15 element variant (OSD_TYPE)

/** Encode an element into the U16 MSP_SET_OSD_CONFIG writes. */
export function encodePosition(el: BfOsdElement): number {
  return (
    (el.x & 0x1f) |
    ((el.x & 0x20) << 5) |
    ((el.y & 0x1f) << 5) |
    ((el.profiles & 0x07) << 11) |
    ((el.variant & 0x03) << 14)
  );
}

/** Decode a U16 MSP_OSD_CONFIG position word for element `id`. */
export function decodePosition(pos: number, id: number): BfOsdElement {
  const def = osdElementDef(id);
  return {
    id,
    name: def.name,
    shortLabel: def.shortLabel,
    x: (pos & 0x1f) | ((pos & 0x400) >> 5),
    y: (pos >> 5) & 0x1f,
    profiles: (pos >> 11) & 0x07,
    variant: (pos >> 14) & 0x03,
  };
}

/** Whether an element shows in the 1-based OSD profile. */
export function isVisibleInProfile(el: BfOsdElement, profile: number): boolean {
  return (el.profiles & (1 << (profile - 1))) !== 0;
}
