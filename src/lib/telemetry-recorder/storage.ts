import { get as idbGet, set as idbSet } from "idb-keyval";
import { guardedWrite } from "@/lib/storage/persistence-gate";
import { useHistoryStore } from "@/stores/history-store";
import { deleteChunks, readChunks, writeChunks } from "./chunks";
import {
  MAX_UNREFERENCED_LIVE_RECORDINGS,
  type TelemetryFrame,
  type TelemetryRecording,
} from "./types";

// ── IDB Keys ─────────────────────────────────────────────────

const IDB_RECORDINGS_INDEX = "altcmd:recordings-index";

// ── Storage failure notification ─────────────────────────────

type StorageFailureListener = (err: unknown) => void;
const _storageFailureListeners = new Set<StorageFailureListener>();

/**
 * Be told when telemetry could not be written to storage (a recording chunk,
 * or a flight's recording). Returns the unsubscribe function.
 */
export function onRecordingStorageFailure(listener: StorageFailureListener): () => void {
  _storageFailureListeners.add(listener);
  return () => {
    _storageFailureListeners.delete(listener);
  };
}

/** Tell every listener that telemetry could not be stored. */
export function reportRecordingStorageFailure(err: unknown): void {
  console.warn("[telemetry-recorder] telemetry could not be stored", err);
  for (const listener of _storageFailureListeners) listener(err);
}

// ── Internal: the recordings index ───────────────────────────

/**
 * Every read-modify-write of the index runs on this chain, so two writers
 * (two drones disarming together, an import during a finalize) never read
 * the same index and overwrite each other's entry.
 */
let _indexChain: Promise<unknown> = Promise.resolve();

function mutateIndex(mutate: (index: TelemetryRecording[]) => Promise<TelemetryRecording[]>): Promise<void> {
  // Held as a whole during a restore, and again at the write for one that was
  // already running when the restore began.
  const run = _indexChain.then(() =>
    guardedWrite(mutate, async () => {
      const index: TelemetryRecording[] = (await idbGet(IDB_RECORDINGS_INDEX)) ?? [];
      const next = await mutate(index);
      await guardedWrite(mutate, () => idbSet(IDB_RECORDINGS_INDEX, next));
    }),
  );
  _indexChain = run.catch(() => undefined);
  return run;
}

/** Recording ids used by flight records that are not in the trash. */
async function referencedRecordingIds(): Promise<Set<string>> {
  await useHistoryStore.getState().ensureLoaded();
  const ids = new Set<string>();
  for (const r of useHistoryStore.getState().records) {
    if (!r.deleted && r.recordingId) ids.add(r.recordingId);
  }
  return ids;
}

/**
 * Add {@link recording} to the index, replacing an entry with the same id.
 * Live recordings no active flight record uses are kept to the newest
 * {@link MAX_UNREFERENCED_LIVE_RECORDINGS}; a recording a flight in history
 * uses, an import, one still being captured, and the recording being added
 * are never deleted. A
 * trashed record whose recording is deleted stops claiming telemetry.
 */
export async function indexRecording(recording: TelemetryRecording): Promise<void> {
  const referenced = await referencedRecordingIds();
  const evicted: string[] = [];
  await mutateIndex(async (index) => {
    const next = index.filter((r) => r.id !== recording.id);
    next.push(recording);
    const unreferenced = (r: TelemetryRecording) => !r.imported && !r.open && !referenced.has(r.id);
    let excess = next.filter(unreferenced).length - MAX_UNREFERENCED_LIVE_RECORDINGS;
    if (excess <= 0) return next;
    const kept: TelemetryRecording[] = [];
    for (const r of next) {
      if (excess > 0 && r.id !== recording.id && unreferenced(r)) {
        excess--;
        await deleteChunks(r.id, r.chunkCount ?? 1);
        evicted.push(r.id);
      } else {
        kept.push(r);
      }
    }
    return kept;
  });
  if (evicted.length === 0) return;
  const gone = new Set(evicted);
  const history = useHistoryStore.getState();
  const orphaned = history.records.filter((r) => r.recordingId !== undefined && gone.has(r.recordingId));
  if (orphaned.length === 0) return;
  for (const r of orphaned) history.updateRecord(r.id, { recordingId: undefined, hasTelemetry: false });
  await history.persistToIDB();
}

/**
 * Write a live recording's index entry while it is captured, so a page that
 * closes in flight leaves a recording that can be found. Trims nothing.
 */
export function indexOpenRecording(recording: TelemetryRecording): Promise<void> {
  return mutateIndex(async (index) => {
    const at = index.findIndex((r) => r.id === recording.id);
    if (at < 0) return [...index, recording];
    const next = index.slice();
    next[at] = recording;
    return next;
  });
}

/** Mark recordings whose capture was cut off as finished where they stopped. */
export function closeRecordings(ids: ReadonlySet<string>): Promise<void> {
  return mutateIndex(async (index) => index.map((r) => (ids.has(r.id) ? { ...r, open: undefined } : r)));
}

/** Store {@link frames} as {@link recording}'s chunks and index it. */
async function storeRecording(recording: TelemetryRecording, frames: TelemetryFrame[]): Promise<TelemetryRecording> {
  const stored: TelemetryRecording = { ...recording, chunkCount: await writeChunks(recording.id, frames) };
  await indexRecording(stored);
  return stored;
}

function recordingOf(
  id: string,
  name: string,
  frames: TelemetryFrame[],
  options: { droneId?: string; droneName?: string; startTimeMs?: number },
): TelemetryRecording {
  const startTime = options.startTimeMs ?? Date.now();
  const lastOffsetMs = frames.length > 0 ? frames[frames.length - 1].offsetMs : 0;
  const channels = new Set<string>();
  for (const frame of frames) channels.add(frame.channel);
  return {
    id,
    name,
    startTime,
    endTime: startTime + lastOffsetMs,
    durationMs: lastOffsetMs,
    frameCount: frames.length,
    channels: Array.from(channels),
    droneId: options.droneId,
    droneName: options.droneName,
  };
}

/**
 * Insert a fully-formed recording into IDB without going through the live
 * arm/disarm slot machinery. Used by importers (dataflash, ULog, tlog) that
 * already have all frames in memory and just need them stored
 * + indexed so the existing Charts/Replay/Analysis pipeline can read them.
 *
 * Caller is responsible for choosing a unique `id` (e.g. `dataflash-<uuid>`).
 * Imported recordings are exempt from the live-recording cap: the user
 * explicitly asked to import them. Re-importing the same id replaces it.
 */
export async function setRecordingFromFrames(
  id: string,
  name: string,
  frames: TelemetryFrame[],
  options: {
    droneId?: string;
    droneName?: string;
    startTimeMs?: number;
  } = {},
): Promise<TelemetryRecording> {
  const recording: TelemetryRecording = { ...recordingOf(id, name, frames, options), imported: true };
  return await storeRecording(recording, frames);
}

/**
 * List all saved recordings.
 */
export async function listRecordings(): Promise<TelemetryRecording[]> {
  return (await idbGet(IDB_RECORDINGS_INDEX)) ?? [];
}

/**
 * Load frames for a recording.
 */
export async function loadRecordingFrames(recordingId: string): Promise<TelemetryFrame[]> {
  const entry = (await listRecordings()).find((r) => r.id === recordingId);
  return readChunks(recordingId, entry?.chunkCount ?? 1);
}

/**
 * Delete a recording.
 */
export async function deleteRecording(recordingId: string): Promise<void> {
  const entry = (await listRecordings()).find((r) => r.id === recordingId);
  await deleteChunks(recordingId, entry?.chunkCount ?? 1);
  await mutateIndex(async (index) => index.filter((r) => r.id !== recordingId));
}
