/**
 * @module map/context-menu/actions/utility
 * @description Utility action handlers: copy coordinates, copy distance and
 * bearing from the connected drone. Each reports what happened; where the
 * clipboard is unavailable (a non-secure http:// origin) or refuses the
 * write, the report carries the text so the operator can still read it.
 * @license GPL-3.0-only
 */

import type { MenuPosition, MenuReport } from "../types";

async function copyText(what: "coordinates" | "distance", text: string, report: MenuReport): Promise<void> {
  try {
    // No clipboard on a non-secure origin: the read throws like a refusal.
    await navigator.clipboard.writeText(text);
    report(`${what}Copied`, "success", { text });
  } catch {
    report(`${what}NotCopied`, "warning", { text });
  }
}

export function handleCopyCoords(menuPos: MenuPosition, report: MenuReport): Promise<void> {
  return copyText("coordinates", `${menuPos.lat.toFixed(7)}, ${menuPos.lon.toFixed(7)}`, report);
}

interface MeasureArgs {
  distLabel: string;
  bearingDeg: number;
  report: MenuReport;
}

export function handleMeasureFromDrone({ distLabel, bearingDeg, report }: MeasureArgs): Promise<void> {
  return copyText("distance", `${distLabel}, ${Math.round(bearingDeg)}°`, report);
}
