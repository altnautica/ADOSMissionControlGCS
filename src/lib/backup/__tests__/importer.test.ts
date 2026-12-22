/**
 * Restoring a backup merges into what is already on this device: it must not
 * replace a newer flight with an older copy, orphan local recordings, or leave restored flights claiming telemetry they do not have.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

const store = new Map<string, unknown>();
vi.mock("idb-keyval", () => ({
  get: async (k: string) => store.get(k),
  set: async (k: string, v: unknown) => {
    store.set(k, v);
  },
  del: async (k: string) => {
    store.delete(k);
  },
  update: async (k: string, change: (v: unknown) => unknown) => {
    store.set(k, change(store.get(k)));
  },
}));

import { importBackup } from "../importer";

async function backupFile(stores: Record<string, unknown>, recordings: Record<string, unknown> = {}): Promise<File> {
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ version: 1 }));
  for (const [name, data] of Object.entries(stores)) zip.file(`stores/${name}.json`, JSON.stringify(data));
  for (const [key, data] of Object.entries(recordings)) zip.file(`recordings/${key}.json`, JSON.stringify(data));
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  return new File([bytes], "backup.zip", { type: "application/zip" });
}

function flight(id: string, extra: Record<string, unknown> = {}) {
  return { id, droneName: "Alpha", date: 1, startTime: 1, updatedAt: 1, ...extra };
}

beforeEach(() => store.clear());

describe("importBackup", () => {
  it("keeps the newer of a flight that is in both, and adds the rest", async () => {
    store.set("altcmd:flight-index", ["kept", "older"]);
    store.set("altcmd:flight:kept", flight("kept", { updatedAt: 9, notes: "here" }));
    store.set("altcmd:flight:older", flight("older", { notes: "here" }));

    const result = await importBackup(
      await backupFile({
        "flight-history": [
          flight("kept", { updatedAt: 5, notes: "backup" }),
          flight("older", { updatedAt: 5, notes: "backup" }),
          flight("new"),
        ],
      }),
    );

    expect(store.get("altcmd:flight-index")).toEqual(["kept", "older", "new"]);
    expect(store.get("altcmd:flight:kept")).toMatchObject({ notes: "here" });
    expect(store.get("altcmd:flight:older")).toMatchObject({ notes: "backup" });
    expect(result.recordsMerged).toBe(2);
  });

  it("merges the recordings index instead of replacing it", async () => {
    store.set("altcmd:recordings-index", [{ id: "rec-local", chunkCount: 1 }]);

    const result = await importBackup(
      await backupFile(
        { "recordings-index": [{ id: "rec-backup", chunkCount: 2 }] },
        { "rec-backup": [{ offsetMs: 0 }], "rec-backup:1": [{ offsetMs: 1 }] },
      ),
    );

    const ids = (store.get("altcmd:recordings-index") as { id: string }[]).map((r) => r.id);
    expect(ids).toEqual(["rec-local", "rec-backup"]);
    expect(store.get("altcmd:recording:rec-backup:1")).toEqual([{ offsetMs: 1 }]);
    expect(result.recordingsRestored).toBe(1);
  });

  it("restored flights whose telemetry is not here stop claiming it", async () => {
    store.set("altcmd:recordings-index", [{ id: "rec-local", chunkCount: 1 }]);

    await importBackup(
      await backupFile({
        "flight-history": [
          flight("has-local", { recordingId: "rec-local", hasTelemetry: true }),
          flight("missing", { recordingId: "rec-elsewhere", hasTelemetry: true }),
        ],
      }),
    );

    expect(store.get("altcmd:flight:has-local")).toMatchObject({ recordingId: "rec-local", hasTelemetry: true });
    expect(store.get("altcmd:flight:missing")).toMatchObject({ recordingId: undefined, hasTelemetry: false });
  });

  it("does not index a recording whose chunks are missing from the backup", async () => {
    const result = await importBackup(
      await backupFile(
        { "recordings-index": [{ id: "rec-partial", chunkCount: 2 }] },
        { "rec-partial": [{ offsetMs: 0 }] },
      ),
    );

    expect(store.get("altcmd:recordings-index")).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });
});
