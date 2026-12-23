/**
 * Full archive backup — exports what the operator keeps in this browser to a
 * ZIP file, optionally with telemetry recordings and with the paired nodes.
 *
 * @module backup/exporter
 * @license GPL-3.0-only
 */

import { get as idbGet, keys as idbKeys } from "idb-keyval";
import { downloadBlob } from "@/lib/download";
import { readFlightRecords } from "@/lib/history/flight-records-db";
import { flushDelayedWrites } from "@/lib/storage/delayed-storage";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

/**
 * Every single-value IndexedDB key a backup carries: the registries, plus the
 * persisted working state (the mission, fence, rally points, planner settings
 * and drone names). Flight history is an entry of its own. Caches and
 * device identity are deliberately absent. The recordings index is exported
 * only alongside the recordings it lists.
 */
export const BACKUP_STORE_KEYS = [
  "altcmd:settings",
  "altcmd:operator-profile",
  "altcmd:aircraft-registry",
  "altcmd:battery-registry",
  "altcmd:equipment-registry",
  "altcmd:recordings-index",
  "altcmd:plan-library",
  "altcmd:mission-store",
  "altcmd:geofence-store",
  "altcmd:rally-store",
  "altcmd:planner-store",
  "altcmd:drone-metadata",
] as const;

/**
 * The `localStorage` keys a backup carries: the controller setup and the
 * cockpit and layout preferences, and how each node is
 * labelled and coloured. Each is saved by its store through the
 * guarded storage, so nothing overwrites it between a restore and the reload.
 */
export const BACKUP_LOCAL_KEYS = [
  "altcmd:cockpit",
  "altcmd:cockpit-controls",
  "altcmd:cockpit-prefs",
  "altcmd:cockpit-layers",
  "altcmd:cockpit-views",
  "altcmd:ui-prefs",
  "altcmd:minimap-mode",
  "altcmd:node-personalization",
  "ados-gamepad-cal",
  "ados-gamepad-tx-mode",
  "ados-gamepad-deadzone",
  "ados-gamepad-expo",
  "ados-mc-rc-settings",
] as const;

/** Archive path of those keys: one object of key to stored text. */
export const LOCAL_PREFERENCES_ENTRY = "local-preferences.json";

/** Archive path of the flight history: every record in one list. */
export const FLIGHT_HISTORY_ENTRY = "flight-history.json";

/** Archive path of the paired-nodes entry. It holds each node's access key,
 * so it is written only when the operator asks for it. */
export const LOCAL_NODES_ENTRY = "local-nodes.json";

const RECORDINGS_INDEX_KEY = "altcmd:recordings-index";

export interface BackupOptions {
  /** Telemetry recordings (large). */
  includeRecordings?: boolean;
  /** Paired nodes, access keys included. */
  includeNodes?: boolean;
}

/** Build the backup archive. */
export async function buildBackup({
  includeRecordings = false,
  includeNodes = false,
}: BackupOptions = {}): Promise<Blob> {
  await flushDelayedWrites();
  // jszip is loaded on first use so it stays out of every route's first-load bundle.
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();

  zip.file(
    "manifest.json",
    JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      app: "ADOS Mission Control",
      includesRecordings: includeRecordings,
      includesNodes: includeNodes,
    }, null, 2),
  );

  for (const key of BACKUP_STORE_KEYS) {
    if (key === RECORDINGS_INDEX_KEY && !includeRecordings) continue;
    try {
      const data = await idbGet(key);
      if (data !== undefined) {
        const filename = key.replace("altcmd:", "") + ".json";
        zip.file(`stores/${filename}`, JSON.stringify(data, null, 2));
      }
    } catch {
      // Skip inaccessible stores
    }
  }

  zip.file(`stores/${FLIGHT_HISTORY_ENTRY}`, JSON.stringify(await readFlightRecords(), null, 2));

  const preferences: Record<string, string> = {};
  for (const key of BACKUP_LOCAL_KEYS) {
    const value = window.localStorage.getItem(key);
    if (value !== null) preferences[key] = value;
  }
  zip.file(`stores/${LOCAL_PREFERENCES_ENTRY}`, JSON.stringify(preferences, null, 2));

  if (includeNodes) {
    zip.file(
      `stores/${LOCAL_NODES_ENTRY}`,
      JSON.stringify(useLocalNodesStore.getState().nodes, null, 2),
    );
  }

  if (includeRecordings) {
    const allKeys = await idbKeys();
    const recordingKeys = allKeys.filter(
      (k) => typeof k === "string" && k.startsWith("altcmd:recording:"),
    );
    for (const key of recordingKeys) {
      try {
        const data = await idbGet(key);
        if (data !== undefined) {
          const id = (key as string).replace("altcmd:recording:", "");
          zip.file(`recordings/${id}.json`, JSON.stringify(data));
        }
      } catch {
        // Skip
      }
    }
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

/** Build the backup archive and download it. */
export async function exportBackup(options: BackupOptions = {}): Promise<void> {
  const blob = await buildBackup(options);
  downloadBlob(blob, `ados-backup-${new Date().toISOString().slice(0, 10)}.zip`);
}
