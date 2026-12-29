/**
 * @module overview/overview-rows
 * @description The layout rule of the host page: rows of one card or of two
 * side by side. `overviewRows` drops what a node does not have, and a card left
 * alone in its row takes the whole of it.
 * @license GPL-3.0-only
 */

export type SystemCard =
  | "hardware"
  | "agentStatus"
  | "compute"
  | "memory"
  | "services"
  | "radio"
  | "peripherals"
  | "pinout"
  | "calibration"
  | "region"
  | "accessPin"
  | "fleetNetwork"
  | "adapterStability";

export type OverviewRow = readonly [SystemCard, SystemCard?];

/** The host page every profile shares; each profile offers its own cards. Cards
 * in one row are stretched to the taller one, so only two that are always about
 * the same height share a row: a list as long as the node makes it has its own. */
const SYSTEM_LAYOUT: readonly OverviewRow[] = [
  ["hardware"],
  ["agentStatus"],
  ["compute"],
  ["memory"],
  ["services"],
  ["radio"],
  ["peripherals"],
  ["calibration"],
  ["pinout"],
  ["region", "accessPin"],
  ["fleetNetwork"],
  ["adapterStability"],
];

/** The page's rows with only the cards the node has. */
export function overviewRows(present: Record<SystemCard, boolean>): OverviewRow[] {
  return SYSTEM_LAYOUT.flatMap((row) => {
    const [first, second] = row.filter((id) => id !== undefined && present[id]);
    return first ? [[first, second] as const] : [];
  });
}
