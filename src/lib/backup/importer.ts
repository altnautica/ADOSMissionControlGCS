/**
 * Full archive restore — imports a ZIP backup into IDB stores.
 *
 * Merge strategy:
 * - flight history merges by `id`, newer `updatedAt` winning;
 * - the recordings index merges by `id`, keeping local entries, and only
 *   lists recordings whose telemetry the backup actually carried;
 * - paired nodes (present only when the backup was made with them) merge by
 *   `deviceId`: a node not saved here is added; a node already saved here
 *   keeps its address and key (the newest working pair), taking only the
 *   tailnet address when it has none;
 * - every other store (settings, operator, registries, working state) is
 *   replaced by the backup's value.
 *
 * @module backup/importer
 * @license GPL-3.0-only
 */

import type JSZip from "jszip";
import { get as idbGet, set as idbSet } from "idb-keyval";
import { readFlightRecords, writeFlightRecords } from "../history/flight-records-db";
import type { FlightRecord } from "../types";
import type { TelemetryRecording } from "../telemetry-recorder";
import {
  BACKUP_LOCAL_KEYS,
  BACKUP_STORE_KEYS,
  FLIGHT_HISTORY_ENTRY,
  LOCAL_NODES_ENTRY,
  LOCAL_PREFERENCES_ENTRY,
} from "./exporter";
import { resumePersistence, suspendPersistence } from "@/lib/storage/persistence-gate";
import { announceRestoreEnded, announceRestoreStarted } from "@/lib/storage/restore-channel";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";

/** Archive filenames → IDB keys, the same set the exporter writes. */
const STORE_MAP: Record<string, string> = Object.fromEntries(
  BACKUP_STORE_KEYS.map((key) => [`${key.replace("altcmd:", "")}.json`, key]),
);

const RECORDINGS_INDEX_KEY = "altcmd:recordings-index";
const RECORDING_PREFIX = "altcmd:recording:";

export interface ImportResult {
  storesRestored: number;
  recordsMerged: number;
  recordingsRestored: number;
  nodesRestored: number;
  /** Something was restored: the app must reload before it is used again. */
  changed: boolean;
  errors: string[];
}

/**
 * Import a ZIP backup file into IDB. See the module comment for how each
 * store is merged. Once something was restored the app saves nothing more
 * until it reloads: the open stores still hold the data from before.
 */
export async function importBackup(file: File): Promise<ImportResult> {
  const result: ImportResult = {
    storesRestored: 0,
    recordsMerged: 0,
    recordingsRestored: 0,
    nodesRestored: 0,
    changed: false,
    errors: [],
  };

  let zip: JSZip;
  try {
    // jszip is loaded on first use so it stays out of every route's first-load bundle.
    const { default: JSZipLib } = await import("jszip");
    zip = await JSZipLib.loadAsync(file);
  } catch {
    result.errors.push("Failed to read ZIP file.");
    return result;
  }

  // Validate manifest
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) {
    result.errors.push("Missing manifest.json — not a valid ADOS backup.");
    return result;
  }

  suspendPersistence();
  await announceRestoreStarted();
  try {
    await restoreArchive(zip, result);
  } finally {
    result.changed =
      result.storesRestored + result.recordsMerged + result.recordingsRestored + result.nodesRestored > 0;
    if (!result.changed) resumePersistence();
    announceRestoreEnded(result.changed);
  }
  return result;
}

async function restoreArchive(zip: JSZip, result: ImportResult): Promise<void> {
  // Recordings first, so the index lists only recordings that were restored.
  // A recording is stored as chunks: `<id>` is chunk 0, `<id>:<n>` chunk n.
  const restoredKeys = new Set<string>();
  const recordingFiles = Object.keys(zip.files).filter((f) => f.startsWith("recordings/") && f.endsWith(".json"));
  for (const path of recordingFiles) {
    const entry = zip.file(path);
    if (!entry) continue;
    try {
      const data: unknown = JSON.parse(await entry.async("text"));
      const key = path.slice("recordings/".length, -".json".length);
      await idbSet(`${RECORDING_PREFIX}${key}`, data);
      restoredKeys.add(key);
    } catch (err) {
      result.errors.push(`Failed to restore recording ${path}: ${(err as Error).message}`);
    }
  }
  const fullyRestored = (r: TelemetryRecording) => {
    if (!restoredKeys.has(r.id)) return false;
    for (let i = 1; i < (r.chunkCount ?? 1); i++) if (!restoredKeys.has(`${r.id}:${i}`)) return false;
    return true;
  };

  // Recordings a restored flight can point at: the ones already here plus the
  // backup's fully restored ones. A flight whose telemetry is in neither stops
  // claiming it, instead of offering a replay that cannot load.
  const localIndex = ((await idbGet(RECORDINGS_INDEX_KEY)) as TelemetryRecording[] | undefined) ?? [];
  const availableRecordings = new Set(localIndex.map((r) => r.id));
  const backupIndexEntry = zip.file(`stores/${RECORDINGS_INDEX_KEY.replace("altcmd:", "")}.json`);
  if (backupIndexEntry) {
    try {
      const backupIndex: unknown = JSON.parse(await backupIndexEntry.async("text"));
      if (Array.isArray(backupIndex)) {
        for (const r of backupIndex as TelemetryRecording[]) if (fullyRestored(r)) availableRecordings.add(r.id);
      }
    } catch {
      // Reported when the store itself is restored below.
    }
  }

  const historyEntry = zip.file(`stores/${FLIGHT_HISTORY_ENTRY}`);
  if (historyEntry) {
    try {
      const data: unknown = JSON.parse(await historyEntry.async("text"));
      if (!Array.isArray(data)) throw new Error("not a flight list");
      result.recordsMerged = await mergeFlights(data as FlightRecord[], availableRecordings);
      result.storesRestored++;
    } catch (err) {
      result.errors.push(`Failed to restore ${FLIGHT_HISTORY_ENTRY}: ${(err as Error).message}`);
    }
  }

  // Process named stores
  for (const [filename, idbKey] of Object.entries(STORE_MAP)) {
    const entry = zip.file(`stores/${filename}`);
    if (!entry) continue;

    try {
      const text = await entry.async("text");
      const data: unknown = JSON.parse(text);

      if (idbKey === RECORDINGS_INDEX_KEY && Array.isArray(data)) {
        const existing = ((await idbGet(idbKey)) as TelemetryRecording[] | undefined) ?? [];
        const ids = new Set(existing.map((r) => r.id));
        const merged = [...existing];
        for (const incoming of data as TelemetryRecording[]) {
          if (!fullyRestored(incoming)) {
            result.errors.push(`Recording ${incoming.id} is listed in the backup but its telemetry is missing.`);
            continue;
          }
          result.recordingsRestored++;
          if (ids.has(incoming.id)) continue;
          ids.add(incoming.id);
          merged.push(incoming);
        }
        await idbSet(idbKey, merged);
      } else {
        // Replace
        await idbSet(idbKey, data);
      }

      result.storesRestored++;
    } catch (err) {
      result.errors.push(`Failed to restore ${filename}: ${(err as Error).message}`);
    }
  }

  const preferencesEntry = zip.file(`stores/${LOCAL_PREFERENCES_ENTRY}`);
  if (preferencesEntry) {
    try {
      const data: unknown = JSON.parse(await preferencesEntry.async("text"));
      if (typeof data !== "object" || data === null) throw new Error("not a preference list");
      const stored = data as Record<string, unknown>;
      for (const key of BACKUP_LOCAL_KEYS) {
        const value = stored[key];
        if (typeof value === "string") window.localStorage.setItem(key, value);
      }
      result.storesRestored++;
    } catch (err) {
      result.errors.push(`Failed to restore ${LOCAL_PREFERENCES_ENTRY}: ${(err as Error).message}`);
    }
  }

  const nodesEntry = zip.file(`stores/${LOCAL_NODES_ENTRY}`);
  if (nodesEntry) {
    try {
      const data: unknown = JSON.parse(await nodesEntry.async("text"));
      if (!Array.isArray(data)) throw new Error("not a node list");
      result.nodesRestored = mergeNodes(data);
    } catch (err) {
      result.errors.push(`Failed to restore ${LOCAL_NODES_ENTRY}: ${(err as Error).message}`);
    }
  }
}

/** Merge backed-up flights by `id`, newer `updatedAt` winning. Returns how many were stored. */
async function mergeFlights(incoming: FlightRecord[], availableRecordings: ReadonlySet<string>): Promise<number> {
  const updatedAt = new Map((await readFlightRecords()).map((r) => [r.id, r.updatedAt ?? 0]));
  const merged = incoming
    .filter((r) => {
      const local = updatedAt.get(r.id);
      return local === undefined || (r.updatedAt ?? 0) > local;
    })
    .map((r) =>
      r.recordingId && !availableRecordings.has(r.recordingId)
        ? { ...r, recordingId: undefined, hasTelemetry: false }
        : r,
    );
  await writeFlightRecords(merged, []);
  return merged.length;
}

/** Merge backed-up nodes into this browser's nodes by `deviceId` (see the
 * module comment). Returns how many nodes were added or updated. */
function mergeNodes(incoming: unknown[]): number {
  const store = useLocalNodesStore.getState();
  let changed = 0;
  for (const raw of incoming) {
    if (typeof raw !== "object" || raw === null) continue;
    const node = raw as LocalNode;
    if (!node.deviceId || !node.hostname || !node.apiKey) continue;
    const existing = useLocalNodesStore.getState().nodes.find((n) => n.deviceId === node.deviceId);
    if (!existing) {
      store.addNode(node);
      changed++;
    } else if (!existing.tailnetUrl && node.tailnetUrl) {
      store.setNodeTailnetUrl(node.deviceId, node.tailnetUrl);
      changed++;
    }
  }
  return changed;
}
