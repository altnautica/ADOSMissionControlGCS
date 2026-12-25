/**
 * @module fc/calibration/airspeed-cal-subscription
 * @description Follows ArduPilot's airspeed calibration by what it says about
 * each sensor. The same command first takes a new ground pressure, and its
 * "Barometer calibration complete" says nothing about the airspeed sensor.
 * @license GPL-3.0-only
 */

import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import type { DroneProtocol } from "@/lib/protocol/types";
import { INITIAL_STATE, type CalibrationState } from "./calibration-types";
import { addSub, cleanupSubs, resetTimeout, type SubsManager } from "./cal-sub-helpers";

const TYPE = "airspeed";
/** "Airspeed 1 calibration started", "... calibrated, offset = 12", "... unhealthy", "... not initialized, cannot cal". */
const REPORT = /^airspeed (\d+) (calibration started|calibrated|unhealthy|not initialized)/i;

export function subscribeAirspeedCalibration(
  manager: SubsManager,
  protocol: DroneProtocol,
  setter: React.Dispatch<React.SetStateAction<CalibrationState>>,
  stepCount: number,
  notify: (calType: string, ok: boolean) => void,
): void {
  resetTimeout(manager, TYPE, setter);
  const running = new Set<string>();
  const failed: string[] = [];

  addSub(manager, TYPE, protocol.onStatusText(({ text }) => {
    const report = REPORT.exec(text);
    if (!report) return;
    const [, sensor, what] = report;
    const outcome = what.toLowerCase();
    setter((prev) => ({ ...prev, message: text }));
    if (outcome === "calibration started") {
      running.add(sensor);
      return;
    }
    running.delete(sensor);
    if (outcome !== "calibrated") failed.push(text);
    if (running.size > 0) return;

    const ok = failed.length === 0;
    setter((prev) => (prev.status !== "in_progress" ? prev
      : ok ? { ...INITIAL_STATE, status: "success", currentStep: stepCount, progress: 100, message: text }
        : { ...prev, status: "error", message: failed.join(". ") }));
    notify(TYPE, ok);
    useDiagnosticsStore.getState().logCalibration(TYPE, ok ? "success" : "failed", manager.drone);
    cleanupSubs(manager, TYPE);
  }));
}
