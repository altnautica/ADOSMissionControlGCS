/**
 * @module lib/reading
 * @description A measured number as text. A reading nobody sent is null, never
 * a zero, so the readout primitives can show it as missing.
 * @license GPL-3.0-only
 */

export function reading(value: unknown, unit = "", digits = 0): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  // A percent sign sits on its number; a unit stands apart from it.
  return `${value.toFixed(digits)}${unit && unit !== "%" ? " " : ""}${unit}`;
}
