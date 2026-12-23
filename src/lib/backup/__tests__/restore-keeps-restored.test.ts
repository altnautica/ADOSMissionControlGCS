/**
 * What a restore wrote is still there after the open stores change, and the
 * controller setup and cockpit preferences travel in the backup.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => void idb.set(k, v),
  del: async (k: string) => void idb.delete(k),
  keys: async () => [...idb.keys()],
  update: async (k: string, change: (v: unknown) => unknown) => void idb.set(k, change(idb.get(k))),
}));

import { BACKUP_LOCAL_KEYS, buildBackup } from "../exporter";
import { importBackup } from "../importer";
import { resumePersistence } from "@/lib/storage/persistence-gate";
import { indexOpenRecording } from "@/lib/telemetry-recorder/storage";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useCockpitPrefsStore } from "@/stores/cockpit-prefs-store";
import { useControlsStore } from "@/stores/controls-store";
import { useInputStore } from "@/stores/input-store";
import { useNodePersonalizationStore } from "@/stores/node-personalization-store";

async function zipFile(entries: Record<string, unknown>): Promise<File> {
  const zip = new JSZip();
  for (const [path, data] of Object.entries(entries)) zip.file(path, JSON.stringify(data));
  return new File([await zip.generateAsync({ type: "arraybuffer" })], "backup.zip");
}

beforeEach(() => {
  resumePersistence();
  idb.clear();
  localStorage.clear();
});

describe("restoring a backup", () => {
  it("carries every controller and cockpit preference", async () => {
    for (const key of BACKUP_LOCAL_KEYS) localStorage.setItem(key, `value of ${key}`);
    const blob = await buildBackup();
    localStorage.clear();

    const result = await importBackup(new File([await blob.arrayBuffer()], "backup.zip"));

    expect(result.errors).toEqual([]);
    for (const key of BACKUP_LOCAL_KEYS) expect(localStorage.getItem(key)).toBe(`value of ${key}`);
  });

  it("ignores a key that is not a preference", async () => {
    await importBackup(
      await zipFile({ "manifest.json": { version: 1 }, "stores/local-preferences.json": { "other-key": "x", "ados-gamepad-expo": 5 } }),
    );
    expect(localStorage.length).toBe(0);
  });

  it("no store writes its old state over the restored one", async () => {
    await useAircraftRegistryStore.getState().ensureLoaded();
    const recordings = [{ id: "restored", chunkCount: 1 }];
    const result = await importBackup(
      await zipFile({
        "manifest.json": { version: 1 },
        "stores/aircraft-registry.json": { restored: { id: "restored" } },
        "stores/recordings-index.json": recordings,
        "recordings/restored.json": [],
        "stores/local-preferences.json": {
          "altcmd:cockpit-prefs": "restored",
          "altcmd:cockpit-controls": "restored",
          "ados-gamepad-expo": "0.7",
          "altcmd:node-personalization": "restored",
        },
      }),
    );
    expect(result.changed).toBe(true);

    useAircraftRegistryStore.getState().resolveForFlight({ droneId: "drone-1", droneName: "Alpha" });
    useCockpitPrefsStore.getState().setOnScreenSticks(true);
    useControlsStore.getState().markTourSeen();
    useInputStore.getState().setExpo(0.1);
    useNodePersonalizationStore.getState().setLabel("dev-1", "Old name");
    await indexOpenRecording({ id: "live" } as Parameters<typeof indexOpenRecording>[0]);
    await useAircraftRegistryStore.getState().persistToIDB();

    expect(idb.get("altcmd:aircraft-registry")).toEqual({ restored: { id: "restored" } });
    expect(idb.get("altcmd:recordings-index")).toEqual(recordings);
    expect(localStorage.getItem("altcmd:cockpit-prefs")).toBe("restored");
    expect(localStorage.getItem("altcmd:cockpit-controls")).toBe("restored");
    expect(localStorage.getItem("ados-gamepad-expo")).toBe("0.7");
    expect(localStorage.getItem("altcmd:node-personalization")).toBe("restored");
  });

  it("goes on saving when nothing was restored", async () => {
    const result = await importBackup(await zipFile({ "manifest.json": { version: 1 } }));
    expect(result.changed).toBe(false);
    useInputStore.getState().setExpo(0.5);
    expect(localStorage.getItem("ados-gamepad-expo")).toBe("0.5");
  });
});
