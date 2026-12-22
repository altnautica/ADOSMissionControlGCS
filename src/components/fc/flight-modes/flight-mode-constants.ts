import type { UnifiedFlightMode } from "@/lib/protocol/types";
import type { PwmBand } from "@/lib/protocol/firmware/px4-mode-channel";

// ── Mode descriptions ────────────────────────────────────────

export const MODE_DESCRIPTIONS: Partial<Record<UnifiedFlightMode, string>> = {
  STABILIZE: "Self-leveling with manual throttle",
  ACRO: "Rate-based control, no self-leveling",
  ALT_HOLD: "Maintains altitude, pilot controls roll/pitch/yaw",
  AUTO: "Follows uploaded mission autonomously",
  GUIDED: "Fly to commanded positions via GCS",
  LOITER: "GPS hold position and altitude",
  RTL: "Return to launch point and land",
  LAND: "Descend and land at current position",
  CIRCLE: "Circle around a point of interest",
  POSHOLD: "GPS and optical flow position hold",
  AUTOTUNE: "Automatic PID tuning in flight",
  MANUAL: "Direct passthrough to control surfaces",
  FBWA: "Fly-by-wire with manual throttle",
  FBWB: "Fly-by-wire with auto throttle",
  CRUISE: "Level flight with heading lock",
  TRAINING: "Limited roll/pitch for training",
  BRAKE: "Rapid stop and hold position",
  SMART_RTL: "Retrace path back to launch",
  DRIFT: "Coordinated turn flight, easy FPV",
  SPORT: "Rate-controlled with self-leveling",
  FLIP: "Automated flip maneuver",
  THROW: "Launch by throwing the vehicle",
  QSTABILIZE: "VTOL stabilize mode",
  QHOVER: "VTOL altitude hold",
  QLOITER: "VTOL GPS position hold",
  QLAND: "VTOL land mode",
  QRTL: "VTOL return to launch",
  QAUTOTUNE: "VTOL automatic PID tuning",
  QACRO: "VTOL rate-based control",
  FLOWHOLD: "Optical flow position hold without GPS",
  FOLLOW: "Follow another vehicle or GCS",
  ZIGZAG: "Fly zigzag pattern between waypoints A & B",
  SYSTEMID: "System identification for dynamic response characterization",
  HELI_AUTOROTATE: "Helicopter autorotation emergency landing",
  AUTO_RTL: "Return via Smart RTL path then switch to AUTO",
  TAKEOFF: "Automatic takeoff sequence",
  LOITER_TO_QLAND: "Loiter then transition to VTOL landing",
  AVOID_ADSB: "Automatic avoidance of ADS-B equipped aircraft",
  THERMAL: "Soaring in thermal updrafts",
};

// ── PWM ranges per mode slot (6 slots, standard ArduPilot) ──

export const MODE_PWM_RANGES: readonly PwmBand[] = [
  { min: 0, max: 1230 },
  { min: 1231, max: 1360 },
  { min: 1361, max: 1490 },
  { min: 1491, max: 1620 },
  { min: 1621, max: 1749 },
  { min: 1750, max: 2000 },
];

export const MODE_SLOT_COUNT = 6;

// ── PX4 slots with no flight mode of ours ────────────────────

/** A PX4 slot value kept as it is: -1 is "Unassigned", others name a mode only
 *  the vehicle knows (Position Slow, an external mode). */
const RAW_SLOT_PREFIX = "slot:";

export function rawSlotMode(value: number): string {
  return `${RAW_SLOT_PREFIX}${value}`;
}

export function rawSlotValue(mode: string): number | null {
  return mode.startsWith(RAW_SLOT_PREFIX) ? Number(mode.slice(RAW_SLOT_PREFIX.length)) : null;
}

// ── Types ────────────────────────────────────────────────────

export interface ModeSlotConfig {
  mode: string;
  simple: boolean;
  superSimple: boolean;
}

export interface FlightModeGlobalConfig {
  modeChannel: string;
  /** Null when the vehicle has no INITIAL_MODE (ArduSub, PX4). */
  initialMode: string | null;
}

export function defaultSlot(): ModeSlotConfig {
  return { mode: "STABILIZE", simple: false, superSimple: false };
}

export function defaultGlobalConfig(): FlightModeGlobalConfig {
  return { modeChannel: "5", initialMode: null };
}
