"use client";

import { useTranslations } from "next-intl";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { cn } from "@/lib/utils";

interface EkfBar {
  labelKey: string;
  key: "velocityVariance" | "posHorizVariance" | "posVertVariance" | "compassVariance" | "terrainAltVariance";
}

const EKF_BARS: EkfBar[] = [
  { labelKey: "ekfVelocity", key: "velocityVariance" },
  { labelKey: "ekfHorizPos", key: "posHorizVariance" },
  { labelKey: "ekfVertPos", key: "posVertVariance" },
  { labelKey: "ekfCompass", key: "compassVariance" },
  { labelKey: "ekfTerrain", key: "terrainAltVariance" },
];

/**
 * How a set bit reads. `health`: a capability the estimator has (green when
 * set). `caution`: a degraded mode (amber when set). `fault`: an error (red
 * when set, green when clear).
 */
type FlagKind = "health" | "caution" | "fault";

interface FlagDef {
  mask: number;
  label: string;
  /** `indicators.ekfFlag.*` key; one that is bad when set has a `Clear` twin for when it is not. */
  name: string;
  kind: FlagKind;
}

/** The position/velocity bits shared by ESTIMATOR_STATUS and EKF_STATUS_REPORT. */
function solutionFlags(prefix: string): FlagDef[] {
  return [
    { mask: 0x0001, label: `${prefix}_ATTITUDE`, name: "attitude", kind: "health" },
    { mask: 0x0002, label: `${prefix}_VELOCITY_HORIZ`, name: "velocityHorizontal", kind: "health" },
    { mask: 0x0004, label: `${prefix}_VELOCITY_VERT`, name: "velocityVertical", kind: "health" },
    { mask: 0x0008, label: `${prefix}_POS_HORIZ_REL`, name: "positionRelative", kind: "health" },
    { mask: 0x0010, label: `${prefix}_POS_HORIZ_ABS`, name: "positionAbsolute", kind: "health" },
    { mask: 0x0020, label: `${prefix}_POS_VERT_ABS`, name: "altitude", kind: "health" },
    { mask: 0x0040, label: `${prefix}_POS_VERT_AGL`, name: "heightAboveGround", kind: "health" },
    // Constant-position mode: the estimator is not using external measurements.
    { mask: 0x0080, label: `${prefix}_CONST_POS_MODE`, name: "constantPosition", kind: "caution" },
    { mask: 0x0100, label: `${prefix}_PRED_POS_HORIZ_REL`, name: "predictedRelative", kind: "health" },
    { mask: 0x0200, label: `${prefix}_PRED_POS_HORIZ_ABS`, name: "predictedAbsolute", kind: "health" },
  ];
}

/** ESTIMATOR_STATUS_FLAGS. */
export const ESTIMATOR_FLAGS: FlagDef[] = [
  ...solutionFlags("ESTIMATOR"),
  { mask: 0x0400, label: "ESTIMATOR_GPS_GLITCH", name: "satelliteGlitch", kind: "fault" },
  { mask: 0x0800, label: "ESTIMATOR_ACCEL_ERROR", name: "accelerometerError", kind: "fault" },
];

/** EKF_STATUS_FLAGS, carried by EKF_STATUS_REPORT.flags. */
export const EKF_REPORT_FLAGS: FlagDef[] = [
  ...solutionFlags("EKF"),
  { mask: 0x0400, label: "EKF_UNINITIALIZED", name: "notInitialized", kind: "fault" },
  { mask: 0x8000, label: "EKF_GPS_GLITCHING", name: "satelliteGlitch", kind: "fault" },
];

export function flagDotClass(kind: FlagKind, isSet: boolean): string {
  switch (kind) {
    case "fault":
      return isSet ? "bg-status-error" : "bg-status-success";
    case "caution":
      return isSet ? "bg-status-warning" : "bg-status-success";
    case "health":
      return isSet ? "bg-status-success" : "border border-text-tertiary";
  }
}

function FlagDots({ title, flags, defs }: { title: string; flags: number; defs: FlagDef[] }) {
  const t = useTranslations("indicators.ekfFlag");
  return (
    <div className="mt-2">
      <p className="mb-1 text-2xs text-text-tertiary">{title}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-3 gap-y-1 text-xs">
        {defs.map(({ mask, label, name, kind }) => {
          const isSet = (flags & mask) !== 0;
          return (
            <li key={mask} title={label} className="flex min-w-0 items-center gap-1.5" data-flag={label} data-flag-set={isSet}>
              <span className={cn("size-1.5 shrink-0 rounded-full", flagDotClass(kind, isSet))} />
              <span className={cn("truncate", isSet ? "text-text-secondary" : "text-text-tertiary")}>{t(kind === "health" || isSet ? name : `${name}Clear`)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function getBarColor(value: number): string {
  if (value < 0.5) return "bg-status-success";
  if (value < 0.8) return "bg-status-warning";
  return "bg-status-error";
}

/**
 * Horizontal bars showing EKF variance levels.
 * Green (<0.5), yellow (0.5-0.8), red (>0.8).
 * Also decodes the EKF_STATUS_REPORT and ESTIMATOR_STATUS flag words as
 * colored dots. Only fresh
 * samples are drawn: variances that stopped arriving read as no data.
 */
export function EkfStatusBars({ className }: { className?: string }) {
  const t = useTranslations("indicators");
  const latest = useFreshTelemetry("ekf");
  const estLatest = useFreshTelemetry("estimatorStatus");

  if (!latest) {
    const heard = useTelemetryStore.getState().ekf.latest() !== undefined;
    return (
      <div
        className={cn("text-xs", heard ? "text-status-error" : "text-text-tertiary", className)}
        data-telemetry-stale={heard || undefined}
      >
        {heard ? `EKF · ${t("telemetryNone")}` : t("noEkfData")}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {EKF_BARS.map(({ labelKey, key }) => {
        const value = latest[key];
        return (
          <div key={key} className="flex items-center gap-3 text-xs">
            <span className="w-28 shrink-0 truncate text-text-secondary">{t(labelKey)}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-tertiary">
              <span
                className={cn("block h-full origin-left rounded-full", getBarColor(value))}
                style={{ transform: `scaleX(${Math.min(Math.max(value, 0), 1)})` }}
              />
            </span>
            <span className="w-9 text-right font-mono tabular-nums text-text-primary">{value.toFixed(2)}</span>
          </div>
        );
      })}

      {/* EKF_STATUS_REPORT flags decode */}
      <FlagDots title={t("ekfFlags")} flags={latest.flags} defs={EKF_REPORT_FLAGS} />

      {/* ESTIMATOR_STATUS flags decode */}
      {estLatest && (
        <FlagDots title={t("estimatorFlags")} flags={estLatest.flags} defs={ESTIMATOR_FLAGS} />
      )}
    </div>
  );
}
