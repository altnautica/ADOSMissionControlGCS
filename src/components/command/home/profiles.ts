/**
 * @module home/profiles
 * @description How each profile likes its home page arranged. These are only
 * preferences: anything a node has that is not named here is still offered,
 * after what is, and a profile with no entry uses `GENERIC`.
 * @license GPL-3.0-only
 */

import type { EffProfile } from "@/lib/nodes/node-profile";

export interface HomeLayout {
  /** View ids by preference for the small pane, then the large one. */
  small: readonly string[];
  large: readonly string[];
  /** Panel ids in tab order. */
  panels: readonly string[];
  /** Quick values shown until the operator picks their own. */
  quick: readonly string[];
}

const FLIGHT: HomeLayout = {
  small: ["flight", "load"],
  large: ["map", "flight"],
  panels: ["quick", "actions", "messages", "preflight", "outputs", "links", "vehicle", "agent", "companion", "logs"],
  quick: ["altitude", "groundSpeed", "climb", "waypointDistance", "homeDistance", "heading", "battery", "voltage", "satellites"],
};

const GENERIC: HomeLayout = {
  small: ["load", "downlink", "flight"],
  large: ["host", "rig", "map", "fleetMap"],
  panels: ["logs", "agent", "quick"],
  quick: ["cpu", "memory", "disk", "temperature"],
};

const LAYOUTS: Partial<Record<EffProfile, HomeLayout>> = {
  drone: FLIGHT,
  "flight-controller": FLIGHT,
  "ground-station": {
    small: ["downlink", "load"],
    large: ["fleetMap", "load"],
    panels: ["quick", "drones", "groundLink", "uplink", "mesh", "agent", "logs"],
    quick: ["linkRssi", "linkRate", "linkLost", "linkChannel", "cpu", "temperature"],
  },
  visor: {
    small: ["load", "flight"],
    large: ["rig", "load"],
    panels: ["logs", "agent", "quick"],
    quick: ["cpu", "memory", "disk", "temperature"],
  },
};

export function homeLayout(profile: EffProfile): HomeLayout {
  return LAYOUTS[profile] ?? GENERIC;
}

/** `available` in the order `preferred` names them, the unnamed ones after. */
export function inPreferredOrder<T extends { id: string }>(available: readonly T[], preferred: readonly string[]): T[] {
  const rank = (id: string) => {
    const at = preferred.indexOf(id);
    return at === -1 ? preferred.length : at;
  };
  return available
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rank(a.item.id) - rank(b.item.id) || a.i - b.i)
    .map(({ item }) => item);
}

/**
 * Which views fill the two panes. The operator's choice wins while the node
 * still has that view; otherwise the profile's preference, then anything
 * available. The panes never show the same view, and a node with one view
 * fills only the large pane.
 */
export function placeViews<T extends { id: string }>(
  available: readonly T[],
  layout: Pick<HomeLayout, "small" | "large">,
  stored: { small?: string; large?: string },
): { small: T | null; large: T | null } {
  const pick = (choice: string | undefined, preferred: readonly string[], taken: T | null): T | null => {
    const free = available.filter((v) => v !== taken);
    return free.find((v) => v.id === choice) ?? inPreferredOrder(free, preferred)[0] ?? null;
  };
  const large = pick(stored.large, layout.large, null);
  return { large, small: pick(stored.small, layout.small, large) };
}
