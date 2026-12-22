/**
 * The stored frames of a recording: one IndexedDB value per chunk. Imports no
 * store, so a Web Worker can read and write recordings with it.
 *
 * @module telemetry-recorder/chunks
 * @license GPL-3.0-only
 */

import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { RECORDING_CHUNK_FRAMES, type TelemetryFrame } from "./types";

const IDB_RECORDINGS_PREFIX = "altcmd:recording:";

/** Chunks read from IndexedDB at the same time. */
const READ_BATCH = 32;

export function chunkKey(recordingId: string, index: number): string {
  return index === 0 ? `${IDB_RECORDINGS_PREFIX}${recordingId}` : `${IDB_RECORDINGS_PREFIX}${recordingId}:${index}`;
}

/** Every stored frame of a recording, in order. */
export async function readChunks(recordingId: string, chunkCount: number): Promise<TelemetryFrame[]> {
  const out: TelemetryFrame[] = [];
  for (let from = 0; from < chunkCount; from += READ_BATCH) {
    const batch = Array.from({ length: Math.min(READ_BATCH, chunkCount - from) }, (_, i) =>
      idbGet<TelemetryFrame[]>(chunkKey(recordingId, from + i)),
    );
    for (const chunk of await Promise.all(batch)) {
      if (chunk) for (const f of chunk) out.push(f);
    }
  }
  return out;
}

export async function deleteChunks(recordingId: string, chunkCount: number): Promise<void> {
  for (let i = 0; i < chunkCount; i++) await idbDel(chunkKey(recordingId, i));
}

/**
 * Store all of {@link frames} as a recording's chunks and return how many.
 * A failed write removes the chunks already written and rejects, so nothing
 * half stored is left behind.
 */
export async function writeChunks(recordingId: string, frames: TelemetryFrame[]): Promise<number> {
  const chunkCount = Math.max(1, Math.ceil(frames.length / RECORDING_CHUNK_FRAMES));
  let written = 0;
  try {
    for (; written < chunkCount; written++) {
      const from = written * RECORDING_CHUNK_FRAMES;
      await idbSet(chunkKey(recordingId, written), frames.slice(from, from + RECORDING_CHUNK_FRAMES));
    }
  } catch (err) {
    await deleteChunks(recordingId, written).catch(() => undefined);
    throw err;
  }
  return chunkCount;
}
