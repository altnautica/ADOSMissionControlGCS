/**
 * Seeds the persisted settings store so a spec starts past the first-run
 * wizard and the disclaimer, which are not under test.
 *
 * @license GPL-3.0-only
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

/** The persisted settings store's key and version, read from its source so the seed never drifts. */
function settingsStore(): { key: string; version: number } {
  const src = readFileSync(join(__dirname, "../../src/stores/settings-store.ts"), "utf8");
  const m = src.match(/name:\s*"(altcmd:settings)",[\s\S]{0,200}?version:\s*(\d+)/);
  if (!m) throw new Error("settings store key/version not found in settings-store.ts");
  return { key: m[1], version: Number(m[2]) };
}

/**
 * Accept the disclaimer and finish onboarding. Written from a static file of the
 * same origin: a running app would write its own settings over the seed.
 */
export async function seedSettings(page: Page, { demoMode }: { demoMode: boolean }): Promise<void> {
  await page.goto("/favicon.svg");
  await page.evaluate(async ({ key, version, demoMode }) => {
    const opened = Promise.withResolvers<IDBDatabase>();
    const open = indexedDB.open("keyval-store");
    open.onupgradeneeded = () => open.result.createObjectStore("keyval");
    open.onsuccess = () => opened.resolve(open.result);
    open.onerror = () => opened.reject(open.error);
    const db = await opened.promise;

    const read = Promise.withResolvers<unknown>();
    const get = db.transaction("keyval", "readonly").objectStore("keyval").get(key);
    get.onsuccess = () => read.resolve(get.result);
    get.onerror = () => read.reject(get.error);
    const raw = await read.promise;

    const doc = typeof raw === "string" ? JSON.parse(raw) : { state: {} };
    Object.assign(doc.state, {
      onboarded: true,
      disclaimerAccepted: true,
      disclaimerAcceptedAt: Date.now(),
      disclaimerVersion: 1,
      locale: "en",
      demoMode,
    });
    doc.version = version;
    const written = Promise.withResolvers<void>();
    const tx = db.transaction("keyval", "readwrite");
    tx.objectStore("keyval").put(JSON.stringify(doc), key);
    tx.oncomplete = () => written.resolve();
    tx.onerror = () => written.reject(tx.error);
    await written.promise;
  }, { ...settingsStore(), demoMode });
}
