/**
 * @module lib/fc/bf-rates
 * @description Betaflight's rate models: the turn rate a stick asks for, as
 * the flight controller computes it.
 * @license GPL-3.0-only
 */

/** Betaflight `rates_type` (ratesType_e). */
export const RATES_TYPE = {
  BETAFLIGHT: 0,
  RACEFLIGHT: 1,
  KISS: 2,
  ACTUAL: 3,
  QUICK: 4,
} as const;

/** One axis of a rate profile, in the raw MSP_RC_TUNING units. */
export interface AxisRates {
  /** rcRates[axis] */
  rcRate: number;
  /** rcExpo[axis] */
  expo: number;
  /** rates[axis] (super rate / max rate, depending on the type) */
  superRate: number;
  /** rate_limit[axis], deg/s */
  rateLimit: number;
}

/** Firmware SETPOINT_RATE_LIMIT_MAX, deg/s. */
const SETPOINT_RATE_LIMIT = 1998;
const RC_RATE_INCREMENTAL = 14.54;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function betaflightRate(r: AxisRates, cmd: number, abs: number): number {
  let x = cmd;
  if (r.expo) {
    const expof = r.expo / 100;
    x = cmd * abs ** 3 * expof + cmd * (1 - expof);
  }
  let rcRate = r.rcRate / 100;
  if (rcRate > 2) rcRate += RC_RATE_INCREMENTAL * (rcRate - 2);
  let angleRate = 200 * rcRate * x;
  if (r.superRate) angleRate *= 1 / clamp(1 - abs * (r.superRate / 100), 0.01, 1);
  return angleRate;
}

function raceflightRate(r: AxisRates, cmd: number, abs: number): number {
  const x = (1 + 0.01 * r.expo * (cmd * cmd - 1)) * cmd;
  return 10 * r.rcRate * x * (1 + abs * r.superRate * 0.01);
}

function kissRate(r: AxisRates, cmd: number, abs: number): number {
  const curve = r.expo / 100;
  const useRates = 1 / clamp(1 - abs * (r.superRate / 100), 0.01, 1);
  const x = (cmd ** 3 * curve + cmd * (1 - curve)) * (r.rcRate / 1000);
  return clamp(2000 * useRates * x, -SETPOINT_RATE_LIMIT, SETPOINT_RATE_LIMIT);
}

function actualRate(r: AxisRates, cmd: number, abs: number): number {
  const e = r.expo / 100;
  const expof = abs * (cmd ** 5 * e + cmd * (1 - e));
  const center = r.rcRate * 10;
  const stickMovement = Math.max(0, r.superRate * 10 - center);
  return cmd * center + stickMovement * expof;
}

/** Quick rates with `quick_rates_rc_expo` off (its firmware default). */
function quickRate(r: AxisRates, cmd: number, abs: number): number {
  const rcRate = r.rcRate * 2;
  if (rcRate === 0) return 0;
  const maxDps = Math.max(r.superRate * 10, rcRate);
  const expof = r.expo / 100;
  const superFactorConfig = (maxDps / rcRate - 1) / (maxDps / rcRate);
  const curve = abs ** 3 * expof + abs * (1 - expof);
  const superFactor = 1 / clamp(1 - curve * superFactorConfig, 0.01, 1);
  return clamp(cmd * rcRate * superFactor, -SETPOINT_RATE_LIMIT, SETPOINT_RATE_LIMIT);
}

/**
 * Setpoint rate (deg/s) for a stick deflection `rcCommand` in -1..1, as the
 * flight controller computes it for the profile's `rates_type`, limited by
 * the axis `rate_limit`.
 */
export function applyRates(ratesType: number, r: AxisRates, rcCommand: number): number {
  const cmd = clamp(rcCommand, -1, 1);
  const abs = Math.abs(cmd);
  let rate: number;
  switch (ratesType) {
    case RATES_TYPE.RACEFLIGHT: rate = raceflightRate(r, cmd, abs); break;
    case RATES_TYPE.KISS: rate = kissRate(r, cmd, abs); break;
    case RATES_TYPE.ACTUAL: rate = actualRate(r, cmd, abs); break;
    case RATES_TYPE.QUICK: rate = quickRate(r, cmd, abs); break;
    default: rate = betaflightRate(r, cmd, abs);
  }
  return clamp(rate, -r.rateLimit, r.rateLimit);
}
