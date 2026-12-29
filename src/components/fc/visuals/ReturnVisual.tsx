"use client";

/**
 * @module fc/visuals/ReturnVisual
 * @description The way home from the side: climb, cruise back, wait, and the
 * descent with the height where it slows for the ground, from the height the
 * vehicle has now.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { live, useLive } from "./live";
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
  /** From above the return height it flies back at the height it has. */
  keepsHigher: boolean;
}

/** `Q_RTL_MODE`: return on the lift motors instead of flying home. */
const QRTL_ALWAYS = 3;
/** `nav_rth_alt_mode`: climb to the return height, never descend to it. */
const RTH_AT_LEAST = 4;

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

export function returnProfile(values: FcValues, vehicleClass: string | null = null): ReturnProfile {
  if (values.get("Q_RTL_MODE") === QRTL_ALWAYS) {
    return {
      height: scaled(values, "Q_RTL_ALT"),
      cruise: scaled(values, "Q_WP_SPD"),
      wait: null,
      slowBelow: scaled(values, "Q_LAND_FINAL_ALT"),
      descend: scaled(values, "Q_WP_SPD_DN"),
      touchdown: scaled(values, "Q_LAND_FINAL_SPD"),
      hover: true,
      keepsHigher: false,
    };
  }
  const height = scaled(values, "RTL_ALT_M", "RTL_RETURN_ALT", "RTL_ALTITUDE", ["nav_rth_altitude", 0.01]);
  // A PX4 VTOL cruises on its wing and lands on its lift motors.
  const px4Vtol = values.has("VT_TYPE");
  const inavPlane = vehicleClass === "plane" && values.has("nav_rth_altitude");
  return {
    hover: px4Vtol,
    // ArduPlane descends to its return height; copters and PX4 stay above it.
    keepsHigher: values.has("RTL_ALT_M") || values.has("RTL_RETURN_ALT") || values.get("nav_rth_alt_mode") === RTH_AT_LEAST,
    // A plane stores -1 for "stay at the height it has".
    height: height !== null && height < 0 ? null : height,
    cruise: speedOr(values, "RTL_SPEED_MS", "WP_SPD") ?? scaled(values, ...(px4Vtol ? ["FW_AIRSPD_TRIM"] : []), "MPC_XY_CRUISE", "AIRSPEED_CRUISE", "FW_AIRSPD_TRIM", ["nav_auto_speed", 0.01]),
    wait: scaled(values, ["RTL_LOIT_TIME", 0.001], "RTL_LAND_DELAY"),
    slowBelow: (inavPlane ? scaled(values, ["nav_fw_land_flare_alt", 0.01]) : null) ?? scaled(values, "LAND_ALT_LOW_M", "MPC_LAND_ALT2", "LAND_FLARE_ALT", ["nav_land_slowdown_minalt", 0.01]),
    descend: speedOr(values, "LAND_SPD_HIGH_MS", "WP_SPD_DN") ?? scaled(values, "MPC_Z_V_AUTO_DN", ["nav_land_maxalt_vspd", 0.01]),
    touchdown: scaled(values, "LAND_SPD_MS", "MPC_LAND_SPEED", ["nav_land_minalt_vspd", 0.01]),
  };
}

const GROUND = 244;
const TOP = 66;
/** Where the vehicle is on its way, and the scale beside it. */
const NOW = 314;
const SCALE = 366;

export function ReturnVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.return");
  const { vehicleClass } = useVehicle();
  const r = returnProfile(values, vehicleClass);
  const wingLands = (firstOf(values, "LAND_FLARE_ALT", "FW_AIRSPD_TRIM") !== null && !values.has("LAND_SPD_MS")) || (vehicleClass === "plane" && values.has("nav_rth_altitude"));
  const winged = wingLands && !r.hover;
  // Whole metres: the drawing changes only when the vehicle moved by one.
  const [now, setNow] = useState<number | null>(null);
  useLive(() => {
    const height = live("position")?.relativeAlt;
    setNow(height === undefined ? null : Math.max(0, Math.round(height)));
  });
  const level = !r.height ? now : r.keepsHigher ? Math.max(r.height, now ?? 0) : r.height;
  const highest = Math.max(level ?? 0, now ?? 0);
  const yOf = (m: number) => (highest > 0 ? GROUND - (m / highest) * (GROUND - TOP) : TOP);
  // Far above the return height, the way home still needs room for its readings.
  const wayY = Math.min(GROUND - 90, level === null ? TOP : yOf(level));
  const heightY = r.height && r.height !== level ? yOf(r.height) : wayY;
  const nowY = now === null ? (GROUND + wayY) / 2 : highest > 0 ? Math.min(GROUND - 7, yOf(now)) : GROUND - 7;
  // Off the line it leaves along, and off the ground.
  const nameY = nowY < wayY ? nowY - 18 : nowY + 22 > GROUND - 10 ? GROUND + 18 : nowY + 22;
  const slowY = r.slowBelow !== null && level ? GROUND - Math.min(0.75, Math.max(0.12, r.slowBelow / level)) * (GROUND - wayY) : null;
  const way = winged ? `M${NOW} ${nowY}C298 ${wayY + (nowY - wayY) * 0.42} 286 ${wayY} 262 ${wayY}H180C130 ${wayY} 120 ${GROUND - 10} 56 ${GROUND - 4}` : `M${NOW} ${nowY}V${wayY}H92V${GROUND - 6}`;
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
      {now !== null && (
        <>
          <circle cx={NOW} cy={nowY} r={7} className="fill-text-primary" />
          <Label x={NOW} y={nameY}>{t("start")}</Label>
        </>
      )}
      <path d={`M${SCALE} ${TOP}V${GROUND}`} className="stroke-border-strong" strokeDasharray="2 4" />
      <path d={`M${SCALE - 6} ${heightY}h12`} className="stroke-border-strong" strokeWidth={2} />
      <Label x={380} y={heightY - 14} anchor="end" tone="ink" size={14} bold>{shown(r.height, "m")}</Label>
      <Label x={206} y={wayY - 14} tone="ink" size={13} bold>{shown(r.cruise, "m/s", 1)}</Label>
      <Label x={206} y={wayY + 14}>{t("cruise")}</Label>
      {!winged && (
        <>
          {r.wait !== null && <Label x={92} y={wayY - 14} tone="ink" size={13} bold>{shown(r.wait, "s")}</Label>}
          <Label x={50} y={(wayY + (slowY ?? GROUND)) / 2} tone="ink" anchor="end">{shown(r.descend, "", 1)}</Label>
          <Label x={50} y={GROUND - 14} tone="ink" anchor="end">{shown(r.touchdown, "", 1)}</Label>
          <Label x={14} y={wayY - 14} anchor="start">m/s</Label>
        </>
      )}
      {winged && r.slowBelow !== null && <Label x={150} y={GROUND - 22} anchor="start">{t("flare", { m: shown(r.slowBelow, "m", 1) })}</Label>}
    </VisualFrame>
  );
}
