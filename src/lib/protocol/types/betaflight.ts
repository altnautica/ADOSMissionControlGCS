/**
 * Betaflight domain types: decoded MSP shapes for LED strip and VTX tables,
 * shared by the decoders, the adapter and the configuration panels.
 *
 * @module protocol/types/betaflight
 */

/** One LED of the strip on its 16 by 16 grid. The numbers' names differ per firmware. */
export interface StripLed {
  x: number;
  y: number;
  /** What the LED shows, one of the firmware's functions. */
  fn: number;
  /** Effect flags, one bit each. */
  overlays: number;
  /** Palette index. */
  color: number;
  /** Faces, one bit each: N, E, S, W, up, down. */
  directions: number;
  /** iNav's extra bits, which it does not use yet; 0 on Betaflight. */
  params: number;
}

/** One entry of the 16-colour configurable HSV palette. */
export interface HsvColor {
  h: number; // 0..359
  s: number; // 0..255
  v: number; // 0..255
}

/**
 * One mode-colour assignment: which palette colour a given (mode, function)
 * pair uses. `mode` 0..5 = flight-mode groups (each with 6 direction funcs),
 * `mode` 6 = special-colour group, `mode` 7 = aux-channel selector (its
 * `color` field carries the RC aux channel, not a palette index). iNav has a
 * seventh flight-mode group, special colours in 7 and no aux entry.
 */
export interface BfLedModeColor {
  mode: number;
  fun: number;
  color: number;
}

/** One band of the VTX table: its channels' frequencies in MHz, 0 for one the table leaves out. */
export interface MspVtxTableBand {
  bandNumber: number;
  bandName: string;
  bandLetter: string;
  isFactoryBand: boolean;
  frequencies: number[];
}

export interface MspVtxTablePowerLevel {
  powerNumber: number;
  powerValue: number;
  powerLabel: string;
}

/** The bands and power steps a video transmitter is set by; every band has `channels` frequencies. */
export interface BfVtxTable {
  channels: number;
  bands: MspVtxTableBand[];
  powerLevels: MspVtxTablePowerLevel[];
}

export type BfProfileKind = "pid" | "rate";

/** The PID and rate profiles in use, counted from 0, and how many the firmware has. */
export interface BfProfiles {
  pid: number;
  pidCount: number;
  rate: number;
  rateCount: number;
}
