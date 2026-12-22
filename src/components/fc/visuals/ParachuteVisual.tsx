"use client";

/**
 * @module fc/visuals/ParachuteVisual
 * @description The height below which the parachute stays shut, with the vehicle at its
 * height now and how fast it is sinking against the emergency limit.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, shown } from "./VisualFrame";


const GROUND = 250;
const TOP = 40;

export function ParachuteVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.parachute");
  const min = values.get("CHUTE_ALT_MIN") ?? null;
  const sinkLimit = values.get("CHUTE_CRT_SINK") || null;
  const off = values.get("CHUTE_ENABLED") === 0;
  const reach = Math.max((min ?? 10) * 3, 30);
  const yOf = (m: number) => GROUND - clamp01(m / reach) * (GROUND - TOP);
  const craft = useRef<SVGGElement>(null);
  const height = useRef<SVGTextElement>(null);
  const sink = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const alt = live("position")?.relativeAlt ?? null;
    const climb = live("vfr")?.climb ?? null;
    if (note.current) note.current.hidden = alt !== null;
    show(craft.current, alt !== null);
    if (alt !== null) craft.current?.setAttribute("transform", `translate(130 ${yOf(alt)})`);
    write(height.current, shown(alt, "m", 1));
    write(sink.current, shown(climb === null ? null : Math.max(0, -climb), "m/s", 1));
  });

  return (
    <VisualFrame label={t("label", { min: shown(min, "m"), sink: shown(sinkLimit, "m/s", 1) })} note={note}>
      <g className={off ? "opacity-45" : undefined}>
        <rect x={20} y={TOP} width={220} height={(min === null ? GROUND : yOf(min)) - TOP} className="fill-status-success/10" />
        {min !== null && (
          <>
            <rect x={20} y={yOf(min)} width={220} height={GROUND - yOf(min)} className="fill-status-error/10" />
            <line x1={20} x2={240} y1={yOf(min)} y2={yOf(min)} className="stroke-status-warning" strokeWidth={2} strokeDasharray="6 4" />
            <Label x={26} y={yOf(min) - 10} anchor="start" tone="ink">{t("opensAbove", { m: shown(min, "m") })}</Label>
            <Label x={26} y={yOf(min) + 13} anchor="start">{t("tooLow")}</Label>
          </>
        )}
      </g>
      <line x1={12} x2={248} y1={GROUND} y2={GROUND} className="stroke-text-tertiary" strokeWidth={2} />
      <g ref={craft} style={{ display: "none" }}>
        <path d="M-22 -22q22 -26 44 0zM-22 -22L0 0L22 -22" className="fill-accent-primary/25 stroke-accent-primary" strokeWidth={1.5} strokeLinejoin="round" />
        <path d="M-9 0h18" className="stroke-text-primary" strokeWidth={5} strokeLinecap="round" />
      </g>
      <Label x={320} y={70}>{t("height")}</Label>
      <Label x={320} y={92} tone="ink" size={20} bold textRef={height} />
      <Label x={320} y={140}>{t("sinking")}</Label>
      <Label x={320} y={162} tone="ink" size={20} bold textRef={sink} />
      <Label x={320} y={188}>{sinkLimit === null ? t("noSinkLimit") : t("sinkLimit", { v: shown(sinkLimit, "m/s", 1) })}</Label>
      {off && <Label x={320} y={30} tone="warn">{t("off")}</Label>}
    </VisualFrame>
  );
}
