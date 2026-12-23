"use client";

/**
 * @module plugins/parameters/drawings/handle
 * @description The point of a drawing the operator can move, by pointer or by
 * arrow keys, and the geometry the drawings share. Angles are degrees
 * clockwise from the top, as a compass reads.
 * @license GPL-3.0-only
 */

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { VisualFrame } from "@/components/fc/visuals/VisualFrame";
import { cn } from "@/lib/utils";

/** A drawing 400 units wide in a box of its own shape, so no space is left over. */
export function DrawingFrame({ label, height, interactive, children }: {
  /** Names the drawing and says what it reads now. */
  label: string;
  height: number;
  interactive?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="w-full" style={{ aspectRatio: `400 / ${height}` }}>
      <VisualFrame label={label} height={height} interactive={interactive} className="!min-h-0">
        {children}
      </VisualFrame>
    </div>
  );
}

export interface Point {
  x: number;
  y: number;
}

export function polar(centre: Point, radius: number, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return { x: centre.x + Math.sin(a) * radius, y: centre.y - Math.cos(a) * radius };
}

/** Degrees clockwise from the top, 0 to 360, from `centre` to `p`. */
export function bearing(centre: Point, p: Point): number {
  return ((Math.atan2(p.x - centre.x, centre.y - p.y) * 180) / Math.PI + 360) % 360;
}

/** `degrees` within half a turn of `near`, so a stop at -120 stays negative. */
export function nearestTurn(degrees: number, near: number): number {
  return near + ((((degrees - near + 180) % 360) + 360) % 360) - 180;
}

export const distanceTo = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** An SVG arc along a circle, clockwise from one angle to another. */
export function arcPath(centre: Point, radius: number, from: number, to: number): string {
  const a = polar(centre, radius, from);
  const b = polar(centre, radius, to);
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}A${radius} ${radius} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

/** The part of a circle between two angles, closed through its centre. */
export function wedgePath(centre: Point, radius: number, from: number, to: number): string {
  return `${arcPath(centre, radius, from, to)}L${centre.x} ${centre.y}Z`;
}

/** A pointer in drawing units. The drawing is centred in its box and scaled to
 * fit (`xMidYMid meet`). */
function drawingPoint(el: SVGElement, e: PointerEvent): Point {
  const svg = el.ownerSVGElement;
  if (!svg) return { x: 0, y: 0 };
  const box = svg.getBoundingClientRect();
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "0 0 400 280").split(" ").map(Number);
  const scale = Math.min(box.width / width, box.height / height) || 1;
  return {
    x: (e.clientX - box.left - (box.width - width * scale) / 2) / scale,
    y: (e.clientY - box.top - (box.height - height * scale) / 2) / scale,
  };
}

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
  PageUp: { x: 0, y: 10 },
  PageDown: { x: 0, y: -10 },
};

export interface HandleProps {
  at: Point;
  label: string;
  /** The value it holds now, spoken. */
  text: string;
  value?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** The pointer took hold of it. */
  onGrab?: () => void;
  /** The pointer moved to `p`, in drawing units. */
  onMove: (p: Point) => void;
  /** Arrow keys: steps to the right and up. */
  onStep: (steps: Point) => void;
  onRelease: () => void;
  /** Drawn instead of the plain dot, around (0, 0). */
  children?: ReactNode;
}

export function Handle({ at, label, text, value, min, max, disabled, onGrab, onMove, onStep, onRelease, children }: HandleProps) {
  return (
    <g
      transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuenow={value ?? 0}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={text}
      aria-disabled={disabled || undefined}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        e.currentTarget.focus();
        onGrab?.();
      }}
      onPointerMove={(e) => {
        if (!disabled && e.buttons === 1) onMove(drawingPoint(e.currentTarget, e));
      }}
      onPointerUp={() => {
        if (!disabled) onRelease();
      }}
      onKeyDown={(e: KeyboardEvent) => {
        const steps = Object.hasOwn(ARROWS, e.key) ? ARROWS[e.key] : null;
        if (!steps || disabled) return;
        e.preventDefault();
        onStep(e.shiftKey ? { x: steps.x * 10, y: steps.y * 10 } : steps);
      }}
      onKeyUp={(e) => {
        if (!disabled && Object.hasOwn(ARROWS, e.key)) onRelease();
      }}
      className={cn("group touch-none outline-none", disabled ? "opacity-60" : "cursor-grab active:cursor-grabbing")}
    >
      {/* Large enough for a finger, whatever is drawn on it. */}
      <circle r={20} fill="transparent" />
      <circle r={13} className="fill-none stroke-accent-primary opacity-0 group-hover:opacity-40 group-focus-visible:opacity-100" strokeWidth={2} />
      {children ?? <circle r={7} className="fill-accent-primary stroke-bg-secondary" strokeWidth={2} />}
    </g>
  );
}

/** What the vehicle reports now: an open mark, never the handle's colour. */
export function LiveMark({ at, text }: { at: Point; text: string }) {
  return (
    <g data-live-mark transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`}>
      <circle r={6} className="fill-none stroke-status-success" strokeWidth={2} />
      <text x={10} dominantBaseline="central" fontSize={10} className="fill-status-success font-mono">
        {text}
      </text>
    </g>
  );
}
