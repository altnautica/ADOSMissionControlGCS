/**
 * @module fc/inav/programming/logic-table
 * @description iNav's table of logic conditions as a page reads and writes it,
 * as long as the board's answer. A slot keeps its number, because other
 * conditions refer to it by that.
 * @license GPL-3.0-only
 */

import { changedSlots } from "@/components/fc/msp/changed-slots";
import { accepted, inavOf } from "@/components/fc/workbench/use-draft-page";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavLogicCondition } from "@/lib/protocol/types/inav";

export const NO_CONDITIONS: INavLogicCondition[] = [];

export async function readConditions(protocol: DroneProtocol): Promise<INavLogicCondition[]> {
  return inavOf(protocol).downloadLogicConditions();
}

export async function writeConditions(protocol: DroneProtocol, draft: INavLogicCondition[], saved: INavLogicCondition[]): Promise<void> {
  accepted(await inavOf(protocol).uploadLogicConditions(changedSlots(draft, saved)));
}
