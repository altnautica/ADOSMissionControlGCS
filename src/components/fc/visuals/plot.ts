/**
 * @module fc/visuals/plot
 * @description The arithmetic behind the drawn curves. Pure.
 * @license GPL-3.0-only
 */

export interface PlotBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Domain {
  x: readonly [number, number];
  y: readonly [number, number];
}

export function project(box: PlotBox, domain: Domain, x: number, y: number): [number, number] {
  const fx = (x - domain.x[0]) / (domain.x[1] - domain.x[0] || 1);
  const fy = (y - domain.y[0]) / (domain.y[1] - domain.y[0] || 1);
  return [box.x + fx * box.w, box.y + box.h - Math.max(0, Math.min(1, fy)) * box.h];
}

const SAMPLES = 96;

/** An SVG path through `f` over the domain; it breaks where `f` has no value. */
export function curvePath(box: PlotBox, domain: Domain, f: (x: number) => number): string {
  let path = "";
  let pen = false;
  for (let i = 0; i <= SAMPLES; i++) {
    const x = domain.x[0] + ((domain.x[1] - domain.x[0]) * i) / SAMPLES;
    const y = f(x);
    if (!Number.isFinite(y)) {
      pen = false;
      continue;
    }
    const [px, py] = project(box, domain, x, y);
    path += `${pen ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
    pen = true;
  }
  return path;
}

/** Round axis marks, about `count` of them. */
export function ticks([lo, hi]: readonly [number, number], count = 4): number[] {
  const raw = (hi - lo) / count;
  if (!(raw > 0)) return [lo];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Magnitude of a second-order low pass at `f` Hz, 0..1. */
export function lowPassGain(f: number, cutoff: number): number {
  return cutoff > 0 ? 1 / Math.sqrt(1 + (f / cutoff) ** 4) : 1;
}

/**
 * Magnitude of a notch at `f` Hz, 0..1.
 * @param depthDb attenuation at the centre, dB
 */
export function notchGain(f: number, centre: number, bandwidth: number, depthDb: number): number {
  if (!(centre > 0) || !(bandwidth > 0) || f <= 0) return 1;
  const q = centre / bandwidth;
  const floor = 10 ** (-depthDb / 20);
  const w = f / centre;
  const a = (1 - w * w) ** 2;
  const b = (w / q) ** 2;
  return Math.sqrt((a + b * floor * floor) / (a + b));
}

export const toDb = (gain: number) => 20 * Math.log10(Math.max(gain, 1e-6));
