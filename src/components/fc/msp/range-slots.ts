/**
 * @module fc/msp/range-slots
 * @description The mode and adjustment tables as their pages keep them: every
 * slot the flight controller has, the empty ones too, so a row stays in its own
 * slot from the read to the write. Also the switch channels a range can use.
 * @license GPL-3.0-only
 */

import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol } from "@/lib/protocol/types";

interface Range {
  rangeStart: number;
  rangeEnd: number;
  linkedTo?: number;
}

/** A slot is in use when it has a pulse range or follows another mode. */
export const inUse = (r: Range) => r.rangeStart < r.rangeEnd || (r.linkedTo ?? 0) > 0;

/** `slots` with `rule` in the first empty one; unchanged when none is left. */
export function placeSlot<T extends Range>(slots: readonly T[], rule: T): T[] {
  const free = slots.findIndex((r) => !inUse(r));
  return slots.map((r, i) => (i === free ? rule : r));
}

/** `slots` with number `index` empty again: as the vehicle has it, if it was empty there. */
export function clearSlot<T extends Range>(slots: readonly T[], index: number, saved: readonly T[], empty: T): T[] {
  const before = saved[index];
  return slots.map((r, i) => (i === index ? (before && !inUse(before) ? before : empty) : r));
}

/** Channels before AUX 1: the four sticks. */
const STICKS = 4;
/** Every firmware reads at least 18 channels. */
const AUX_CHANNELS = 14;
/** No receiver carries more; a larger answer is not a channel count. */
const MOST_CHANNELS = 64;

/** How many switch channels this vehicle reads. iNav says so in the limit of the setting that picks one. */
export async function auxChannelCount(protocol: DroneProtocol): Promise<number> {
  const settings = protocol.facets.inav?.settings;
  if (!settings) return AUX_CHANNELS;
  try {
    const { max } = await settings.getSettingInfo("rssi_channel");
    return max > AUX_CHANNELS + STICKS && max <= MOST_CHANNELS ? max - STICKS : AUX_CHANNELS;
  } catch (err) {
    if (isMspRefusal(err)) return AUX_CHANNELS;
    throw err;
  }
}

export const auxOptions = (count: number) => Array.from({ length: count }, (_, i) => ({ value: String(i), label: `AUX ${i + 1}` }));
