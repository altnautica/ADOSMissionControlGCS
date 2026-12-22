/**
 * @module fc/inav/programming/logic-table
 * @description iNav's table of 64 logic conditions as a page reads and writes
 * it. A slot keeps its number, because other conditions refer to it by that.
 * @license GPL-3.0-only
 */

import { accepted, inavOf } from "@/components/fc/workbench/use-draft-page";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavLogicCondition } from "@/lib/protocol/types/inav";

/** iNav MAX_LOGIC_CONDITIONS. */
export const LOGIC_SLOTS = 64;

/** An unused slot; activator -1 evaluates always. */
const FREE: INavLogicCondition = {
  enabled: false, activatorId: -1, operation: 0, operandAType: 0, operandAValue: 0, operandBType: 0, operandBValue: 0, flags: 0,
};

export const NO_CONDITIONS: INavLogicCondition[] = [];

export async function readConditions(protocol: DroneProtocol): Promise<INavLogicCondition[]> {
  const table = await inavOf(protocol).downloadLogicConditions();
  return Array.from({ length: LOGIC_SLOTS }, (_, i) => table[i] ?? FREE);
}

export async function writeConditions(protocol: DroneProtocol, draft: INavLogicCondition[]): Promise<void> {
  accepted(await inavOf(protocol).uploadLogicConditions(draft));
}
