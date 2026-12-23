/**
 * Demo-mode mode ranges and adjustment ranges, with the same slot semantics
 * as the MSP adapter: reads return every slot, writes change the slots they
 * name.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, MspAdjustmentRange, MspModeBox, MspModeRange } from "@/lib/protocol/types";
import type { SlotWrite } from "@/lib/protocol/types/protocol/facets";

/** MAX_MODE_ACTIVATION_CONDITION_COUNT and MAX_ADJUSTMENT_RANGE_COUNT. */
const SLOTS = { betaflight: { modes: 20, adjustments: 30 }, inav: { modes: 40, adjustments: 20 } } as const;

type Firmware = keyof typeof SLOTS;

/** Permanent box ids of the modes a typical quad and a typical iNav aircraft report. */
const BOXES: Record<Firmware, readonly MspModeBox[]> = {
  betaflight: [
    { id: 0, name: "ARM" }, { id: 1, name: "ANGLE" }, { id: 2, name: "HORIZON" },
    { id: 13, name: "BEEPER" }, { id: 26, name: "BLACKBOX" }, { id: 27, name: "FAILSAFE" },
    { id: 28, name: "AIRMODE" }, { id: 35, name: "FLIP OVER AFTER CRASH" }, { id: 36, name: "PREARM" },
    { id: 39, name: "VTX PIT MODE" }, { id: 46, name: "GPS RESCUE" },
  ],
  inav: [
    { id: 0, name: "ARM" }, { id: 1, name: "ANGLE" }, { id: 2, name: "HORIZON" }, { id: 3, name: "NAV ALTHOLD" },
    { id: 5, name: "HEADING HOLD" }, { id: 10, name: "NAV RTH" }, { id: 11, name: "NAV POSHOLD" }, { id: 12, name: "MANUAL" },
    { id: 13, name: "BEEPER" }, { id: 26, name: "BLACKBOX" }, { id: 27, name: "FAILSAFE" }, { id: 28, name: "NAV WP" },
  ],
};
/** A third switch: airmode on Betaflight, the return home on iNav. */
const THIRD_MODE: Record<Firmware, number> = { betaflight: 28, inav: 10 };

const EMPTY_MODE: MspModeRange = { boxId: 0, auxChannel: 0, rangeStart: 900, rangeEnd: 900 };
const EMPTY_ADJUSTMENT: MspAdjustmentRange = {
  slotIndex: 0, auxChannelIndex: 0, rangeStart: 900, rangeEnd: 900, adjustmentFunction: 0, auxSwitchChannelIndex: 0,
};

function fill<T>(items: readonly T[], slots: number, empty: T): T[] {
  return Array.from({ length: slots }, (_, i) => ({ ...(items[i] ?? empty) }));
}

/** Change the named slots of `table`; the first one it does not have stops the write, as on a real FC. */
function put<T extends object>(table: T[], changes: readonly SlotWrite<T>[], what: string): CommandResult {
  for (const { index, rule } of changes) {
    if (!table[index]) return { success: false, resultCode: -1, message: `${what} slot ${index} was not written: no such slot` };
    table[index] = { ...rule };
  }
  return { success: true, resultCode: 0, message: `${changes.length} ${what}s written` };
}

export class MockRanges {
  private modes: MspModeRange[];
  private adjustments: MspAdjustmentRange[];

  constructor(private readonly firmware: Firmware) {
    // Only Betaflight joins ranges with AND and lets one mode follow another.
    const logic = firmware === "betaflight" ? { modeLogic: 0, linkedTo: 0 } : {};
    this.modes = fill<MspModeRange>([
      { boxId: 0, auxChannel: 0, rangeStart: 1700, rangeEnd: 2100, ...logic },
      { boxId: 1, auxChannel: 1, rangeStart: 900, rangeEnd: 1300, ...logic },
      { boxId: THIRD_MODE[firmware], auxChannel: 2, rangeStart: 1700, rangeEnd: 2100, ...logic },
    ], SLOTS[firmware].modes, { ...EMPTY_MODE, ...logic });
    this.adjustments = fill<MspAdjustmentRange>([], SLOTS[firmware].adjustments, EMPTY_ADJUSTMENT);
  }

  boxes(): MspModeBox[] { return BOXES[this.firmware].map((b) => ({ ...b })); }

  modeRanges(): MspModeRange[] { return this.modes.map((r) => ({ ...r })); }

  setModeRanges(changes: readonly SlotWrite<MspModeRange>[]): CommandResult { return put(this.modes, changes, "mode range"); }

  adjustmentRanges(): MspAdjustmentRange[] { return this.adjustments.map((r) => ({ ...r })); }

  setAdjustmentRanges(changes: readonly SlotWrite<MspAdjustmentRange>[]): CommandResult { return put(this.adjustments, changes, "adjustment range"); }
}
