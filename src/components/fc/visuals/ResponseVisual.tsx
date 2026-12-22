"use client";

/**
 * @module fc/visuals/ResponseVisual
 * @description The last ten seconds of measured turn rate on each axis: the
 * place where a gain that is too high shows as ripple. A link that sends no
 * body rates gets the attitude angle instead.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { live, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

const WINDOW_MS = 10_000;
const AXES = ["roll", "pitch", "yaw"] as const;
const X = 60;
const W = 322;
const ROW = 88;
const DEG = 180 / Math.PI;

/** P, I and D as the page has them, for the row caption. */
const GAINS: Record<(typeof AXES)[number], readonly (readonly string[])[]> = {
  roll: [
    ["ATC_RAT_RLL_P", "Q_A_RAT_RLL_P", "MC_ROLLRATE_P", "RLL_RATE_P", "BF_PID_ROLL_P", "mc_p_roll", "fw_p_roll"],
    ["ATC_RAT_RLL_I", "Q_A_RAT_RLL_I", "MC_ROLLRATE_I", "RLL_RATE_I", "BF_PID_ROLL_I", "mc_i_roll", "fw_i_roll"],
    ["ATC_RAT_RLL_D", "Q_A_RAT_RLL_D", "MC_ROLLRATE_D", "RLL_RATE_D", "BF_PID_ROLL_D", "mc_d_roll", "fw_d_roll"],
  ],
  pitch: [
    ["ATC_RAT_PIT_P", "Q_A_RAT_PIT_P", "MC_PITCHRATE_P", "PTCH_RATE_P", "BF_PID_PITCH_P", "mc_p_pitch", "fw_p_pitch"],
    ["ATC_RAT_PIT_I", "Q_A_RAT_PIT_I", "MC_PITCHRATE_I", "PTCH_RATE_I", "BF_PID_PITCH_I", "mc_i_pitch", "fw_i_pitch"],
    ["ATC_RAT_PIT_D", "Q_A_RAT_PIT_D", "MC_PITCHRATE_D", "PTCH_RATE_D", "BF_PID_PITCH_D", "mc_d_pitch", "fw_d_pitch"],
  ],
  yaw: [
    ["ATC_RAT_YAW_P", "Q_A_RAT_YAW_P", "MC_YAWRATE_P", "BF_PID_YAW_P", "mc_p_yaw", "fw_p_yaw"],
    ["ATC_RAT_YAW_I", "Q_A_RAT_YAW_I", "MC_YAWRATE_I", "BF_PID_YAW_I", "mc_i_yaw", "fw_i_yaw"],
    ["ATC_RAT_YAW_D", "Q_A_RAT_YAW_D", "MC_YAWRATE_D", "BF_PID_YAW_D", "mc_d_yaw", "fw_d_yaw"],
  ],
};

export function ResponseVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.response");
  const { vehicleClass } = useVehicle();
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const newest = live("attitude");
    if (note.current) note.current.hidden = newest !== null;
    const now = Date.now();
    const samples = newest ? useTelemetryStore.getState().attitude.toArray().filter((s) => now - s.timestamp < WINDOW_MS) : [];
    const rates = newest?.rollSpeed !== undefined;
    AXES.forEach((axis, i) => {
      const read = (s: (typeof samples)[number]) => (rates ? (s[`${axis}Speed`] ?? 0) * DEG : s[axis]);
      // Heading wraps and says nothing about the loop, so yaw needs a rate.
      const drawn = rates || axis !== "yaw" ? samples : [];
      const points = drawn.map((s) => [1 - (now - s.timestamp) / WINDOW_MS, read(s)] as const);
      const peak = Math.max(rates ? 20 : 10, ...points.map(([, v]) => Math.abs(v)));
      const mid = 44 + i * ROW;
      lines.current[i]?.setAttribute(
        "d",
        points.map(([x, v], k) => `${k ? "L" : "M"}${(X + x * W).toFixed(1)} ${(mid + 6 - (v / peak) * 24).toFixed(1)}`).join(""),
      );
      const last = points.at(-1);
      write(numbers.current[i], last ? `${Math.round(last[1]) || 0} ${rates ? "°/s" : "°"}` : "—");
    });
  });

  return (
    <VisualFrame label={t("label")} note={note} height={290}>
      {AXES.map((axis, i) => {
        const y = 44 + i * ROW;
        // iNav keeps gains for both airframes; only the wing set flies a plane.
        const gains = GAINS[axis].map((names) => firstOf(values, ...(vehicleClass === "plane" ? names.toReversed() : names))?.value);
        return (
          <g key={axis}>
            <rect x={X} y={y - 36} width={W} height={72} rx={6} className="fill-bg-tertiary/60" />
            <line x1={X} x2={X + W} y1={y + 6} y2={y + 6} className="stroke-border-strong" strokeDasharray="2 4" />
            <path ref={(el) => { lines.current[i] = el; }} className="fill-none stroke-accent-primary" strokeWidth={1.8} strokeLinejoin="round" />
            <Label x={X - 8} y={y - 8} anchor="end" tone="ink" size={12} bold>{t(axis)}</Label>
            <Label x={X - 8} y={y + 10} anchor="end" size={10} textRef={(el) => { numbers.current[i] = el; }} />
            {gains.some((g) => g !== undefined) && (
              <Label x={X + 6} y={y - 27} anchor="start" size={9}>
                {["P", "I", "D"].map((k, g) => (gains[g] === undefined ? null : `${k} ${Number(gains[g]!.toFixed(4))}`)).filter(Boolean).join("  ")}
              </Label>
            )}
          </g>
        );
      })}
      <Label x={X + W} y={276} anchor="end">{t("window")}</Label>
    </VisualFrame>
  );
}
