/**
 * @module overview/overview-rows
 * @description The layout rule of the host page. A layout is
 * rows of columns, and a column is one card or a stack of cards. `overviewRows`
 * drops what a node does not have and shares the row among the columns that are
 * left, so a missing card widens its neighbour and every row fills its twelve
 * columns.
 * @license GPL-3.0-only
 */

/** Rows of columns of stacked card ids. A row holds at most four columns. */
export type OverviewLayout<Id extends string> = readonly (readonly (readonly Id[])[])[];

export type OverviewSpan = 12 | 6 | 4 | 3;

export interface OverviewColumn<Id extends string> {
  /** Columns of the twelve this one takes; a row's spans sum to twelve. */
  span: OverviewSpan;
  cards: readonly Id[];
}

const SPANS: readonly OverviewSpan[] = [12, 6, 4, 3];

/**
 * The rows of `layout` with only the cards in `present`. A stack that ends up
 * alone in its row spreads into columns instead of stretching across it.
 */
export function overviewRows<Id extends string>(
  layout: OverviewLayout<Id>,
  present: ReadonlySet<Id>,
): OverviewColumn<Id>[][] {
  const rows: OverviewColumn<Id>[][] = [];
  for (const row of layout) {
    let columns: (readonly Id[])[] = row
      .map((stack) => stack.filter((id) => present.has(id)))
      .filter((stack) => stack.length > 0);
    if (columns.length === 0) continue;
    if (columns.length === 1) columns = columns[0].map((id) => [id]);
    const span = SPANS[columns.length - 1];
    rows.push(columns.map((cards) => ({ span, cards })));
  }
  return rows;
}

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

/** The host page every profile shares; each profile offers its own cards. */
export const SYSTEM_LAYOUT: OverviewLayout<SystemCard> = [
  [["hardware"], ["agentStatus"], ["compute"], ["memory"]],
  [["services"], ["radio"]],
  [["peripherals"]],
  [["pinout"], ["calibration"]],
  [["region"], ["accessPin"]],
  [["fleetNetwork"], ["adapterStability"]],
];
