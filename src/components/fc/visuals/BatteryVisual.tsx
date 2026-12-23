"use client";

/**
 * @module fc/visuals/BatteryVisual
 * @description The pack on a voltage axis: the band it flies in, where the low
 * and critical warnings sit, and the live voltage moving along it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { AP_BATTERIES } from "../pages/ap-batteries";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

interface PackMarks {
  full: number | null;
  low: number | null;
  critical: number | null;
  empty: number | null;
  capacityMah: number | null;
}

/** Series cells the vehicle counted itself, when no setting states them. */
const liveCells = () => {
  const pack = live("battery");
  return pack?.cellCount ?? pack?.cellVoltages?.length ?? null;
};

/** Marks in pack volts. PX4 and iNav store volts per cell. `battery` is the prefix of one of ArduPilot's. */
export function packMarks(values: FcValues, battery = AP_BATTERIES[0]): PackMarks {
  const cells = firstOf(values, "BAT1_N_CELLS", "bat_cells")?.value || liveCells();
  const perCell = (name: string, scale = 1) => {
    const v = values.get(name);
    return v !== undefined && v > 0 && cells ? v * scale * cells : null;
  };
  const volts = (name: string) => {
    const v = values.get(name);
    return v !== undefined && v > 0 ? v : null;
  };
  const px4Full = perCell("BAT1_V_CHARGED");
  const px4Empty = perCell("BAT1_V_EMPTY");
  // PX4 warns at a share of the capacity, drawn between empty and full.
  const share = (name: string) => {
    const v = values.get(name);
    return v !== undefined && px4Full !== null && px4Empty !== null ? px4Empty + v * (px4Full - px4Empty) : null;
  };
  // The motors' voltage range is that of the battery they run from.
  const drives = AP_BATTERIES.indexOf(battery) === (values.get("MOT_BAT_IDX") ?? 0);
  return {
    full: volts(`${battery}_MAX_VOLT`) ?? (drives ? volts("MOT_BAT_VOLT_MAX") : null) ?? px4Full ?? perCell("vbat_max_cell_voltage", 0.01) ?? perCell("BF_BATT_MAX_CELL", 0.01),
    low: volts(`${battery}_LOW_VOLT`) ?? share("BAT_LOW_THR") ?? perCell("vbat_warning_cell_voltage", 0.01) ?? perCell("BF_BATT_WARNING_CELL", 0.01),
    critical: volts(`${battery}_CRT_VOLT`) ?? share("BAT_CRIT_THR") ?? perCell("BF_BATT_MIN_CELL", 0.01),
    empty: (drives ? volts("MOT_BAT_VOLT_MIN") : null) ?? px4Empty ?? perCell("vbat_min_cell_voltage", 0.01),
    capacityMah: firstOf(values, `${battery}_CAPACITY`, "BAT1_CAPACITY", "battery_capacity", "BF_BATT_CAPACITY")?.value ?? null,
  };
}

const X = 34;
const W = 332;
const TOP = 96;
const H = 74;

/** An axis that holds every mark and the live reading with room either side. */
function axis(marks: PackMarks, now: number | null): [number, number] {
  const all = [marks.full, marks.low, marks.critical, marks.empty, now].filter((v): v is number => v !== null);
  if (all.length === 0) return [0, 1];
  // With no marks there is no band to place the reading in: centre it.
  if (all.length === 1) return [all[0] * 0.8, all[0] * 1.2];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.04);
  return [Math.max(0, lo - pad), hi + pad];
}

export function BatteryVisual({ values, battery = AP_BATTERIES[0] }: FcVisualProps & { battery?: string }) {
  const t = useTranslations("fcVisuals.battery");
  const marks = packMarks(values, battery);
  /** Telemetry follows the first battery only. */
  const reading = () => (battery === AP_BATTERIES[0] ? live("battery") : null);
  const needle = useRef<SVGGElement>(null);
  const volts = useRef<SVGTextElement>(null);
  const amps = useRef<SVGTextElement>(null);
  const used = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  // The axis is set by the marks; only a reading outside them stretches it.
  const [lo, hi] = axis(marks, reading()?.voltage || null);
  const at = (v: number) => X + clamp01((v - lo) / (hi - lo)) * W;

  useLive(() => {
    const b = reading();
    const v = b && b.voltage > 0 ? b.voltage : null;
    show(needle.current, v !== null);
    if (note.current) note.current.hidden = b !== null;
    if (v !== null) needle.current?.setAttribute("transform", `translate(${at(v)} 0)`);
    write(volts.current, shown(v, "V", 1));
    write(amps.current, shown(b?.current, "A", 1));
    write(used.current, shown(b?.consumed, "mAh"));
  });

  const start = marks.critical ?? marks.empty;
  return (
    <VisualFrame label={t("label", { low: shown(marks.low, "V", 1), critical: shown(marks.critical, "V", 1) })} note={note} height={270}>
      <Label x={X} y={22} anchor="start">{t("voltage")}</Label>
      <Label x={X} y={46} anchor="start" tone="ink" size={24} bold textRef={volts} />
      <Label x={200} y={22}>{t("current")}</Label>
      <Label x={200} y={46} tone="ink" size={15} textRef={amps} />
      <Label x={X + W} y={22} anchor="end">{marks.capacityMah ? t("used", { capacity: shown(marks.capacityMah, "mAh") }) : t("usedSoFar")}</Label>
      <Label x={X + W} y={46} anchor="end" tone="ink" size={15} textRef={used} />

      <rect x={X} y={TOP} width={W} height={H} rx={8} className={marks.low === null && marks.full === null ? "fill-bg-tertiary" : "fill-status-success/20"} />
      {marks.low !== null && (
        <path d={band(X, at(marks.low), true)} className="fill-status-warning/35" />
      )}
      {start !== null && <path d={band(X, at(start), true)} className="fill-status-error/45" />}
      <rect x={X} y={TOP} width={W} height={H} rx={8} className="fill-none stroke-border-strong" />
      <rect x={X + W} y={TOP + 22} width={7} height={H - 44} rx={2} className="fill-border-strong" />

      <Mark x={marks.critical === null ? null : at(marks.critical)} text={shown(marks.critical, "V", 1)} name={t("critical")} tone="crit" anchor="end" />
      <Mark x={marks.low === null ? null : at(marks.low)} text={shown(marks.low, "V", 1)} name={t("low")} tone="warn" anchor="start" />
      <Mark x={marks.full === null ? null : at(marks.full)} text={shown(marks.full, "V", 1)} name={t("full")} tone="muted" anchor="middle" />

      <g ref={needle}>
        <line y1={TOP - 8} y2={TOP + H + 4} className="stroke-text-primary" strokeWidth={2.5} strokeLinecap="round" />
        <path d={`M-6 ${TOP - 16}h12l-6 9z`} className="fill-text-primary" />
      </g>
    </VisualFrame>
  );
}

function band(from: number, to: number, roundStart: boolean): string {
  const r = roundStart ? Math.min(8, Math.max(0, to - from)) : 0;
  return `M${to} ${TOP}H${from + r}q${-r} 0 ${-r} ${r}V${TOP + H - r}q0 ${r} ${r} ${r}H${to}z`;
}

/** Critical is named to its left and low to its right: the two sit close. */
function Mark({ x, text, name, tone, anchor }: { x: number | null; text: string; name: string; tone: "crit" | "warn" | "muted"; anchor: "start" | "middle" | "end" }) {
  if (x === null) return null;
  const y = TOP + H + 18;
  const at = x + (anchor === "start" ? 5 : anchor === "end" ? -5 : 0);
  const stroke = tone === "crit" ? "stroke-status-error" : tone === "warn" ? "stroke-status-warning" : "stroke-text-tertiary";
  return (
    <g>
      <line x1={x} x2={x} y1={TOP} y2={anchor === "middle" ? y - 6 : y + 20} className={stroke} strokeWidth={1.5} strokeDasharray="3 3" />
      <Label x={at} y={y + 2} anchor={anchor} tone={tone} size={12} bold>{text}</Label>
      <Label x={at} y={y + 17} anchor={anchor}>{name}</Label>
    </g>
  );
}
