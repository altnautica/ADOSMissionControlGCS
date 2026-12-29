"use client";

/**
 * @module fc/visuals/SticksVisual
 * @description The transmitter as the flight controller sees it: both sticks,
 * then a bar per channel with its calibrated end points.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, pulse01, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

const CHANNELS = 16;
const BOX = 104;

/** MSP_RC reports the sticks after the receiver map: roll, pitch, yaw, throttle. */
const mapped = (firmware: string | null) => firmware === "betaflight" || firmware === "inav";

/** 1-based channel numbers of the four stick axes. */
export function stickChannels(values: FcValues, firmware: string | null): { roll: number; pitch: number; throttle: number; yaw: number } {
  const msp = mapped(firmware);
  const ch = (fallback: number, ...names: string[]) => firstOf(values, ...names)?.value || fallback;
  return {
    roll: ch(1, "RCMAP_ROLL", "RC_MAP_ROLL"),
    pitch: ch(2, "RCMAP_PITCH", "RC_MAP_PITCH"),
    throttle: ch(msp ? 4 : 3, "RCMAP_THROTTLE", "RC_MAP_THROTTLE"),
    yaw: ch(msp ? 3 : 4, "RCMAP_YAW", "RC_MAP_YAW"),
  };
}

/** Where each stick stands, -0.5 to 0.5, up and right positive; null where its channel is silent. */
export function stickPositions(values: FcValues, firmware: string | null, channels: readonly number[] | undefined) {
  const map = stickChannels(values, firmware);
  const at = (axis: keyof typeof map) => {
    const n = map[axis];
    const us = channels?.[n - 1];
    if (!us) return null;
    const reversed = values.get(`RC${n}_REVERSED`) === 1 || (values.get(`RC${n}_REV`) ?? 1) < 0;
    // ArduPilot reads a long pitch pulse as nose up, which is the stick pulled back.
    const back = axis === "pitch" && firmware?.startsWith("ardupilot") === true;
    return (pulse01(us) - 0.5) * (reversed === back ? 1 : -1);
  };
  return { roll: at("roll"), pitch: at("pitch"), throttle: at("throttle"), yaw: at("yaw") };
}

export function SticksVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.sticks");
  const { firmware } = useVehicle();
  const map = stickChannels(values, firmware);
  const left = useRef<SVGCircleElement>(null);
  const right = useRef<SVGCircleElement>(null);
  const bars = useRef<(SVGRectElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const rc = live("rc");
    if (note.current) note.current.hidden = rc !== null;
    const us = (n: number) => rc?.channels[n - 1] || null;
    const move = (dot: SVGCircleElement | null, x: number | null, y: number | null) => {
      show(dot, x !== null && y !== null);
      if (dot && x !== null && y !== null) {
        dot.setAttribute("cx", String(x * BOX));
        dot.setAttribute("cy", String(-y * BOX));
      }
    };
    const sticks = stickPositions(values, firmware, rc?.channels);
    move(left.current, sticks.yaw, sticks.throttle);
    move(right.current, sticks.roll, sticks.pitch);
    for (let i = 0; i < CHANNELS; i++) {
      const v = us(i + 1);
      const bar = bars.current[i];
      show(bar, v !== null);
      if (bar && v !== null) bar.setAttribute("width", String(pulse01(v) * 128));
      write(numbers.current[i], v === null ? "—" : String(v));
    }
  });

  return (
    <VisualFrame label={t("label")} note={note}>
      {([[104, left, "yaw", "throttle"], [296, right, "roll", "pitch"]] as const).map(([x, dot, across, up]) => (
        <g key={across} transform={`translate(${x} 62)`}>
          <rect x={-60} y={-60} width={120} height={120} rx={14} className="fill-bg-tertiary stroke-border-strong" />
          <path d="M-52 0H52M0 -52V52" className="stroke-border-strong" strokeDasharray="2 4" />
          <circle ref={dot} r={11} className="fill-accent-primary" style={{ display: "none" }} />
          {/* The numbers there are the firmware's order, not the inputs of the receiver map. */}
          <Label x={0} y={71}>{mapped(firmware) ? `${t(across)} · ${t(up)}` : t("axes", { across: t(across), up: t(up), a: map[across], b: map[up] })}</Label>
        </g>
      ))}
      {Array.from({ length: CHANNELS }, (_, i) => {
        const n = i + 1;
        const x = i < CHANNELS / 2 ? 28 : 224;
        const y = 150 + (i % (CHANNELS / 2)) * 18;
        const min = firstOf(values, `RC${n}_MIN`)?.value;
        const max = firstOf(values, `RC${n}_MAX`)?.value;
        return (
          <g key={n}>
            <Label x={x - 6} y={y + 5} anchor="end">{n}</Label>
            <rect x={x} y={y} width={128} height={10} rx={3} className="fill-bg-tertiary" />
            <rect ref={(el) => { bars.current[i] = el; }} x={x} y={y} height={10} rx={3} className="fill-accent-primary/80" style={{ display: "none" }} />
            {[min, max].map((us, k) =>
              us === undefined ? null : <line key={k} x1={x + pulse01(us) * 128} x2={x + pulse01(us) * 128} y1={y - 2} y2={y + 12} className="stroke-text-primary" strokeWidth={1.5} />,
            )}
            <Label x={x + 134} y={y + 5} anchor="start" textRef={(el) => { numbers.current[i] = el; }} />
          </g>
        );
      })}
    </VisualFrame>
  );
}
