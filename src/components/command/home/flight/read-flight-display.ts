/**
 * @module home/flight/read-flight-display
 * @description One frame of what the flight display draws, read from the
 * telemetry rings. A channel that is not current is null: the display then
 * shows that nothing is known, never the last angle or height it once had.
 * @license GPL-3.0-only
 */

import { readHudFrame, type HudFrame } from "@/lib/hud-readings";
import { freshOnly } from "@/lib/telemetry/freshness";
import { useTelemetryStore } from "@/stores/telemetry-store";

/** How a health lamp reads: `null` when its message is not arriving. */
export type Lamp = "ok" | "warn" | "bad" | null;

/** The cockpit's own HUD readings plus what only this display draws. */
export interface FlightDisplayFrame extends HudFrame {
  throttle: number | null;
  batteryVolts: number | null;
  gpsFix: number | null;
  ekf: Lamp;
  vibration: Lamp;
  waypointDistance: number | null;
}

/** EKF variance bands ArduPilot's own failsafe uses (0.8), and half-way there. */
const EKF_WARN = 0.5;
const EKF_BAD = 0.8;
/** Vibration bands, m/s²: above 30 degrades the estimate, above 60 breaks it. */
const VIBE_WARN = 30;
const VIBE_BAD = 60;

function lamp(value: number | undefined, warn: number, bad: number): Lamp {
  if (value === undefined || !Number.isFinite(value)) return null;
  return value >= bad ? "bad" : value >= warn ? "warn" : "ok";
}

export function readFlightDisplay(): FlightDisplayFrame {
  const t = useTelemetryStore.getState();
  const now = Date.now();
  const vfr = freshOnly(t.vfr.latest(), now);
  const battery = freshOnly(t.battery.latest(), now);
  const ekf = freshOnly(t.ekf.latest(), now);
  const vibration = freshOnly(t.vibration.latest(), now);
  const nav = freshOnly(t.navController.latest(), now);
  return {
    ...readHudFrame(),
    throttle: vfr?.throttle ?? null,
    batteryVolts: battery && battery.voltage > 0 ? battery.voltage : null,
    gpsFix: freshOnly(t.gps.latest(), now)?.fixType ?? null,
    ekf: lamp(
      ekf && Math.max(ekf.velocityVariance, ekf.posHorizVariance, ekf.posVertVariance, ekf.compassVariance),
      EKF_WARN,
      EKF_BAD,
    ),
    vibration: lamp(
      vibration && Math.max(vibration.vibrationX, vibration.vibrationY, vibration.vibrationZ),
      VIBE_WARN,
      VIBE_BAD,
    ),
    waypointDistance: nav && nav.wpDist > 0 ? nav.wpDist : null,
  };
}
