/**
 * @module lib/aircraft-id
 * @description Which aircraft record a flight belongs to.
 * @license GPL-3.0-only
 */

import type { FlightRecord } from "./types";

/** The aircraft record's id: named on the flight when a direct link gave the
 * drone a new id, else the drone's own. */
export function aircraftIdOf(record: Pick<FlightRecord, "droneId" | "aircraftId">): string {
  return record.aircraftId ?? record.droneId;
}
