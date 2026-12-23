/**
 * @module lib/alert-sounds
 * @description Decides which of one drone's readings make a sound, by the
 * operator's switches (Settings › Notifications). A loss sounds when something
 * the drone had goes away: a vehicle that never had a GPS fix or an RC signal
 * is silent on the bench. What was seen is tracked while sounds are off too,
 * so turning them on never announces an old event.
 * @license GPL-3.0-only
 */

import { audioEngine } from "@/lib/audio-engine";
import { batteryBand, type BatteryBand } from "@/lib/battery-bands";
import { knownRemainingPct } from "@/lib/battery";
import type { MissionStateKind } from "@/lib/mission/mission-state";
import { useSettingsStore, type SettingsStoreState } from "@/stores/settings-store";

/** GPS_FIX_TYPE: 0 no receiver, 1 no fix, 2 a 2D fix. */
const GPS_FIX_2D = 2;
/** RC_CHANNELS `rssi`: the receiver does not report one. */
const RSSI_UNKNOWN = 255;

type AlertSwitch = "alertLowBattery" | "alertGpsLost" | "alertRcLost" | "alertArmDisarm" | "alertWaypoint" | "alertFailsafe";

export interface AlertSounds {
  gpsFix: (fixType: number) => void;
  rcSignal: (rssi: number) => void;
  /** Battery percentage as the FC reports it; negative means not reported. */
  batteryRemaining: (reported: number) => void;
  waypointReached: () => void;
  missionState: (from: MissionStateKind | undefined, to: MissionStateKind | undefined) => void;
  armed: (armed: boolean) => void;
  failsafe: () => void;
}

function sound(name: string, alert: AlertSwitch, settings: SettingsStoreState = useSettingsStore.getState()): void {
  if (settings.audioEnabled && settings[alert]) audioEngine.play(name);
}

/** One per connected drone; it holds what that drone last had. */
export function createAlertSounds(): AlertSounds {
  let hadFix = false;
  let hadSignal = false;
  let lastBand: BatteryBand | undefined;

  return {
    gpsFix(fixType) {
      const hasFix = fixType >= GPS_FIX_2D;
      if (hadFix && !hasFix) sound("gps_lost", "alertGpsLost");
      hadFix = hasFix;
    },

    rcSignal(rssi) {
      if (rssi === RSSI_UNKNOWN) return;
      const hasSignal = rssi > 0;
      if (hadSignal && !hasSignal) sound("rc_lost", "alertRcLost");
      hadSignal = hasSignal;
    },

    batteryRemaining(reported) {
      const remaining = knownRemainingPct(reported);
      if (remaining === null) return;
      const settings = useSettingsStore.getState();
      const band = batteryBand(remaining, {
        warningPct: settings.batteryWarningPct,
        criticalPct: settings.batteryCriticalPct,
      });
      const entered = band === "warning" && lastBand !== "warning" && lastBand !== "critical";
      lastBand = band;
      // Once at the warning level; at the critical one it repeats, at the
      // engine's own pace, for as long as the battery stays there.
      if (entered || band === "critical") sound("low_battery", "alertLowBattery", settings);
    },

    waypointReached: () => sound("waypoint_reached", "alertWaypoint"),

    missionState(from, to) {
      // A mission already complete when the link opens finished unobserved.
      const flying = from === "active" || from === "paused" || from === "returning";
      if (flying && to === "complete") sound("mission_complete", "alertWaypoint");
    },

    armed: (armed) => sound(armed ? "arm" : "disarm", "alertArmDisarm"),

    failsafe: () => sound("failsafe", "alertFailsafe"),
  };
}
