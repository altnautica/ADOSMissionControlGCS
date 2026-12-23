/**
 * @module fc/msp/changed-slots
 * @description The slots of a table a save has to write. The others are not
 * sent, so what the page does not show of them stays as it is.
 * @license GPL-3.0-only
 */

import { countRows } from "@/components/fc/workbench/use-draft-page";
import type { SlotWrite } from "@/lib/protocol/types/protocol/facets";

export function changedSlots<T>(draft: readonly T[], saved: readonly T[]): SlotWrite<T>[] {
  return draft.flatMap((rule, index) => (countRows([rule], saved.slice(index, index + 1)) > 0 ? [{ index, rule }] : []));
}
