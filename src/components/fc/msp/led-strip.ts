/**
 * What the LED strip's numbers mean on each MSP firmware, and how its palette
 * and length are read.
 *
 * @module fc/msp/led-strip
 * @license GPL-3.0-only
 */

import type { HsvColor, StripLed } from "@/lib/protocol/types/betaflight";

/** HSV (h 0-359, s/v 0-255) → CSS hex, for palette swatch previews. */
export function hsvToHex({ h, s, v }: HsvColor): string {
  const sn = s / 255,
    vn = v / 255;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vn - c;
  const seg = Math.floor(h / 60) % 6;
  const [r, g, b] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][seg];
  const to = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Faces of an LED by flag bit; both firmwares agree. */
export const LED_DIRECTIONS: readonly string[] = ["North", "East", "South", "West", "Up", "Down"];

/** Configurable palette entries; both firmwares agree. */
export const LED_COLOR_COUNT = 16;

interface LedVocabulary {
  /** What an LED can show, by code. */
  functions: readonly string[];
  /** Effects by flag bit. */
  overlays: readonly string[];
  /** Flight modes with a colour for each face; the special colours follow as the next group. */
  modes: readonly string[];
  specials: readonly string[];
  /** Group whose one entry is the receiver channel that shifts the hue. */
  auxMode?: number;
}

export const LED_VOCABULARY: Record<"betaflight" | "inav", LedVocabulary> = {
  betaflight: {
    functions: ["Color", "Flight mode", "Arm state", "Battery", "RSSI", "GPS", "Thrust ring", "GPS bar", "Battery bar", "Altitude"],
    overlays: ["Throttle", "Rainbow", "Larson scanner", "Blink", "VTX", "Indicator", "Warning"],
    modes: ["Orientation", "Head-free", "Horizon", "Angle", "Mag", "Baro"],
    // The firmware has slots 8 to 10 without naming them.
    specials: ["Disarmed", "Armed", "Animation", "Background", "Blink background", "GPS no sats", "GPS no lock", "GPS locked", "Special 8", "Special 9", "Special 10"],
    auxMode: 7,
  },
  inav: {
    functions: ["Color", "Flight mode", "Arm state", "Battery", "RSSI", "GPS", "Thrust ring", "Channel"],
    overlays: ["Throttle", "Larson scanner", "Blink", "Landing flash", "Indicator", "Warning", "Strobe"],
    modes: ["Orientation", "Head-free", "Horizon", "Angle", "Mag", "Baro", "Loiter"],
    specials: ["Disarmed", "Armed", "Animation", "Background", "Blink background", "GPS no sats", "GPS no lock", "GPS locked", "Strobe"],
  },
};

export const BLANK_LED: Readonly<StripLed> = { x: 0, y: 0, fn: 0, overlays: 0, color: 0, directions: 0, params: 0 };

/** How many LEDs the firmware drives: it stops at the first slot that is all zero. */
export function stripLength(leds: readonly StripLed[]): number {
  const end = leds.findIndex((led) => Object.values(led).every((v) => v === 0));
  return end < 0 ? leds.length : end;
}
