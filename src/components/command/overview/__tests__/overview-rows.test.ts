/**
 * @license GPL-3.0-only
 *
 * The host page's rows: a node's own cards only, each once, and never a short
 * card stretched beside a list that can be many times its height.
 */

import { describe, expect, it } from "vitest";

import { overviewRows, type SystemCard } from "../overview-rows";

const CARDS: SystemCard[] = [
  "hardware", "agentStatus", "compute", "memory", "services", "radio", "peripherals",
  "pinout", "calibration", "region", "accessPin", "fleetNetwork", "adapterStability",
];

function rowsOf(...has: SystemCard[]) {
  const present = Object.fromEntries(CARDS.map((id) => [id, has.includes(id)])) as Record<SystemCard, boolean>;
  return overviewRows(present).map((row) => row.filter((id) => id !== undefined));
}

describe("overviewRows", () => {
  it("places every card a node has once, and no other", () => {
    expect(rowsOf(...CARDS).flat().sort()).toEqual([...CARDS].sort());
    expect(rowsOf("compute", "memory")).toEqual([["compute"], ["memory"]]);
  });

  it("gives the lists of unknown length, and the short cards, rows of their own", () => {
    const rows = rowsOf(...CARDS);
    for (const id of ["memory", "services", "radio", "peripherals", "pinout", "calibration", "fleetNetwork"] as const) {
      expect(rows).toContainEqual([id]);
    }
  });

  it("gives a card whose neighbour is missing the whole row", () => {
    expect(rowsOf("accessPin")).toEqual([["accessPin"]]);
    expect(rowsOf("region", "accessPin")).toEqual([["region", "accessPin"]]);
  });
});
