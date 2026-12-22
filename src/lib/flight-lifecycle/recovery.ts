/**
 * Flights cut off by a crash or a reload. Their recording is on disk up to
 * its last chunk, but nothing ever finished it or the flight record, so the
 * next start does.
 *
 * @module flight-lifecycle/recovery
 * @license GPL-3.0-only
 */

import { useHistoryStore } from "@/stores/history-store";
import { closeRecordings, isCapturing, listRecordings } from "../telemetry-recorder";
import { LIVE_FLUSH_MS } from "../telemetry-recorder/types";
import { finalizeFlight } from "./finalize";

/**
 * How long to watch a recording before calling it cut off. Another window may
 * still be capturing it, and a live one moves on at every flush.
 */
export const RECOVERY_WATCH_MS = 3 * LIVE_FLUSH_MS;

/**
 * Finish every recording and flight an earlier page left open.
 * `isInFlight` says whether this page is flying the record's flight.
 */
export async function recoverInterruptedFlights(isInFlight: (recordId: string) => boolean): Promise<void> {
  await useHistoryStore.getState().ensureLoaded();
  const openBefore = new Map(
    (await listRecordings()).filter((r) => r.open && !isCapturing(r.id)).map((r) => [r.id, r.endTime]),
  );
  const suspects = useHistoryStore
    .getState()
    .records.filter((r) => r.status === "in_progress" && !isInFlight(r.id))
    .map((r) => r.id);
  if (openBefore.size === 0 && suspects.length === 0) return;

  await new Promise((resolve) => setTimeout(resolve, RECOVERY_WATCH_MS));

  const index = await listRecordings();
  const cutOff = new Set(index.filter((r) => r.open && openBefore.get(r.id) === r.endTime).map((r) => r.id));
  if (cutOff.size > 0) await closeRecordings(cutOff);

  for (const id of suspects) {
    const record = useHistoryStore.getState().records.find((r) => r.id === id);
    if (!record || record.status !== "in_progress" || isInFlight(id)) continue;
    const segments = record.recordingSegments ?? [];
    const entries = index.filter((r) => segments.includes(r.id));
    if (entries.some((r) => r.open && !cutOff.has(r.id))) continue;
    await finalizeFlight({
      recordId: id,
      droneId: record.droneId,
      droneName: record.droneName,
      startTime: record.startTime,
      endTime: Math.max(record.startTime, ...entries.map((r) => r.endTime)),
      segments: segments.map((recordingId) => ({ recordingId, own: recordingId === record.recordingId })),
      status: "aborted",
    });
  }
}
