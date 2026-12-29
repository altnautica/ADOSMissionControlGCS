/**
 * @module home/flight/draw-flight-display
 * @description Paints the flight display on a canvas: horizon, pitch ladder,
 * roll arc, heading strip, speed and height tapes, and the status corners.
 * Everything scales with the pane, so it reads the same as a small instrument
 * and as the main view. Over a live picture the sky and ground are left out
 * and only the symbology is drawn.
 * @license GPL-3.0-only
 */

import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import type { FlightDisplayFrame, Lamp } from "./read-flight-display";

/** Colours resolved from the theme by the component (canvas cannot read `var()`). */
export interface FlightDisplayPalette {
  ink: string;
  muted: string;
  good: string;
  warn: string;
  crit: string;
  accent: string;
  skyTop: string;
  skyLow: string;
  groundHigh: string;
  groundLow: string;
  box: string;
}

export interface FlightDisplayLabels {
  armed: string;
  disarmed: string;
  noAttitude: string;
  noFix: string;
  sats: string;
}

const FONT = '"JetBrains Mono", monospace';
const CARDINAL: Record<number, string> = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
const ROLL_TICKS = [10, 20, 30, 45, 60];
/** The solid strips above and below the picture, in design pixels. */
const HEADING_STRIP = 22;
const STATUS_STRIP = 24;
const rad = (deg: number) => (deg * Math.PI) / 180;

type Ctx = CanvasRenderingContext2D;

interface Pen {
  ctx: Ctx;
  p: FlightDisplayPalette;
  /** Size of one design pixel in this pane. */
  s: number;
  w: number;
  h: number;
}

function text(
  { ctx, s }: Pen,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  bold = false,
) {
  ctx.font = `${bold ? "600 " : ""}${Math.round(size * s)}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  // An outline keeps the ink legible over sky, ground and any picture.
  ctx.lineWidth = Math.max(2, 2.5 * s);
  ctx.strokeStyle = "rgba(0,0,0,0.65)";
  ctx.lineJoin = "round";
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function line(ctx: Ctx, x1: number, y1: number, x2: number, y2: number) {
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
}

/** Strokes the current path twice: a dark halo, then the ink. */
function strokeInk({ ctx, s }: Pen, color: string, width: number) {
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = (width + 1.6) * s;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width * s;
  ctx.stroke();
}

function drawHorizon(pen: Pen, f: FlightDisplayFrame, overPicture: boolean, labels: FlightDisplayLabels) {
  const { ctx, p, s, w, h } = pen;
  const cx = w / 2;
  const cy = h / 2;
  if (f.roll === null || f.pitch === null) {
    // A level horizon nobody measured would read as "the aircraft is level".
    if (!overPicture) {
      ctx.fillStyle = p.box;
      ctx.fillRect(0, 0, w, h);
    }
    text(pen, labels.noAttitude, cx, cy, 14, p.muted, "center", true);
    return;
  }
  const perDeg = h / 55;
  const far = Math.hypot(w, h);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-rad(f.roll));
  const horizon = f.pitch * perDeg;
  if (!overPicture) {
    const sky = ctx.createLinearGradient(0, horizon - h, 0, horizon);
    sky.addColorStop(0, p.skyTop);
    sky.addColorStop(1, p.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(-far, horizon - far * 2, far * 2, far * 2);
    const ground = ctx.createLinearGradient(0, horizon, 0, horizon + h);
    ground.addColorStop(0, p.groundHigh);
    ground.addColorStop(1, p.groundLow);
    ctx.fillStyle = ground;
    ctx.fillRect(-far, horizon, far * 2, far * 2);
  }
  ctx.beginPath();
  line(ctx, -far, horizon, far, horizon);
  strokeInk(pen, p.ink, 1.2);

  // Ladder: every 5 degrees, kept clear of the heading strip and status rows.
  const reach = h * 0.3;
  ctx.beginPath();
  ctx.rect(-w, -reach, w * 2, reach * 2);
  ctx.clip();
  for (let deg = -90; deg <= 90; deg += 5) {
    if (deg === 0) continue;
    const y = (f.pitch - deg) * perDeg;
    if (Math.abs(y) > reach + 10 * s) continue;
    const half = (deg % 10 === 0 ? 34 : 16) * s;
    ctx.beginPath();
    line(ctx, -half, y, half, y);
    // Below the horizon the end ticks point up, back to level.
    if (deg % 10 === 0) {
      const tick = (deg > 0 ? 5 : -5) * s;
      line(ctx, -half, y, -half, y + tick);
      line(ctx, half, y, half, y + tick);
    }
    strokeInk(pen, p.ink, 1.2);
    if (deg % 10 === 0) {
      text(pen, String(Math.abs(deg)), -half - 12 * s, y, 10, p.ink);
      text(pen, String(Math.abs(deg)), half + 12 * s, y, 10, p.ink);
    }
  }
  ctx.restore();

  // Aircraft symbol: fixed to the pane.
  ctx.beginPath();
  line(ctx, cx - 58 * s, cy, cx - 26 * s, cy);
  line(ctx, cx + 26 * s, cy, cx + 58 * s, cy);
  line(ctx, cx - 16 * s, cy + 9 * s, cx, cy);
  line(ctx, cx, cy, cx + 16 * s, cy + 9 * s);
  strokeInk(pen, p.accent, 3);
}

function drawRollArc(pen: Pen, roll: number | null) {
  if (roll === null) return;
  const { ctx, p, s, w, h } = pen;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(h * 0.36, w * 0.32);
  ctx.beginPath();
  ctx.arc(cx, cy, r, rad(-150), rad(-30));
  for (const tick of [0, ...ROLL_TICKS, ...ROLL_TICKS.map((t) => -t)]) {
    const a = rad(tick - 90);
    const len = (tick % 30 === 0 ? 9 : 5) * s;
    line(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
  }
  strokeInk(pen, p.ink, 1.2);
  const a = rad(-roll - 90);
  const tip = r - 2 * s;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(a) * tip, cy + Math.sin(a) * tip);
  ctx.lineTo(cx + Math.cos(a - 0.045) * (tip - 10 * s), cy + Math.sin(a - 0.045) * (tip - 10 * s));
  ctx.lineTo(cx + Math.cos(a + 0.045) * (tip - 10 * s), cy + Math.sin(a + 0.045) * (tip - 10 * s));
  ctx.closePath();
  ctx.fillStyle = Math.abs(roll) > 45 ? p.warn : p.accent;
  ctx.fill();
}

function drawHeading(pen: Pen, heading: number | null) {
  const { ctx, p, s, w } = pen;
  const height = HEADING_STRIP * s;
  ctx.fillStyle = p.box;
  ctx.fillRect(0, 0, w, height);
  const cx = w / 2;
  const box = 38 * s;
  // A label nearer than this would stick out from behind the heading box.
  const clear = box / 2 + 10 * s;
  if (heading !== null) {
    const perDeg = w / 110;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, height);
    ctx.clip();
    for (let deg = Math.ceil((heading - 58) / 5) * 5; deg <= heading + 58; deg += 5) {
      const at = ((deg % 360) + 360) % 360;
      const x = cx + (deg - heading) * perDeg;
      const name = CARDINAL[at];
      if (Math.abs(x - cx) >= clear) {
        if (name) text(pen, name, x, height * 0.45, 11, p.ink, "center", true);
        else if (at % 15 === 0) text(pen, String(at), x, height * 0.45, 9, p.muted);
      }
      ctx.beginPath();
      line(ctx, x, height - (at % 15 === 0 ? 5 : 3) * s, x, height);
      ctx.strokeStyle = p.muted;
      ctx.lineWidth = s;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = "#000";
  ctx.fillRect(cx - box / 2, 0, box, height);
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = s;
  ctx.strokeRect(cx - box / 2, 0.5, box, height - 1);
  const value = heading === null ? NO_DATA_GLYPH : String(((Math.round(heading) % 360) + 360) % 360).padStart(3, "0");
  text(pen, value, cx, height / 2, 12, p.ink, "center", true);
}

interface Tape {
  side: "left" | "right";
  value: number | null;
  /** Units shown over the tape's height. */
  span: number;
  step: number;
  digits: number;
  unit: string;
  floor?: number;
}

function drawTape(pen: Pen, { side, value, span, step, digits, unit, floor }: Tape) {
  const { ctx, p, s, w, h } = pen;
  const width = 46 * s;
  const top = h * 0.2;
  const tall = h * 0.6;
  const x = side === "left" ? 0 : w - width;
  const cy = h / 2;
  ctx.fillStyle = p.box;
  ctx.fillRect(x, top, width, tall);
  const edge = side === "left" ? width : w - width;
  const inward = side === "left" ? -1 : 1;
  if (value !== null) {
    const per = tall / span;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top, width, tall);
    ctx.clip();
    for (let v = Math.ceil((value - span / 2) / step) * step; v <= value + span / 2; v += step) {
      if (floor !== undefined && v < floor) continue;
      const y = cy - (v - value) * per;
      const major = Math.round(v / step) % 2 === 0;
      ctx.beginPath();
      line(ctx, edge, y, edge + inward * (major ? 9 : 5) * s, y);
      ctx.strokeStyle = p.muted;
      ctx.lineWidth = s;
      ctx.stroke();
      // A label cut in half by the end of the tape, or on its unit, is left out.
      if (major && y > top + 7 * s && y < top + tall - 16 * s) text(pen, String(v), edge + inward * 13 * s, y, 10, p.muted, side === "left" ? "right" : "left");
    }
    ctx.restore();
  }
  const boxH = 22 * s;
  const point = 6 * s;
  ctx.beginPath();
  ctx.moveTo(side === "left" ? 0 : w, cy - boxH / 2);
  ctx.lineTo(edge, cy - boxH / 2);
  ctx.lineTo(edge - inward * point, cy);
  ctx.lineTo(edge, cy + boxH / 2);
  ctx.lineTo(side === "left" ? 0 : w, cy + boxH / 2);
  ctx.closePath();
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = s;
  ctx.stroke();
  text(pen, value === null ? NO_DATA_GLYPH : value.toFixed(digits), x + width / 2, cy, 13, p.ink, "center", true);
  // Inside the tape: the picture's own buttons cover the space above it.
  text(pen, unit, x + width / 2, top + tall - 7 * s, 9, p.muted);
}

const LAMP_COLOR = (p: FlightDisplayPalette, l: Lamp) =>
  l === "bad" ? p.crit : l === "warn" ? p.warn : l === "ok" ? p.good : p.muted;

function drawStatus(pen: Pen, f: FlightDisplayFrame, labels: FlightDisplayLabels, battery: "good" | "warning" | "critical" | undefined) {
  const { ctx, p, s, w, h } = pen;
  const row = STATUS_STRIP * s;
  const y = h - row / 2;
  ctx.fillStyle = p.box;
  ctx.fillRect(0, h - row, w, row);
  const pad = 8 * s;
  const batteryInk = battery === "critical" ? p.crit : battery === "warning" ? p.warn : p.ink;
  const pct = f.batteryPct === null ? NO_DATA_GLYPH : `${Math.round(f.batteryPct)}%`;
  const volts = f.batteryVolts === null ? "" : ` ${f.batteryVolts.toFixed(1)}V`;
  text(pen, pct + volts, pad, y, 11, f.batteryPct === null && !volts ? p.muted : batteryInk, "left", true);
  text(pen, "EKF", w * 0.42, y, 11, LAMP_COLOR(p, f.ekf), "center", true);
  text(pen, "VIBE", w * 0.55, y, 11, LAMP_COLOR(p, f.vibration), "center", true);
  const fixed = f.gpsFix !== null && f.gpsFix >= 3;
  const fix = f.gpsFix === null ? NO_DATA_GLYPH : fixed ? "3D" : f.gpsFix === 2 ? "2D" : labels.noFix;
  const sats = f.satellites === null ? "" : ` ${f.satellites}${labels.sats}`;
  text(pen, `GPS ${fix}${sats}`, w - pad, y, 11, f.gpsFix === null ? p.muted : fixed ? p.ink : p.warn, "right", true);

  // Arm state and mode side by side, clear of the ladder: the two readings an
  // operator looks for first.
  const state = f.armed === null ? NO_DATA_GLYPH : f.armed ? labels.armed : labels.disarmed;
  const stateInk = f.armed === null ? p.muted : f.armed ? p.crit : p.ink;
  text(pen, state, w / 2 - 6 * s, h - row - 13 * s, 13, stateInk, "right", true);
  text(pen, f.mode ?? NO_DATA_GLYPH, w / 2 + 6 * s, h - row - 13 * s, 13, f.mode ? p.accent : p.muted, "left", true);
  const low = h * 0.8 + 12 * s;
  const air = f.airspeed === null ? NO_DATA_GLYPH : f.airspeed.toFixed(1);
  text(pen, `AS ${air}`, pad, low, 10, p.ink, "left");
  const climb = f.climb === null ? NO_DATA_GLYPH : `${f.climb >= 0 ? "+" : ""}${f.climb.toFixed(1)}`;
  text(pen, `VS ${climb}`, w - pad, low, 10, p.ink, "right");
  if (f.waypointDistance !== null) {
    text(pen, `WP ${Math.round(f.waypointDistance)} m`, w - pad, low + 14 * s, 10, p.ink, "right");
  }
  if (f.throttle !== null) text(pen, `THR ${Math.round(f.throttle)}%`, pad, low + 14 * s, 10, p.ink, "left");
}

function scaleFor(w: number, h: number): number {
  return Math.max(0.7, Math.min(1.9, Math.min(w / 440, h / 330)));
}

/** Pixels the strips take at the top and bottom, so a picture sits between them. */
export function stripHeights(w: number, h: number): { top: number; bottom: number } {
  const s = scaleFor(w, h);
  return { top: Math.round(HEADING_STRIP * s), bottom: Math.round(STATUS_STRIP * s) };
}

export function drawFlightDisplay(
  ctx: Ctx,
  w: number,
  h: number,
  frame: FlightDisplayFrame,
  palette: FlightDisplayPalette,
  labels: FlightDisplayLabels,
  options: { overPicture: boolean; batteryBand: "good" | "warning" | "critical" | undefined },
): void {
  const pen: Pen = { ctx, p: palette, s: scaleFor(w, h), w, h };
  ctx.clearRect(0, 0, w, h);
  drawHorizon(pen, frame, options.overPicture, labels);
  drawRollArc(pen, frame.roll);
  drawTape(pen, { side: "left", value: frame.speedMps, span: 24, step: 2, digits: 1, unit: "m/s", floor: 0 });
  drawTape(pen, { side: "right", value: frame.alt, span: 60, step: 5, digits: 1, unit: "m" });
  drawHeading(pen, frame.heading);
  drawStatus(pen, frame, labels, options.batteryBand);
}
