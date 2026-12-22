"use client";

/**
 * @module fc/visuals/ThermalVisual
 * @description The temperatures each sensor was measured over, on one axis.
 * Outside its bar a sensor flies on the correction of the nearest end.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, shown } from "./VisualFrame";

const SENSORS = [["A", "accelerometer"], ["G", "gyroscope"], ["B", "barometer"]] as const;
const COLDEST = -20;
const WARMEST = 80;
const X = 128;
const W = 252;
const ROW = 27;
const x = (celsius: number) => X + ((Math.min(Math.max(celsius, COLDEST), WARMEST) - COLDEST) / (WARMEST - COLDEST)) * W;

export function ThermalVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.thermal");
  const rows = SENSORS.flatMap(([key, name]) =>
    [0, 1, 2].flatMap((n) => {
      const of = (what: string) => values.get(`TC_${key}${n}_${what}`);
      const from = of("TMIN");
      const to = of("TMAX");
      return of("ID") && from !== undefined && to !== undefined
        ? [{ id: `${key}${n}`, name: t(name, { n: n + 1 }), from, to, reference: of("TREF"), on: values.get(`TC_${key}_ENABLE`) === 1 }]
        : [];
    }));
  return (
    <VisualFrame label={t("label", { count: rows.length })}>
      {[COLDEST, 0, 20, 40, 60, WARMEST].map((c) => (
        <g key={c}>
          <path d={`M${x(c)} 14V262`} className="stroke-border-default" />
          <Label x={x(c)} y={278}>{`${c}°`}</Label>
        </g>
      ))}
      {rows.map((r, i) => (
        <g key={r.id} transform={`translate(0 ${18 + i * ROW})`}>
          <Label x={X - 8} y={8} anchor="end" tone={r.on ? "ink" : "muted"} size={11}>{r.name}</Label>
          <rect x={x(r.from)} width={Math.max(2, x(r.to) - x(r.from))} height={16} rx={5} className={r.on ? "fill-accent-primary" : "fill-border-strong"} />
          {r.reference !== undefined && <path d={`M${x(r.reference)} -2v20`} className="stroke-text-primary" strokeWidth={2} />}
          <title>{`${shown(r.from, "°C")} – ${shown(r.to, "°C")}`}</title>
        </g>
      ))}
      {rows.length === 0 && <Label x={X + W / 2} y={140} tone="ink" size={13}>{t("none")}</Label>}
    </VisualFrame>
  );
}
