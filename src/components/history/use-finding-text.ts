/**
 * @module history/use-finding-text
 * @description The analyzer's events and flags in the operator's language,
 * worded from their type and data. An entry of another type (an operator's
 * note), or one stored without its data, keeps the text it was stored with.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { FlightEvent, FlightFlag } from "@/lib/types";

const EKF_FIELD_KEYS: Record<string, string> = {
  velocityVariance: "ekfVelocity",
  posHorizVariance: "ekfPosHoriz",
  posVertVariance: "ekfPosVert",
  compassVariance: "ekfCompass",
};

export interface FindingText {
  event: (e: FlightEvent) => string;
  flag: (f: FlightFlag) => { message: string; suggestion?: string };
}

/** A number the entry carries, or null. */
function num(data: Record<string, unknown> | undefined, key: string): number | null {
  const v = data?.[key];
  return typeof v === "number" ? v : null;
}

export function useFindingText(): FindingText {
  const t = useTranslations("history.findings");
  return useMemo(
    () => ({
      event: (e) => {
        const remaining = num(e.data, "remaining");
        switch (e.type) {
          case "takeoff":
            return t("takeoff");
          case "land":
            return t("land");
          case "battery_low":
            return remaining === null ? e.label : t("batteryLow", { pct: remaining });
          case "battery_critical":
            return remaining === null ? e.label : t("batteryCritical", { pct: remaining });
          case "battery_below": {
            const threshold = num(e.data, "threshold");
            return threshold === null ? e.label : t("batteryBelow", { pct: threshold });
          }
          case "gps_glitch": {
            const from = num(e.data, "from");
            const to = num(e.data, "to");
            return from === null || to === null ? e.label : t("gpsDrop", { from, to });
          }
          case "gps_lost":
            return t("gpsLost");
          case "vibration_spike": {
            const rms = num(e.data, "rms");
            const endT = num(e.data, "endT");
            if (rms === null || endT === null) return e.label;
            return endT > e.t
              ? t("vibrationSpikeFor", { rms: rms.toFixed(1), seconds: ((endT - e.t) / 1000).toFixed(1) })
              : t("vibrationSpike", { rms: rms.toFixed(1) });
          }
          case "ekf_variance": {
            const key = EKF_FIELD_KEYS[String(e.data?.field)];
            const value = num(e.data, "value");
            return key === undefined || value === null ? e.label : t(key, { value: value.toFixed(2) });
          }
          case "ekf_const_pos_mode":
            return t("ekfConstPos");
          case "ekf_uninitialized":
            return t("ekfUninitialized");
          case "ekf_gps_glitch":
            return t("ekfGpsGlitch");
          default:
            return e.label;
        }
      },
      flag: (f) => {
        const stored = { message: f.message, suggestion: f.suggestion };
        switch (f.type) {
          case "battery_sag": {
            const volts = num(f.data, "volts");
            const ms = num(f.data, "windowMs");
            if (volts === null || ms === null) return stored;
            return { message: t("batterySag", { volts: volts.toFixed(2), ms }), suggestion: t("batterySagHint") };
          }
          case "vibration_high": {
            const rms = num(f.data, "rms");
            const limit = num(f.data, "limit");
            if (rms === null || limit === null) return stored;
            return { message: t("vibrationHigh", { rms: rms.toFixed(1), limit }), suggestion: t("vibrationHighHint") };
          }
          case "gps_quality_poor": {
            const sats = num(f.data, "sats");
            const hdop = num(f.data, "hdop");
            if (sats === null && hdop === null) return stored;
            return {
              message: t("gpsPoor", { sats: sats?.toFixed(1) ?? "—", hdop: hdop?.toFixed(2) ?? "—" }),
              suggestion: t("gpsPoorHint"),
            };
          }
          default:
            return stored;
        }
      },
    }),
    [t],
  );
}
