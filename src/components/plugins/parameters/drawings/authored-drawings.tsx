"use client";

/**
 * @module plugins/parameters/drawings/authored-drawings
 * @description The two drawings a manifest composes itself: a sequence of
 * steps, and a diagram of plain shapes. Every number is a constant or a
 * straight-line map from a setting, text is drawn as text, and colours are
 * theme names, so a manifest can only ever draw.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import { Label } from "@/components/fc/visuals/VisualFrame";
import {
  DIAGRAM_HEIGHT,
  evaluateCondition,
  invertScale,
  resolveScale,
  type DiagramNumber,
  type DiagramScale,
  type DiagramShape,
  type DiagramTone,
  type DiagramVisual,
  type StepsVisual,
} from "@/lib/plugins/parameters/settings";
import { cn } from "@/lib/utils";

import type { PanelModel } from "../panel-model";
import { arcPath, bearing, distanceTo, DrawingFrame, Handle, polar, type Point } from "./handle";

/** What happens in turn, each step with how long and how far. */
export function StepsDrawing({ panel, visual }: { panel: PanelModel; visual: StepsVisual }) {
  const t = useTranslations("plugins.drawings");
  const steps = visual.steps.filter((s) => !s.visible_if || evaluateCondition(s.visible_if, panel.values));
  const row = Math.min(52, 240 / Math.max(steps.length, 1));
  const height = row * steps.length + 20;
  const reading = (key: string | undefined) => {
    const value = panel.number(key);
    return key === undefined || value === undefined ? null : panel.text(key, value);
  };
  return (
    <DrawingFrame height={height} label={t("steps", { count: steps.length })}>
      {steps.length > 1 && (
        <line x1={34} x2={34} y1={10 + row / 2} y2={10 + row * (steps.length - 0.5)} className="stroke-border-strong" strokeWidth={2} />
      )}
      {steps.map((step, i) => {
        const y = 10 + row * (i + 0.5);
        const facts = [reading(step.duration), reading(step.distance)].filter((f) => f !== null);
        return (
          <g key={i}>
            <circle cx={34} cy={y} r={6} className="fill-bg-secondary stroke-accent-primary" strokeWidth={2.5} />
            <Label x={56} y={y} anchor="start" tone="ink" size={14}>{panel.words(step.label)}</Label>
            {facts.length > 0 && <Label x={384} y={y} anchor="end" tone="ink" size={14}>{facts.join(", ")}</Label>}
          </g>
        );
      })}
    </DrawingFrame>
  );
}

const STROKE: Readonly<Record<DiagramTone, string>> = {
  ink: "stroke-text-primary",
  muted: "stroke-text-tertiary",
  accent: "stroke-accent-primary",
  good: "stroke-status-success",
  warn: "stroke-status-warning",
  crit: "stroke-status-error",
};
const FILL: Readonly<Record<DiagramTone, string>> = {
  ink: "fill-text-primary/20",
  muted: "fill-text-tertiary/20",
  accent: "fill-accent-primary/20",
  good: "fill-status-success/20",
  warn: "fill-status-warning/20",
  crit: "fill-status-error/20",
};

type Resolved = Record<string, number>;

/** A shape's numbers for the present values, or null while one has none. */
function resolveShape(shape: DiagramShape, panel: PanelModel): Resolved | null {
  const out: Resolved = {};
  const entries: [string, DiagramNumber][] =
    shape.shape === "path"
      ? shape.points.flatMap(([x, y], i): [string, DiagramNumber][] => [[`x${i}`, x], [`y${i}`, y]])
      : Object.entries(shape).filter((e): e is [string, DiagramNumber] => NUMERIC[e[0]] === true);
  for (const [name, number] of entries) {
    const value = resolveScale(number, panel.values);
    if (value === undefined) return null;
    out[name] = value;
  }
  return out;
}

const NUMERIC: Readonly<Record<string, true>> = {
  x1: true, y1: true, x2: true, y2: true, cx: true, cy: true, r: true, from: true, to: true, x: true, y: true, width: true, height: true,
};

/** The number of a shape that `drag` moves, and where in the shape it sits. */
function dragScale(shape: DiagramShape): { name: string; scale: DiagramScale } | null {
  if (shape.shape === "text" || !shape.drag) return null;
  const numbers: [string, unknown][] =
    shape.shape === "path"
      ? shape.points.flatMap(([x, y], i): [string, unknown][] => [[`x${i}`, x], [`y${i}`, y]])
      : Object.entries(shape);
  for (const [name, number] of numbers) {
    if (typeof number === "object" && number !== null && "param" in number && (number as DiagramScale).param === shape.drag) {
      return { name, scale: number as DiagramScale };
    }
  }
  return null;
}

/** Where the handle of a shape stands, and the drawing number a pointer at `p` means. */
function handleOf(shape: DiagramShape, n: Resolved, name: string): { at: Point; read: (p: Point) => number } {
  const centre = { x: n.cx, y: n.cy };
  if (shape.shape === "circle" || shape.shape === "arc") {
    if (name === "r") {
      const at = shape.shape === "arc" ? (n.from + n.to) / 2 : 90;
      return { at: polar(centre, n.r, at), read: (p) => distanceTo(centre, p) };
    }
    if (name === "from" || name === "to") return { at: polar(centre, n.r, n[name]), read: (p) => bearing(centre, p) };
    return { at: centre, read: (p) => (name === "cx" ? p.x : p.y) };
  }
  if (shape.shape === "rect") {
    const at = {
      x: name === "width" ? n.x + n.width : name === "x" ? n.x : n.x + n.width / 2,
      y: name === "height" ? n.y + n.height : name === "y" ? n.y : n.y + n.height / 2,
    };
    return { at, read: (p) => ({ x: p.x, y: p.y, width: p.x - n.x, height: p.y - n.y })[name] ?? 0 };
  }
  // A line or path end: x1 belongs with y1, x3 with y3.
  const end = name.slice(1);
  return { at: { x: n[`x${end}`], y: n[`y${end}`] }, read: (p) => (name.startsWith("x") ? p.x : p.y) };
}

function Shape({ shape, n, panel }: { shape: DiagramShape; n: Resolved; panel: PanelModel }) {
  if (shape.shape === "text") {
    const value = shape.value === undefined ? undefined : panel.values[shape.value];
    const parts = [shape.text && panel.words(shape.text), value !== undefined && shape.value && panel.text(shape.value, value)];
    return (
      <Label x={n.x} y={n.y} anchor={shape.anchor} tone={shape.tone ?? "ink"} size={shape.size ?? 12}>
        {parts.filter(Boolean).join(" ")}
      </Label>
    );
  }
  const tone = shape.tone ?? "ink";
  const common = {
    strokeWidth: shape.stroke ?? 2,
    strokeDasharray: shape.dashed ? "4 4" : undefined,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
    className: cn(STROKE[tone], shape.fill ? FILL[tone] : "fill-none"),
  };
  switch (shape.shape) {
    case "line":
      return <line x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2} {...common} />;
    case "circle":
      return <circle cx={n.cx} cy={n.cy} r={Math.max(n.r, 0)} {...common} />;
    case "arc":
      return <path d={arcPath({ x: n.cx, y: n.cy }, Math.max(n.r, 0), n.from, n.to)} {...common} />;
    case "rect":
      return <rect x={n.x} y={n.y} width={Math.max(n.width, 0)} height={Math.max(n.height, 0)} rx={3} {...common} />;
    case "path": {
      const points = shape.points.map((_, i) => `${n[`x${i}`]},${n[`y${i}`]}`).join(" ");
      return shape.closed ? <polygon points={points} {...common} /> : <polyline points={points} {...common} />;
    }
  }
}

export function DiagramDrawing({ panel, visual }: { panel: PanelModel; visual: DiagramVisual }) {
  const t = useTranslations("plugins.drawings");
  const drawn = visual.shapes.flatMap((shape, index) => {
    const n = resolveShape(shape, panel);
    return n ? [{ shape, n, index }] : [];
  });
  return (
    <DrawingFrame interactive height={DIAGRAM_HEIGHT} label={visual.label ? panel.words(visual.label) : t("diagram")}>
      {drawn.map(({ shape, n, index }) => <Shape key={index} shape={shape} n={n} panel={panel} />)}
      {/* Handles last, so no shape covers one. */}
      {drawn.map(({ shape, n, index }) => {
        const drag = dragScale(shape);
        if (!drag || !panel.shown(drag.scale.param)) return null;
        const { param: key } = drag.scale;
        const { at, read } = handleOf(shape, n, drag.name);
        const value = panel.number(key);
        // Dragging towards a larger number is "up" on the keyboard whichever
        // way the map runs.
        return (
          <Handle
            key={index}
            at={at}
            label={panel.label(key)}
            text={value === undefined ? "—" : panel.text(key, value)}
            value={value}
            min={panel.param(key)?.schema.minimum}
            max={panel.param(key)?.schema.maximum}
            disabled={!panel.editable(key)}
            onMove={(p) => panel.stage(key, invertScale(drag.scale, read(p)))}
            onStep={({ x, y }) => panel.nudge(key, x || y)}
            onRelease={() => panel.release(key)}
          />
        );
      })}
    </DrawingFrame>
  );
}
