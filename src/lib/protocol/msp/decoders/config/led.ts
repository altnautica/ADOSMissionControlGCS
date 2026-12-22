/**
 * MSP LED strip config decoder.
 *
 * @module protocol/msp/decoders/config/led
 */

import { readU8, readU16, readU32 } from '../../msp-decode-utils';
import type { StripLed, HsvColor, BfLedModeColor } from '../../../types/betaflight';

/** Betaflight's configurable colour palette length (LED_CONFIGURABLE_COLOR_COUNT). */
export const LED_COLOR_COUNT = 16;

/**
 * MSP_LED_COLORS (46) — 16 sequential HSV entries, 4 bytes each (hue U16,
 * saturation U8, value U8). A short payload yields fewer entries.
 */
export function decodeMspLedColors(dv: DataView): HsvColor[] {
  const count = Math.floor(dv.byteLength / 4);
  const colors: HsvColor[] = [];
  for (let i = 0; i < count; i++) {
    const off = i * 4;
    colors.push({ h: readU16(dv, off), s: readU8(dv, off + 2), v: readU8(dv, off + 3) });
  }
  return colors;
}

/**
 * MSP_LED_STRIP_CONFIG (48), Betaflight's bit layout: one U32 per LED, then a
 * profile support flag and the current profile. iNav answers the same code
 * with the fields elsewhere and two effects missing.
 */
export function decodeMspLedStripConfig(dv: DataView): StripLed[] {
  return Array.from({ length: Math.max(0, Math.floor((dv.byteLength - 2) / 4)) }, (_, i) => {
    const v = readU32(dv, i * 4);
    return { x: (v >> 4) & 0x0f, y: v & 0x0f, fn: (v >> 8) & 0x0f, overlays: (v >> 12) & 0x3ff, color: (v >> 22) & 0x0f, directions: (v >> 26) & 0x3f, params: 0 };
  });
}

/**
 * MSP2_INAV_LED_STRIP_CONFIG_EX (0x2048): the firmware's packed 5-byte
 * `ledConfig_t` per LED. Position, function and overlay take a byte each;
 * colour (4 bits), direction (6) and parameters (6) share the last two.
 */
export function decodeInavLedStrip(dv: DataView): StripLed[] {
  return Array.from({ length: Math.floor(dv.byteLength / 5) }, (_, i) => {
    const at = i * 5;
    const position = readU8(dv, at);
    const tail = readU16(dv, at + 3);
    return { x: position >> 4, y: position & 0x0f, fn: readU8(dv, at + 1), overlays: readU8(dv, at + 2), color: tail & 0x0f, directions: (tail >> 4) & 0x3f, params: (tail >> 10) & 0x3f };
  });
}

/**
 * MSP_LED_STRIP_MODECOLOR (127) — a fixed sequence of [mode, fun, color]
 * triplets. Betaflight: 36 mode/direction colours (mode 0..5 × dir 0..5), 11
 * special colours (mode 6, fun 0..10), then 1 aux-channel entry (mode 7).
 * iNav: 42 mode colours (mode 0..6) and 9 special colours (mode 7).
 */
export function decodeMspLedStripModeColors(dv: DataView): BfLedModeColor[] {
  const count = Math.floor(dv.byteLength / 3);
  const out: BfLedModeColor[] = [];
  for (let i = 0; i < count; i++) {
    const off = i * 3;
    out.push({ mode: readU8(dv, off), fun: readU8(dv, off + 1), color: readU8(dv, off + 2) });
  }
  return out;
}
