/**
 * @module command/nodes-view/mesh-labels
 * @description Keeps the names on the reach map apart: names on one side of
 * the drawing are moved up or down until none prints over another.
 * @license GPL-3.0-only
 */

export interface MeshLabel {
  id: string;
  side: "left" | "right";
  /** Where the label would sit on its own: its node's height. */
  y: number;
}

/**
 * The height of every label, with at least `gap` between two on the same side
 * and all of them inside `min`..`max`. A label moves only when it has to. More
 * labels than fit share the height evenly.
 */
export function spreadLabels(
  labels: readonly MeshLabel[],
  { gap, min, max }: { gap: number; min: number; max: number },
): Map<string, number> {
  const out = new Map<string, number>();
  for (const side of ["left", "right"] as const) {
    const column = labels.filter((l) => l.side === side).sort((a, b) => a.y - b.y);
    if (column.length === 0) continue;
    const step = Math.min(gap, (max - min) / Math.max(1, column.length - 1));
    const ys = column.map((l) => l.y);
    ys[0] = Math.max(min, ys[0]);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + step);
    const last = ys.length - 1;
    ys[last] = Math.min(max, ys[last]);
    for (let i = last - 1; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - step);
    column.forEach((l, i) => out.set(l.id, ys[i]));
  }
  return out;
}
