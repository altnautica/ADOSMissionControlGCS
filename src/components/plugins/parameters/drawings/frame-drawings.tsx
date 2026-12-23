"use client";

/**
 * @module plugins/parameters/drawings/frame-drawings
 * @description What the camera picture will look like: a thermal scene in the
 * chosen colours, and a frame with the point, box or centre zone a setting
 * places in it.
 * @license GPL-3.0-only
 */

import { useId } from "react";
import { useTranslations } from "next-intl";

import { Label } from "@/components/fc/visuals/VisualFrame";
import { RAMP_COLOURS, rampColour, rampOf } from "@/lib/plugins/parameters/palette-ramps";
import type { PaletteRamp } from "@/lib/plugins/parameters/settings";
import { parameterOptions } from "@/lib/plugins/parameters/words";

import { DrawingFrame, Handle, LiveMark } from "./handle";
import { drawnRole, type BoundDrawingProps } from "./roles";

/** A warm body, a warm engine and a cooling wall over cold ground. */
const HEAT_SPOTS = [
  { cx: 120, cy: 120, rx: 26, ry: 58, heat: 1 },
  { cx: 120, cy: 66, rx: 17, ry: 19, heat: 0.95 },
  { cx: 262, cy: 146, rx: 62, ry: 30, heat: 0.75 },
  { cx: 330, cy: 70, rx: 40, ry: 34, heat: 0.45 },
] as const;

export function PaletteDrawing({ panel, visual }: BoundDrawingProps) {
  const t = useTranslations("plugins.drawings");
  const id = useId().replace(/[^\w-]/g, "");
  const key = visual.bind.palette;
  const param = panel.param(key);
  const value = panel.values[key];
  const option = param && parameterOptions(param, panel.strings).find((o) => o.value === value);
  const ramp: PaletteRamp | null = rampOf(option);
  const name = option?.label ?? "—";
  return (
    <DrawingFrame height={246} label={t("palette", { name })}>
      {ramp ? (
        <g>
          <defs>
            <linearGradient id={`${id}-bar`}>
              {RAMP_COLOURS[ramp].map((colour, i, all) => (
                <stop key={i} offset={i / (all.length - 1)} stopColor={colour} />
              ))}
            </linearGradient>
            <linearGradient id={`${id}-sky`} x2="0" y2="1">
              <stop offset="0" stopColor={rampColour(ramp, 0.06)} />
              <stop offset="1" stopColor={rampColour(ramp, 0.3)} />
            </linearGradient>
            {HEAT_SPOTS.map((spot, i) => (
              <radialGradient key={i} id={`${id}-${i}`}>
                {[0, 0.35, 0.7].map((at) => (
                  <stop key={at} offset={at} stopColor={rampColour(ramp, spot.heat - at * (spot.heat - 0.25))} />
                ))}
                <stop offset="1" stopColor={rampColour(ramp, 0.22)} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          <rect x={20} y={10} width={360} height={186} rx={4} fill={`url(#${id}-sky)`} />
          {HEAT_SPOTS.map(({ cx, cy, rx, ry }, i) => (
            <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}-${i})`} />
          ))}
          <rect x={20} y={208} width={360} height={10} rx={2} fill={`url(#${id}-bar)`} />
        </g>
      ) : (
        <rect x={20} y={10} width={360} height={208} rx={4} className="fill-bg-tertiary stroke-border-strong" />
      )}
      <Label x={20} y={234} anchor="start">{t("cold")}</Label>
      <Label x={200} y={234} tone="ink">{name}</Label>
      <Label x={380} y={234} anchor="end">{t("hot")}</Label>
    </DrawingFrame>
  );
}

const TOP = 16;
const FRAME_H = 216;

export function FramePointDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const t = useTranslations("plugins.drawings");
  const x = drawnRole(props, "x", [0, 1]);
  const y = drawnRole(props, "y", [0, 1]);
  const width = drawnRole(props, "width");
  const height = drawnRole(props, "height");
  const zone = drawnRole(props, "zone", [0, 1]);
  // Pixel settings give the frame its own shape; fractions leave it 16 by 9.
  const [spanX, spanY] = [x ? x.max - x.min : 1, y ? y.max - y.min : 1];
  const aspect = x && y && spanX > 2 && spanY > 2 ? Math.max(1, Math.min(2, spanX / spanY)) : 16 / 9;
  const w = Math.min(368, FRAME_H * aspect);
  const h = w / aspect;
  const left = 200 - w / 2;
  const centre = { x: 200, y: TOP + h / 2 };
  const at = {
    x: x ? left + (((x.value ?? (x.min + x.max) / 2) - x.min) / spanX) * w : centre.x,
    y: y ? TOP + (((y.value ?? (y.min + y.max) / 2) - y.min) / spanY) * h : centre.y,
  };
  const boxW = width?.value === undefined ? 0 : (width.value / spanX) * w;
  const boxH = height?.value === undefined ? 0 : (height.value / spanY) * h;
  const zoneR = zone?.value === undefined ? 0 : (zone.value / Math.max(zone.max, 1e-9)) * (h / 2);
  const point = x ?? y;
  return (
    <DrawingFrame interactive height={262} label={t("frame", { x: x?.text ?? "—", y: y?.text ?? "—" })}>
      <rect x={left} y={TOP} width={w} height={h} rx={4} className="fill-bg-tertiary/60 stroke-border-strong" strokeWidth={1.5} />
      <path d={`M${left + w / 3} ${TOP}V${TOP + h}M${left + (2 * w) / 3} ${TOP}V${TOP + h}M${left} ${TOP + h / 3}H${left + w}M${left} ${TOP + (2 * h) / 3}H${left + w}`} className="stroke-border-default" />
      {zone && (
        <>
          <circle cx={centre.x} cy={centre.y} r={zoneR} className="fill-accent-primary/15 stroke-accent-primary" strokeDasharray="4 4" />
          <Handle
            at={{ x: centre.x + zoneR, y: centre.y }}
            label={zone.label}
            text={zone.text}
            value={zone.value}
            min={zone.min}
            max={zone.max}
            disabled={!zone.movable}
            onMove={(p) => panel.stage(zone.key, (Math.hypot(p.x - centre.x, p.y - centre.y) / (h / 2)) * zone.max)}
            onStep={(s) => panel.nudge(zone.key, s.x || s.y)}
            onRelease={() => panel.release(zone.key)}
          />
          {!point && <Label x={200} y={TOP + h + 20} tone="ink" size={12}>{`${zone.label}: ${zone.text}`}</Label>}
        </>
      )}
      {boxW > 0 && boxH > 0 && (
        <rect x={at.x - boxW / 2} y={at.y - boxH / 2} width={boxW} height={boxH} className="fill-accent-primary/15 stroke-accent-primary" strokeWidth={1.5} />
      )}
      {point && (
        <>
          <path d={`M${at.x} ${TOP}V${TOP + h}M${left} ${at.y}H${left + w}`} className="stroke-accent-primary/40" />
          <Label x={200} y={TOP + h + 20} tone="ink" size={12}>{`${x?.text ?? "—"}, ${y?.text ?? "—"}`}</Label>
          {x?.live !== undefined && y?.live !== undefined && (
            <LiveMark at={{ x: left + ((x.live - x.min) / spanX) * w, y: TOP + ((y.live - y.min) / spanY) * h }} text={`${x.liveText}, ${y.liveText}`} />
          )}
          <Handle
            at={at}
            label={[x, y].flatMap((r) => (r ? [r.label] : [])).join(", ")}
            text={`${x?.text ?? "—"}, ${y?.text ?? "—"}`}
            value={point.value}
            min={point.min}
            max={point.max}
            disabled={!x?.movable && !y?.movable}
            onMove={(p) => {
              if (x?.movable) panel.stage(x.key, x.min + ((p.x - left) / w) * spanX);
              if (y?.movable) panel.stage(y.key, y.min + ((p.y - TOP) / h) * spanY);
            }}
            onStep={(s) => {
              if (s.x && x?.movable) panel.nudge(x.key, s.x);
              // Rows count downwards, so up is a smaller number.
              if (s.y && y?.movable) panel.nudge(y.key, -s.y);
            }}
            onRelease={() => {
              if (x) panel.release(x.key);
              if (y) panel.release(y.key);
            }}
          />
        </>
      )}
    </DrawingFrame>
  );
}
