/**
 * @module storage/delayed-storage
 * @description IndexedDB storage that saves a value once it has stopped
 * changing, so dragging a slider writes the record once instead of on every
 * step. What is waiting is saved at once when the page is hidden or closed.
 * @license GPL-3.0-only
 */

import type { StateStorage } from "zustand/middleware";
import { indexedDBStorage } from "@/lib/storage";

const WRITE_DELAY_MS = 400;

const waiting = new Map<string, string>();
let timer: number | undefined;

/** Save everything that is waiting, now. */
export async function flushDelayedWrites(): Promise<void> {
  clearTimeout(timer);
  const writes = [...waiting];
  waiting.clear();
  const storage = indexedDBStorage.storage();
  await Promise.all(writes.map(([name, value]) => storage.setItem(name, value)));
}

function flushAndReport(): void {
  flushDelayedWrites().catch((err: unknown) => {
    console.warn("[storage] a delayed write failed", err);
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushAndReport);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAndReport();
  });
}

export const delayedIndexedDBStorage: StateStorage = {
  getItem: (name) => waiting.get(name) ?? indexedDBStorage.storage().getItem(name),
  setItem: (name, value) => {
    waiting.set(name, value);
    // The server has nothing to keep and must not hold a timer.
    if (typeof window === "undefined") return;
    clearTimeout(timer);
    timer = window.setTimeout(flushAndReport, WRITE_DELAY_MS);
  },
  removeItem: (name) => {
    waiting.delete(name);
    return indexedDBStorage.storage().removeItem(name);
  },
};
