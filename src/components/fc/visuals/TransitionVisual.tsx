"use client";

/**
 * @module fc/visuals/TransitionVisual
 * @description Hover to forward flight against airspeed: where the wing starts
 * to carry, where the lift motors stop, and how fast the vehicle is now.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const X = 30;
const W = 340;
const TOP = 60;
const TALL = 130;

export function TransitionVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.transition");
  const read = (...names: string[]) => firstOf(values, ...names)?.value ?? null;
  const blend = read("Q_ASSIST_SPEED", "VT_ARSP_BLEND");
  const done = read("AIRSPEED_MIN", "VT_ARSP_TRANS");
  // When the vehicle gives up; ArduPilot takes 0 as never.
  const limit = read("VT_TRANS_TIMEOUT", "Q_TRANS_FAIL");
  const time = limit ? shown(limit, "s", 1) : limit === 0 ? t("noLimit") : "—";
  const top = Math.max(done ?? 0, blend ?? 0, 10) * 1.6;
  const at = (v: number) => X + clamp01(v / top) * W;
  const from = blend !== null && blend > 0 ? at(blend) : X;
  const to = done !== null ? at(done) : X + W / 2;
  const needle = useRef<SVGLineElement>(null);
  const now = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const v = live("vfr")?.airspeed ?? null;
    show(needle.current, v !== null);
    if (note.current) note.current.hidden = v !== null;
    if (v !== null) needle.current?.setAttribute("transform", `translate(${at(v)} 0)`);
    write(now.current, shown(v, "m/s", 1));
  });
  const bottom = TOP + TALL;
  return (
    <VisualFrame label={t("label", { done: shown(done, "m/s", 1), time })} note={note} height={280}>
      <path d={`M${X} ${TOP}H${from}L${to} ${bottom}H${X}z`} className="fill-accent-primary/30" />
      <path d={`M${X + W} ${TOP}H${to}L${from} ${bottom}H${X + W}z`} className="fill-status-success/25" />
      <path d={`M${X} ${TOP}H${from}L${to} ${bottom}`} className="fill-none stroke-accent-primary" strokeWidth={2.5} />
      <path d={`M${from} ${bottom}L${to} ${TOP}H${X + W}`} className="fill-none stroke-status-success" strokeWidth={2.5} />
      <line x1={X} x2={X + W} y1={bottom} y2={bottom} className="stroke-border-strong" />
      <Label x={X} y={TOP - 12} anchor="start" tone="accent" size={12}>{t("lift")}</Label>
      <Label x={X + W} y={TOP - 12} anchor="end" tone="good" size={12}>{t("wing")}</Label>
      {blend !== null && blend > 0 && (
        <>
          <line x1={from} x2={from} y1={TOP} y2={bottom + 8} className="stroke-text-tertiary" strokeDasharray="3 3" />
          <Label x={from} y={bottom + 18} tone="ink" size={12}>{shown(blend, "", 1)}</Label>
        </>
      )}
      {done !== null && (
        <>
          <line x1={to} x2={to} y1={TOP} y2={bottom + 8} className="stroke-text-tertiary" strokeDasharray="3 3" />
          <Label x={to} y={bottom + 18} tone="ink" size={12}>{shown(done, "", 1)}</Label>
        </>
      )}
      <Label x={X + W} y={bottom + 18} anchor="end">{t("airspeed")}</Label>
      <line ref={needle} y1={TOP - 6} y2={bottom + 6} className="stroke-text-primary" strokeWidth={3} strokeLinecap="round" style={{ display: "none" }} />
      <Label x={X} y={20} anchor="start" tone="ink" size={18} bold textRef={now} />
      <Label x={X + W} y={20} anchor="end">{t("time", { s: time })}</Label>
      <Label x={X} y={bottom + 46} anchor="start">{t("caption")}</Label>
    </VisualFrame>
  );
}
