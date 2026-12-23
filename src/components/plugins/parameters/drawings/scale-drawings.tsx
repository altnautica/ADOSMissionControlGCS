"use client";

/**
 * @module plugins/parameters/drawings/scale-drawings
 * @description Values on their scale: the arcs a gimbal may move through, a
 * band with two ends, and one value on its range.
 * @license GPL-3.0-only
 */

import { Fragment } from "react";
import { useTranslations } from "next-intl";

import { Label } from "@/components/fc/visuals/VisualFrame";
import { defaultFor } from "@/lib/plugins/parameters/schema";

import { arcPath, bearing, DrawingFrame, Handle, LiveMark, nearestTurn, polar, wedgePath, type Point } from "./handle";
import { drawnRole, type BoundDrawingProps, type DrawnRole } from "./roles";

const AXES = [
  // Pitch is drawn from the side: level points right, and up is up.
  { axis: "pitch", toBearing: (v: number) => 90 - v, toValue: (b: number) => 90 - b },
  { axis: "yaw", toBearing: (v: number) => v, toValue: (b: number) => b },
  { axis: "roll", toBearing: (v: number) => v, toValue: (b: number) => b },
] as const;

const DIAL = 48;

/** Each axis as a dial with the arc between its stops. */
export function TravelLimitsDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const t = useTranslations("plugins.drawings");
  const dials = AXES.map((a) => ({
    ...a,
    low: drawnRole(props, `${a.axis}_min`, [-180, 180]),
    high: drawnRole(props, `${a.axis}_max`, [-180, 180]),
  })).filter((d) => d.low ?? d.high);
  const width = 400 / Math.max(dials.length, 1);
  return (
    <DrawingFrame interactive height={186} label={t("limits")}>
      {dials.map(({ axis, low, high, toBearing, toValue }, i) => {
        const centre: Point = { x: width * (i + 0.5), y: 72 };
        const from = low?.value;
        const to = high?.value;
        const known = from !== undefined && to !== undefined && to > from;
        const [a, b] = known ? [toBearing(from), toBearing(to)].sort((x, y) => x - y) : [0, 0];
        const stop = (role: DrawnRole | null) =>
          role && role.value !== undefined ? (
            <Handle
              at={polar(centre, DIAL, toBearing(role.value))}
              label={role.label}
              text={role.text}
              value={role.value}
              min={role.min}
              max={role.max}
              disabled={!role.movable}
              // The stop follows the pointer the short way round.
              onMove={(p) => panel.stage(role.key, nearestTurn(toValue(bearing(centre, p)), role.value ?? 0))}
              onStep={({ x, y }) => panel.nudge(role.key, x || y)}
              onRelease={() => panel.release(role.key)}
            />
          ) : null;
        return (
          <g key={axis}>
            <circle cx={centre.x} cy={centre.y} r={DIAL} className="fill-bg-tertiary/60 stroke-border-strong" />
            {known &&
              (b - a >= 360 ? (
                <circle cx={centre.x} cy={centre.y} r={DIAL} className="fill-accent-primary/20 stroke-accent-primary" strokeWidth={2} />
              ) : (
                <path d={wedgePath(centre, DIAL, a, b)} className="fill-accent-primary/20 stroke-accent-primary" strokeWidth={2} strokeLinejoin="round" />
              ))}
            <line x1={centre.x} y1={centre.y} {...lineTo(polar(centre, DIAL - 10, toBearing(0)))} className="stroke-text-tertiary" strokeDasharray="3 4" />
            <circle cx={centre.x} cy={centre.y} r={4} className="fill-text-primary" />
            {stop(low)}
            {stop(high)}
            <Label x={centre.x} y={146} tone="ink" size={13} bold>{t(`axis.${axis}`)}</Label>
            <Label x={centre.x} y={166} size={11}>{`${low?.text ?? "—"} … ${high?.text ?? "—"}`}</Label>
          </g>
        );
      })}
    </DrawingFrame>
  );
}

const lineTo = (p: Point) => ({ x2: p.x, y2: p.y });

const LEFT = 36;
const RIGHT = 364;
const LINE = 86;

/** Two ends on one scale, such as a temperature range. */
export function BandDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const t = useTranslations("plugins.drawings");
  const lower = drawnRole(props, "lower");
  const upper = drawnRole(props, "upper");
  const ends = [lower, upper].filter((r) => r !== null);
  const min = Math.min(...ends.map((r) => r.min));
  const max = Math.max(...ends.map((r) => r.max));
  const x = (v: number) => LEFT + ((v - min) / Math.max(max - min, 1e-9)) * (RIGHT - LEFT);
  const from = x(lower?.value ?? min);
  const to = x(upper?.value ?? max);
  return (
    <DrawingFrame interactive height={140} label={t("band", { lower: lower?.text ?? "—", upper: upper?.text ?? "—" })}>
      <rect x={LEFT} y={LINE - 14} width={RIGHT - LEFT} height={28} rx={4} className="fill-bg-tertiary stroke-border-strong" />
      {to > from && <rect x={from} y={LINE - 14} width={to - from} height={28} className="fill-accent-primary/30" />}
      {[0, 0.25, 0.5, 0.75, 1].map((k) => (
        <line key={k} x1={LEFT + k * (RIGHT - LEFT)} x2={LEFT + k * (RIGHT - LEFT)} y1={LINE + 18} y2={LINE + 24} className="stroke-text-tertiary" />
      ))}
      {ends[0] && (
        <>
          <Label x={LEFT} y={LINE + 38} size={10}>{panel.text(ends[0].key, min)}</Label>
          <Label x={RIGHT} y={LINE + 38} size={10}>{panel.text(ends[0].key, max)}</Label>
        </>
      )}
      {ends.map((role, i) => {
        const at = role === upper ? to : from;
        return (
          <Fragment key={role.key}>
            <line x1={at} x2={at} y1={LINE - 22} y2={LINE + 14} className="stroke-accent-primary" strokeWidth={2} />
            {/* The two readings stand at two heights, so close ends never collide. */}
            <Label x={Math.max(LEFT + 10, Math.min(RIGHT - 10, at))} y={LINE - (i === 0 ? 36 : 54)} tone="ink" size={13} bold>{role.text}</Label>
            {role.live !== undefined && <LiveMark at={{ x: x(role.live), y: LINE + 6 }} text={role.liveText} />}
            <Handle
              at={{ x: at, y: LINE }}
              label={role.label}
              text={role.text}
              value={role.value}
              min={role.min}
              max={role.max}
              disabled={!role.movable}
              onMove={(p) => panel.stage(role.key, min + ((p.x - LEFT) / (RIGHT - LEFT)) * (max - min))}
              onStep={({ x: dx, y: dy }) => panel.nudge(role.key, dx || dy)}
              onRelease={() => panel.release(role.key)}
            />
          </Fragment>
        );
      })}
    </DrawingFrame>
  );
}

const DIAL_CENTRE: Point = { x: 200, y: 128 };
const DIAL_R = 100;
/** The gauge opens at the bottom: 240 degrees of arc. */
const SWEEP = 120;

/** One value on its range, with its default marked. */
export function GaugeDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const role = drawnRole(props, "value");
  if (!role) return null;
  const span = Math.max(role.max - role.min, 1e-9);
  const turn = (v: number) => -SWEEP + ((v - role.min) / span) * 2 * SWEEP;
  const param = panel.param(role.key);
  const fallback = param ? defaultFor(param.schema) : undefined;
  const degrees = turn(role.value ?? role.min);
  return (
    <DrawingFrame interactive height={212} label={`${role.label}: ${role.text}`}>
      <path d={arcPath(DIAL_CENTRE, DIAL_R, -SWEEP, SWEEP)} className="fill-none stroke-bg-tertiary" strokeWidth={12} strokeLinecap="round" />
      {role.value !== undefined && degrees > -SWEEP + 0.5 && (
        <path d={arcPath(DIAL_CENTRE, DIAL_R, -SWEEP, degrees)} className="fill-none stroke-accent-primary" strokeWidth={12} strokeLinecap="round" />
      )}
      {typeof fallback === "number" && (
        <line {...lineFrom(polar(DIAL_CENTRE, DIAL_R + 10, turn(fallback)))} {...lineTo(polar(DIAL_CENTRE, DIAL_R + 18, turn(fallback)))} className="stroke-text-tertiary" strokeWidth={2} />
      )}
      <Label x={DIAL_CENTRE.x} y={DIAL_CENTRE.y - 4} tone="ink" size={30} bold>{role.text}</Label>
      <Label x={DIAL_CENTRE.x} y={DIAL_CENTRE.y + 24} size={12}>{role.label}</Label>
      <Label x={polar(DIAL_CENTRE, DIAL_R, -SWEEP).x} y={200} size={11}>{panel.text(role.key, role.min)}</Label>
      <Label x={polar(DIAL_CENTRE, DIAL_R, SWEEP).x} y={200} size={11}>{panel.text(role.key, role.max)}</Label>
      {role.live !== undefined && <LiveMark at={polar(DIAL_CENTRE, DIAL_R, turn(role.live))} text={role.liveText} />}
      <Handle
        at={polar(DIAL_CENTRE, DIAL_R, degrees)}
        label={role.label}
        text={role.text}
        value={role.value}
        min={role.min}
        max={role.max}
        disabled={!role.movable}
        onMove={(p) => {
          const b = nearestTurn(bearing(DIAL_CENTRE, p), 0);
          panel.stage(role.key, role.min + ((Math.max(-SWEEP, Math.min(SWEEP, b)) + SWEEP) / (2 * SWEEP)) * span);
        }}
        onStep={({ x, y }) => panel.nudge(role.key, x || y)}
        onRelease={() => panel.release(role.key)}
      />
    </DrawingFrame>
  );
}

const lineFrom = (p: Point) => ({ x1: p.x, y1: p.y });
