/**
 * @module storage/restore-channel
 * @description Tells the app's other open windows that a backup is being
 * restored. They hold the data from before it, so they stop saving when it
 * starts. If something was restored they save nothing more until they reload,
 * and say so; if nothing was, they go on as before.
 * @license GPL-3.0-only
 */

import { resumePersistence, suspendPersistence } from "./persistence-gate";

const CHANNEL = "altcmd:restore";
type RestoreMessage = "started" | "restored" | "unchanged";

/** How long a restore waits after announcing itself, so the other windows have
 * stopped saving before the first value is replaced. */
const SETTLE_MS = 150;

let channel: BroadcastChannel | null = null;
let restoredElsewhere = false;
const listeners = new Set<() => void>();

function open(): BroadcastChannel | null {
  // One channel for the page: it never hears its own messages.
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener("message", (e: MessageEvent<RestoreMessage>) => {
      if (e.data === "unchanged") {
        if (!restoredElsewhere) resumePersistence();
        return;
      }
      suspendPersistence();
      if (e.data !== "restored") return;
      restoredElsewhere = true;
      for (const listener of listeners) listener();
    });
  }
  return channel;
}

/** Stop the other windows saving. Resolves once they had time to. */
export async function announceRestoreStarted(): Promise<void> {
  const ch = open();
  if (!ch) return;
  ch.postMessage("started" satisfies RestoreMessage);
  // Closed halfway, this window cannot say how it ended: the others reload.
  window.addEventListener("pagehide", announceRestored);
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, SETTLE_MS);
  await promise;
}

function announceRestored(): void {
  open()?.postMessage("restored" satisfies RestoreMessage);
}

/** Tell the other windows how the restore ended. */
export function announceRestoreEnded(changed: boolean): void {
  window.removeEventListener("pagehide", announceRestored);
  if (changed) announceRestored();
  else open()?.postMessage("unchanged" satisfies RestoreMessage);
}

/** Hear restores from other windows; for `useSyncExternalStore`. */
export function subscribeRestoredElsewhere(onChange: () => void): () => void {
  open();
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** Another window restored a backup, so this one must reload. */
export function wasRestoredElsewhere(): boolean {
  return restoredElsewhere;
}
