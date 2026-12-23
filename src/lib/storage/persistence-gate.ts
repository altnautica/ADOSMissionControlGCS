/**
 * @module storage/persistence-gate
 * @description Holds back what the app saves while a backup is being restored.
 *
 * Every persisted store writes its whole in-memory value, which is the state
 * from before the restore. One such write between the restore and the reload
 * would put the old data back over the restored data. Everything a backup
 * replaces is therefore saved through {@link guardedWrite}.
 * @license GPL-3.0-only
 */

import type { StateStorage } from "zustand/middleware";

let suspended = false;
/** The latest write per key that arrived while saving was suspended. */
const held = new Map<unknown, () => unknown>();

/** Hold every guarded write until {@link resumePersistence}, or until a reload drops them. */
export function suspendPersistence(): void {
  suspended = true;
}

/** Save again, starting with what was held back. For a restore that changed nothing. */
export function resumePersistence(): void {
  suspended = false;
  const writes = [...held.values()];
  held.clear();
  for (const write of writes) {
    void (async () => write())().catch((err: unknown) => {
      console.warn("[storage] a held write failed", err);
    });
  }
}

/** Run `write` now, or hold it while saving is suspended. A later write with
 * the same `key` replaces the held one. */
export function guardedWrite<T>(key: unknown, write: () => T): T | undefined {
  if (!suspended) return write();
  held.set(key, write);
  return undefined;
}

/** `localStorage` for the stores a backup carries. Empty on the server. */
export const guardedLocalStorage = {
  getItem: (name: string): string | null =>
    typeof window === "undefined" ? null : window.localStorage.getItem(name),
  setItem: (name: string, value: string): void => {
    if (typeof window !== "undefined") guardedWrite(name, () => window.localStorage.setItem(name, value));
  },
  removeItem: (name: string): void => {
    if (typeof window !== "undefined") guardedWrite(name, () => window.localStorage.removeItem(name));
  },
} satisfies StateStorage;
