/**
 * Settings PX4 holds under a limit of their own. It lowers one that is above
 * its limit the moment it arrives, so in a save that raises both the limit has
 * to be there first, and in one that lowers both it has to come last.
 *
 * @module fc/write-order
 * @license GPL-3.0-only
 */

export interface HeldBelow {
  below: string;
  above: string;
}

export const PX4_SPEED_LIMITS: readonly HeldBelow[] = [
  { below: "MPC_XY_CRUISE", above: "MPC_XY_VEL_MAX" },
  { below: "MPC_VEL_MANUAL", above: "MPC_XY_VEL_MAX" },
  { below: "MPC_VEL_MAN_BACK", above: "MPC_VEL_MANUAL" },
  { below: "MPC_VEL_MAN_SIDE", above: "MPC_VEL_MANUAL" },
  { below: "MPC_Z_V_AUTO_UP", above: "MPC_Z_VEL_MAX_UP" },
  { below: "MPC_Z_V_AUTO_DN", above: "MPC_Z_VEL_MAX_DN" },
];
export const PX4_TILT_LIMITS: readonly HeldBelow[] = [{ below: "MPC_TILTMAX_LND", above: "MPC_TILTMAX_AIR" }];
export const PX4_HOVER_LIMITS: readonly HeldBelow[] = [
  { below: "MPC_THR_MIN", above: "MPC_THR_HOVER" },
  { below: "MPC_THR_HOVER", above: "MPC_THR_MAX" },
];
const HELD = [...PX4_SPEED_LIMITS, ...PX4_TILT_LIMITS, ...PX4_HOVER_LIMITS];

interface Write {
  name: string;
  value: number;
  /** What the vehicle holds now; undefined when it was never read. */
  oldValue: number | undefined;
}

/** The same writes, in an order in which no value is above its limit on the way. */
export function inWriteOrder<T extends Write>(entries: readonly T[]): readonly T[] {
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const pairs = HELD.flatMap(({ below, above }) => {
    const low = byName.get(below);
    const high = byName.get(above);
    if (!low || !high) return [];
    return high.oldValue !== undefined && high.value < high.oldValue ? [[low, high] as const] : [[high, low] as const];
  });
  if (pairs.length === 0) return entries;
  const order = [...entries];
  // A move can undo one of a pair that shares a setting, so it goes on until none is needed.
  for (let round = 0, moved = true; moved && round < pairs.length; round++) {
    moved = false;
    for (const [first, second] of pairs) {
      const from = order.indexOf(first);
      const to = order.indexOf(second);
      if (from < to) continue;
      order.splice(to, 0, ...order.splice(from, 1));
      moved = true;
    }
  }
  return order;
}
