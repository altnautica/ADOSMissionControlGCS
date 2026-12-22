/**
 * @module fc/gimbal/photo-footprint
 * @description What one photo taken straight down covers on flat ground.
 * @license GPL-3.0-only
 */

/** Metres of ground a lens of this angle sees from this height. */
export const footprint = (heightM: number, fovDeg: number): number =>
  2 * heightM * Math.tan((fovDeg * Math.PI) / 360);

/** Metres between photos so that neighbours share `overlap` percent; null when no distance does. */
export function photoDistance(heightM: number, fovDeg: number, overlap: number): number | null {
  if (!(heightM > 0) || !(fovDeg > 0 && fovDeg < 180) || !(overlap >= 0 && overlap < 100)) return null;
  return footprint(heightM, fovDeg) * (1 - overlap / 100);
}
