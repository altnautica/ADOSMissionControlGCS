/**
 * @module plugins/parameters/palette-ramps
 * @description The colours of the thermal ramps a settings panel can draw,
 * cold to hot. These are the colours of a camera picture, not of the app, so
 * they are the same in every theme.
 * @license GPL-3.0-only
 */

import type { PaletteRamp } from "./settings";

export const RAMP_COLOURS: Readonly<Record<PaletteRamp, readonly string[]>> = {
  white_hot: ["#050505", "#4d4d4d", "#a3a3a3", "#ffffff"],
  black_hot: ["#ffffff", "#a3a3a3", "#4d4d4d", "#050505"],
  grayscale: ["#050505", "#4d4d4d", "#a3a3a3", "#ffffff"],
  sepia: ["#140a04", "#6b3f1d", "#c28a4e", "#ffeccb"],
  ironbow: ["#05000f", "#4b0f7a", "#c22b5e", "#f58a1f", "#fff3b0"],
  rainbow: ["#0b1fa8", "#0aa5d8", "#1fb63f", "#f2e11d", "#d8210f"],
  night: ["#020603", "#0b3a16", "#23933a", "#c4ffc9"],
  aurora: ["#04051f", "#23408f", "#1f9d8f", "#e06fb4", "#fff6d6"],
  red_hot: ["#050505", "#5a5a5a", "#b5b5b5", "#e8301c"],
  jungle: ["#06120a", "#1e5a32", "#8a9a2f", "#f0c23a", "#e2552a"],
  medical: ["#160a4a", "#1766c9", "#20c0a0", "#f4e04a", "#f04a3a", "#ffffff"],
  glory_hot: ["#07030f", "#5b1a5e", "#d3482f", "#ffb52e", "#fffbe6"],
};

/** The ramp's colour at `heat`, 0 cold to 1 hot. */
export function rampColour(ramp: PaletteRamp, heat: number): string {
  const colours = RAMP_COLOURS[ramp];
  const at = Math.max(0, Math.min(1, heat)) * (colours.length - 1);
  const low = Math.min(Math.floor(at), colours.length - 2);
  return `color-mix(in srgb, ${colours[low + 1]} ${Math.round((at - low) * 100)}%, ${colours[low]})`;
}

/** The ramp an option names: its `ramp`, or its value when that is one. */
export function rampOf(option: { ramp?: string; value: unknown } | undefined): PaletteRamp | null {
  const name = option?.ramp ?? (typeof option?.value === "string" ? option.value : "");
  return Object.hasOwn(RAMP_COLOURS, name) ? (name as PaletteRamp) : null;
}
