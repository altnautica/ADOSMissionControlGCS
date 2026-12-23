/**
 * @module plugins/parameters/drawings/roles
 * @description What a built-in drawing reads through its roles: the bound
 * setting's value, range, words and live reading.
 * @license GPL-3.0-only
 */

import type { BoundVisual } from "@/lib/plugins/parameters/settings";

import { rangeOf, type PanelModel } from "../panel-model";

export interface BoundDrawingProps {
  panel: PanelModel;
  sectionId: string;
  visual: BoundVisual;
}

export interface DrawnRole {
  key: string;
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  /** The value with its unit, or a dash. */
  text: string;
  live: number | undefined;
  liveText: string;
  /** The operator may move it: bound, on screen and not locked. */
  movable: boolean;
}

/** The role's setting when it is bound and on screen, else null. */
export function drawnRole(
  { panel, sectionId, visual }: BoundDrawingProps,
  role: string,
  range?: readonly [number, number],
): DrawnRole | null {
  const key = visual.bind[role];
  if (key === undefined || !panel.shown(key)) return null;
  const value = panel.number(key);
  const live = panel.live[`${sectionId}.${role}`];
  const [min, max] = rangeOf(panel.param(key), range);
  return {
    key,
    label: panel.label(key),
    value,
    min,
    max,
    text: value === undefined ? "—" : panel.text(key, value),
    live,
    liveText: live === undefined ? "" : panel.text(key, live),
    movable: panel.editable(key),
  };
}
