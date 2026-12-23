"use client";

/**
 * @module fc/visuals/ReturnVisual
 * @description The way home from the side: climb, cruise back, wait, and the
 * descent with the height where it slows for the ground.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

export interface ReturnProfile {
  /** Metres above home. */
  height: number | null;
  cruise: number | null;
  wait: number | null;
  slowBelow: number | null;
  descend: number | null;
  touchdown: number | null;
  /** Comes back and lands on its lift motors, although it has a wing. */
  hover: boolean;
}

/** `Q_RTL_MODE`: return on the lift motors instead of flying home. */
const QRTL_ALWAYS = 3;

const scaled = (values: FcValues, ...names: (string | [string, number])[]): number | null => {
  for (const entry of names) {
    const [name, k] = typeof entry === "string" ? [entry, 1] : entry;
    const v = values.get(name);
    if (v !== undefined) return v * k;
  }
  return null;
};

/** ArduPilot stores 0 for "use the mission speed". */
const speedOr = (values: FcValues, name: string, fallback: string): number | null => values.get(name) || (values.get(fallback) ?? null);

export function returnProfile(values: FcValues): ReturnProfile {
  if (values.get("Q_RTL_MODE") === QRTL_ALWAYS) {
    return {
      height: scaled(values, "Q_RTL_ALT"),
      cruise: scaled(values, "Q_WP_SPD"),
      wait: null,
      slowBelow: scaled(values, "Q_LAND_FINAL_ALT"),
      descend: scaled(values, "Q_WP_SPD_DN"),
      touchdown: scaled(values, "Q_LAND_FINAL_SPD"),
      hover: true,
    };
  }
  const height = scaled(values, "RTL_ALT_M", "RTL_RETURN_ALT", "RTL_ALTITUDE", ["nav_rth_altitude", 0.01]);
  return {
    hover: false,
    // A plane stores -1 for "stay at the height it has".
    height: height !== null && height < 0 ? null : height,
    cruise: speedOr(values, "RTL_SPEED_MS", "WP_SPD") ?? scaled(values, "MPC_XY_CRUISE", "AIRSPEED_CRUISE", "FW_AIRSPD_TRIM", ["nav_auto_speed", 0.01]),
    wait: scaled(values, ["RTL_LOIT_TIME", 0.001], "RTL_LAND_DELAY"),
    slowBelow: scaled(values, "LAND_ALT_LOW_M", "MPC_LAND_ALT2", "LAND_FLARE_ALT", ["nav_land_slowdown_minalt", 0.01]),
    descend: speedOr(values, "LAND_SPD_HIGH_MS", "WP_SPD_DN") ?? scaled(values, "MPC_Z_V_AUTO_DN", ["nav_land_maxalt_vspd", 0.01]),
    touchdown: scaled(values, "LAND_SPD_MS", "MPC_LAND_SPEED", ["nav_land_minalt_vspd", 0.01]),
  };
}

const GROUND = 244;
const TOP = 66;

export function ReturnVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.return");
  const { vehicleClass } = useVehicle();
  const r = returnProfile(values);
  const wingLands = (firstOf(values, "LAND_FLARE_ALT", "FW_AIRSPD_TRIM") !== null && !values.has("LAND_SPD_MS")) || (vehicleClass === "plane" && values.has("nav_rth_altitude"));
  const winged = wingLands && !r.hover;
  const slowY = r.slowBelow !== null && r.height ? GROUND - Math.min(0.75, Math.max(0.12, r.slowBelow / r.height)) * (GROUND - TOP) : null;
  const way = winged ? `M330 170C312 110 300 ${TOP} 270 ${TOP}H180C130 ${TOP} 120 ${GROUND - 10} 56 ${GROUND - 4}` : `M330 170V${TOP}H92V${GROUND - 6}`;
  return (
    <VisualFrame label={t("label", { height: shown(r.height, "m"), speed: shown(r.touchdown, "m/s", 1) })}>
      <defs>
        <marker id="fc-way" viewBox="0 0 8 8" refX={6} refY={4} markerWidth={6} markerHeight={6} orient="auto">
          <path d="M0 0l8 4l-8 4z" className="fill-accent-primary" />
        </marker>
      </defs>
      <line x1={12} x2={388} y1={GROUND} y2={GROUND} className="stroke-text-tertiary" strokeWidth={2} />
      <path d={`M80 ${GROUND + 16}l12 -12l12 12v12h-24z`} className="fill-text-tertiary" />
      <Label x={114} y={GROUND + 20} anchor="start">{t("home")}</Label>
      {slowY !== null && !winged && (
        <g>
          <rect x={60} y={slowY} width={64} height={GROUND - slowY} className="fill-status-warning/15" />
          <line x1={60} x2={196} y1={slowY} y2={slowY} className="stroke-status-warning" strokeDasharray="4 4" />
          <Label x={134} y={slowY + 13} anchor="start">{t("slowBelow", { m: shown(r.slowBelow, "m") })}</Label>
        </g>
      )}
      <path d={way} className="fill-none stroke-accent-primary" strokeWidth={3} strokeLinejoin="round" markerEnd="url(#fc-way)" />
      <circle cx={330} cy={170} r={7} className="fill-text-primary" />
      <Label x={330} y={192}>{t("start")}</Label>
      <line x1={366} x2={366} y1={TOP} y2={GROUND} className="stroke-border-strong" strokeDasharray="2 4" />
      <Label x={376} y={TOP - 14} anchor="end" tone="ink" size={14} bold>{shown(r.height, "m")}</Label>
      <Label x={206} y={TOP - 14} tone="ink" size={13} bold>{shown(r.cruise, "m/s", 1)}</Label>
      <Label x={206} y={TOP + 14}>{t("cruise")}</Label>
      {!winged && (
        <>
          {r.wait !== null && <Label x={92} y={TOP - 14} tone="ink" size={13} bold>{shown(r.wait, "s")}</Label>}
          <Label x={50} y={(TOP + (slowY ?? GROUND)) / 2} tone="ink" anchor="end" size={12}>{shown(r.descend, "", 1)}</Label>
          <Label x={50} y={GROUND - 14} tone="ink" anchor="end" size={12}>{shown(r.touchdown, "", 1)}</Label>
          <Label x={14} y={TOP - 14} anchor="start">m/s</Label>
        </>
      )}
      {winged && r.slowBelow !== null && <Label x={150} y={GROUND - 22} anchor="start">{t("flare", { m: shown(r.slowBelow, "m", 1) })}</Label>}
    </VisualFrame>
  );
}
