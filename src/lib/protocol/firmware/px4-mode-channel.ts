/**
 * Which of the six flight-mode slots PX4 selects for a mode-switch PWM.
 *
 * PX4 first normalises the channel with its calibration (RCn_MIN, RCn_TRIM,
 * RCn_MAX, RCn_DZ, RCn_REV) and then splits the normalised range, so the PWM
 * bands follow the calibration and are not ArduPilot's fixed ones.
 *
 * @module firmware/px4-mode-channel
 * @license GPL-3.0-only
 */

const NUM_SLOTS = 6;
/** The normalised range is widened by this much at each end. */
const MARGIN = 0.05;
const SLOT_MIN = -1 - MARGIN;
const SLOT_SPAN = 2 + 2 * MARGIN;
const HALF_SLOT = 1 / NUM_SLOTS;

export interface Px4ChannelCalibration {
  min: number;
  trim: number;
  max: number;
  /** Deadzone around the trim, in microseconds. */
  deadzone: number;
  reversed: boolean;
}

/** PX4's own defaults for a channel that was never calibrated. */
export const PX4_DEFAULT_CALIBRATION: Px4ChannelCalibration = {
  min: 1000, trim: 1500, max: 2000, deadzone: 0, reversed: false,
};

/** The channel as PX4 normalises it, -1 to 1. */
function normalise(pwm: number, cal: Px4ChannelCalibration): number {
  const us = Math.min(Math.max(pwm, cal.min), cal.max);
  const high = cal.trim + cal.deadzone;
  const low = cal.trim - cal.deadzone;
  let value = 0;
  if (us > high) value = (us - high) / Math.max(cal.max - high, 1);
  else if (us < low) value = (us - low) / Math.max(low - cal.min, 1);
  return cal.reversed ? -value : value;
}

/** Zero-based slot for a mode-switch PWM. */
export function px4ModeSlot(pwm: number, cal: Px4ChannelCalibration): number {
  const position = ((normalise(pwm, cal) - SLOT_MIN) * NUM_SLOTS + HALF_SLOT) / SLOT_SPAN + HALF_SLOT;
  return Math.min(Math.max(Math.floor(position), 0), NUM_SLOTS - 1);
}

export interface PwmBand {
  min: number;
  max: number;
}

/** The PWM band of each slot, by the same rule the selection uses. */
export function px4ModeBands(cal: Px4ChannelCalibration): PwmBand[] {
  const bands: PwmBand[] = Array.from({ length: NUM_SLOTS }, () => ({ min: 0, max: 0 }));
  for (let pwm = Math.round(cal.min); pwm <= Math.round(cal.max); pwm++) {
    const band = bands[px4ModeSlot(pwm, cal)];
    if (band.min === 0) band.min = pwm;
    band.max = pwm;
  }
  return bands;
}
