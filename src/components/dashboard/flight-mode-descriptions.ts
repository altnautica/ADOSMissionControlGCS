/**
 * @module dashboard/flight-mode-descriptions
 * @description What each flight mode does, in a few words.
 * @license GPL-3.0-only
 */

import type { UnifiedFlightMode } from "@/lib/protocol/types";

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
