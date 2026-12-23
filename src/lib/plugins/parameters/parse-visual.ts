/**
 * @module plugins/parameters/parse-visual
 * @description Reads a settings section's `visual`: a built-in drawing bound
 * to parameters by role, a sequence of steps, or a diagram of plain shapes. A
 * role, step or shape that is not understood is dropped and reported; the rest
 * is drawn. Only the listed fields are copied, so nothing else a manifest
 * carries can reach the page.
 * @license GPL-3.0-only
 */

import { isObject, num, str } from "@/lib/plugins/manifest/manifest-values";
import { conditionKeys, readCondition } from "./parse-ui";
import type { ReportProblem } from "./problems";
import {
  DIAGRAM_MAX_SHAPES,
  DIAGRAM_TONES,
  VISUAL_ROLES,
  type BoundVisual,
  type BoundVisualKind,
  type DiagramNumber,
  type DiagramShape,
  type DiagramTone,
  type LiveReading,
  type SettingsVisual,
  type VisualStep,
} from "./settings";

/** Most points of one `path`, and characters of one `text`. */
const MAX_POINTS = 64;
const MAX_TEXT = 80;

/** Numbers each shape needs, besides `path` and `text`. */
const SHAPE_NUMBERS: Readonly<Record<string, readonly string[]>> = {
  line: ["x1", "y1", "x2", "y2"],
  circle: ["cx", "cy", "r"],
  arc: ["cx", "cy", "r", "from", "to"],
  rect: ["x", "y", "width", "height"],
};

interface ReadContext {
  /** The section id, for reports. */
  at: string;
  /** Whether a parameter with this key is declared. */
  has: (key: string) => boolean;
  report: ReportProblem;
}

/** A declared key, or undefined after reporting the missing one. */
function readKey(raw: unknown, { at, has, report }: ReadContext): string | undefined {
  const key = str(raw);
  if (key === undefined) return undefined;
  if (has(key)) return key;
  report({ code: "missingKey", at, detail: key });
  return undefined;
}

function readPair(raw: unknown): [number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const from = num(raw[0]);
  const to = num(raw[1]);
  return from === undefined || to === undefined ? undefined : [from, to];
}

function readNumber(raw: unknown, ctx: ReadContext): DiagramNumber | undefined {
  if (!isObject(raw)) return num(raw);
  const param = readKey(raw.param, ctx);
  const from = readPair(raw.in);
  const to = readPair(raw.out);
  return param && from && to ? { param, in: from, out: to } : undefined;
}

function readStroke(raw: Record<string, unknown>, ctx: ReadContext) {
  const stroke = num(raw.stroke);
  const tone = str(raw.tone);
  const drag = readKey(raw.drag, ctx);
  return {
    ...(tone !== undefined && (DIAGRAM_TONES as readonly string[]).includes(tone) ? { tone: tone as DiagramTone } : {}),
    ...(stroke !== undefined && stroke > 0 ? { stroke: Math.min(stroke, 20) } : {}),
    ...(raw.dashed === true ? { dashed: true } : {}),
    ...(raw.fill === true ? { fill: true } : {}),
    ...(drag !== undefined ? { drag } : {}),
  };
}

function readText(raw: Record<string, unknown>, ctx: ReadContext): DiagramShape | null {
  const x = readNumber(raw.x, ctx);
  const y = readNumber(raw.y, ctx);
  const text = str(raw.text)?.slice(0, MAX_TEXT);
  const value = readKey(raw.value, ctx);
  if (x === undefined || y === undefined || (text === undefined && value === undefined)) return null;
  const size = num(raw.size);
  const { tone } = readStroke(raw, ctx);
  return {
    shape: "text",
    x,
    y,
    ...(text !== undefined ? { text } : {}),
    ...(value !== undefined ? { value } : {}),
    ...(size !== undefined ? { size: Math.max(9, Math.min(size, 40)) } : {}),
    ...(raw.anchor === "start" || raw.anchor === "middle" || raw.anchor === "end" ? { anchor: raw.anchor } : {}),
    ...(tone !== undefined ? { tone } : {}),
  };
}

function readShape(raw: unknown, ctx: ReadContext): DiagramShape | null {
  if (!isObject(raw)) return null;
  const shape = str(raw.shape) ?? "";
  if (shape === "text") return readText(raw, ctx);
  if (shape === "path") {
    if (!Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > MAX_POINTS) return null;
    const points: [DiagramNumber, DiagramNumber][] = [];
    for (const point of raw.points) {
      const x = Array.isArray(point) ? readNumber(point[0], ctx) : undefined;
      const y = Array.isArray(point) ? readNumber(point[1], ctx) : undefined;
      if (x === undefined || y === undefined) return null;
      points.push([x, y]);
    }
    return { shape, points, ...(raw.closed === true ? { closed: true } : {}), ...readStroke(raw, ctx) };
  }
  if (!Object.hasOwn(SHAPE_NUMBERS, shape)) return null;
  const numbers: Record<string, DiagramNumber> = {};
  for (const field of SHAPE_NUMBERS[shape]) {
    const value = readNumber(raw[field], ctx);
    if (value === undefined) return null;
    numbers[field] = value;
  }
  return { shape, ...numbers, ...readStroke(raw, ctx) } as DiagramShape;
}

function readDiagram(raw: Record<string, unknown>, ctx: ReadContext): SettingsVisual | undefined {
  const list = Array.isArray(raw.shapes) ? raw.shapes : [];
  if (list.length > DIAGRAM_MAX_SHAPES) ctx.report({ code: "shapeLimit", at: ctx.at, detail: String(list.length) });
  const shapes: DiagramShape[] = [];
  list.slice(0, DIAGRAM_MAX_SHAPES).forEach((entry, i) => {
    const shape = readShape(entry, ctx);
    if (shape) shapes.push(shape);
    else ctx.report({ code: "shape", at: ctx.at, detail: `shapes[${i}]` });
  });
  if (shapes.length === 0) return undefined;
  const label = str(raw.label);
  return { kind: "diagram", shapes, ...(label !== undefined ? { label } : {}) };
}

function readSteps(raw: Record<string, unknown>, ctx: ReadContext): SettingsVisual | undefined {
  const steps: VisualStep[] = [];
  for (const [i, entry] of (Array.isArray(raw.steps) ? raw.steps : []).entries()) {
    const label = isObject(entry) ? str(entry.label) : undefined;
    if (!isObject(entry) || label === undefined) {
      ctx.report({ code: "step", at: ctx.at, detail: `steps[${i}]` });
      continue;
    }
    const step: VisualStep = { label };
    const duration = readKey(entry.duration, ctx);
    const distance = readKey(entry.distance, ctx);
    if (duration !== undefined) step.duration = duration;
    if (distance !== undefined) step.distance = distance;
    if (entry.visible_if !== undefined) {
      const condition = readCondition(entry.visible_if);
      if (!condition) ctx.report({ code: "condition", at: ctx.at, detail: `steps[${i}]` });
      else if (conditionKeys(condition).every((key) => readKey(key, ctx) !== undefined)) step.visible_if = condition;
    }
    steps.push(step);
  }
  return steps.length > 0 ? { kind: "steps", steps } : undefined;
}

function readLive(raw: unknown): LiveReading | null {
  const topic = isObject(raw) ? str(raw.topic) : undefined;
  const field = isObject(raw) ? str(raw.field) : undefined;
  return topic && field && /^\w+(\.\w+)*$/.test(field) ? { topic, field } : null;
}

function readBound(raw: Record<string, unknown>, kind: BoundVisualKind, ctx: ReadContext): SettingsVisual | undefined {
  const known = (role: string): boolean => {
    if ((VISUAL_ROLES[kind] as readonly string[]).includes(role)) return true;
    ctx.report({ code: "visualRole", at: ctx.at, detail: role });
    return false;
  };
  const bind: Record<string, string> = {};
  for (const [role, rawKey] of Object.entries(isObject(raw.bind) ? raw.bind : {})) {
    const key = known(role) ? readKey(rawKey, ctx) : undefined;
    if (key !== undefined) bind[role] = key;
  }
  if (Object.keys(bind).length === 0) return undefined;
  const visual: BoundVisual = { kind, bind };
  const live: Record<string, LiveReading> = {};
  for (const [role, entry] of Object.entries(isObject(raw.live) ? raw.live : {})) {
    if (!known(role)) continue;
    const reading = readLive(entry);
    if (reading) live[role] = reading;
    else ctx.report({ code: "live", at: ctx.at, detail: role });
  }
  return Object.keys(live).length > 0 ? { ...visual, live } : visual;
}

/** The drawing `raw` declares, or undefined when nothing of it can be drawn. */
export function readVisual(raw: unknown, ctx: ReadContext): SettingsVisual | undefined {
  if (raw === undefined || raw === null) return undefined;
  const kind = isObject(raw) ? (str(raw.kind) ?? "") : "";
  if (!isObject(raw) || !(kind === "steps" || kind === "diagram" || Object.hasOwn(VISUAL_ROLES, kind))) {
    ctx.report({ code: "visualKind", at: ctx.at, detail: kind });
    return undefined;
  }
  let reported = false;
  const inner: ReadContext = {
    ...ctx,
    report: (problem) => {
      reported = true;
      ctx.report(problem);
    },
  };
  const visual =
    kind === "steps"
      ? readSteps(raw, inner)
      : kind === "diagram"
        ? readDiagram(raw, inner)
        : readBound(raw, kind as BoundVisualKind, inner);
  if (!visual && !reported) ctx.report({ code: "visualEmpty", at: ctx.at, detail: kind });
  return visual;
}
