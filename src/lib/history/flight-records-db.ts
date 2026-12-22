/**
 * Flight records in IndexedDB: one value per record and an index of their
 * ids, so saving one flight writes that flight and nothing else, and history
 * has no size cap.
 *
 * @module history/flight-records-db
 * @license GPL-3.0-only
 */

import { del, get, set, update } from "idb-keyval";
import type { FlightRecord } from "../types";

const INDEX_KEY = "altcmd:flight-index";
/** The whole history in one value, written before records had their own. */
const SINGLE_VALUE_KEY = "altcmd:flight-history";

function recordKey(id: string): string {
  return `altcmd:flight:${id}`;
}

/** Newest first. */
export function byStartTime(a: FlightRecord, b: FlightRecord): number {
  return (b.startTime ?? b.date) - (a.startTime ?? a.date);
}

/** Every stored record, newest first. */
export async function readFlightRecords(): Promise<FlightRecord[]> {
  const single = await get<FlightRecord[]>(SINGLE_VALUE_KEY);
  if (Array.isArray(single)) {
    // Splitting is repeatable, so the old value goes only once it is done.
    await writeFlightRecords(single, []);
    await del(SINGLE_VALUE_KEY);
  }
  const ids = (await get<string[]>(INDEX_KEY)) ?? [];
  const records = await Promise.all(ids.map((id) => get<FlightRecord>(recordKey(id))));
  return records.filter((r) => r !== undefined).sort(byStartTime);
}

/**
 * Store {@link changed} and drop {@link removedIds}. Records are written
 * before the index names them and leave it before they are deleted, so the
 * index never lists a flight that is not there.
 */
export async function writeFlightRecords(changed: FlightRecord[], removedIds: string[]): Promise<void> {
  await Promise.all(changed.map((r) => set(recordKey(r.id), r)));
  if (changed.length > 0 || removedIds.length > 0) {
    // In one transaction: another window may be adding its own flight.
    await update<string[]>(INDEX_KEY, (index = []) => {
      const ids = new Set(index);
      for (const r of changed) ids.add(r.id);
      for (const id of removedIds) ids.delete(id);
      return [...ids];
    });
  }
  await Promise.all(removedIds.map((id) => del(recordKey(id))));
}
