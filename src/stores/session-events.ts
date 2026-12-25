/**
 * @module stores/session-events
 * @description What the drone manager reports about its flight-controller
 * sessions, for the supervisor that dials them (`lib/fc/session`).
 * @license GPL-3.0-only
 */

import type { ManagedDrone } from "./drone-manager";

export type SessionEvent =
  /** A session attached, in place of any earlier one under its id. */
  | { type: "opened"; drone: ManagedDrone }
  /** A session's last link closed without anyone asking. */
  | { type: "lost"; drone: ManagedDrone }
  /** `id` was let go on purpose, whether or not it had a session. */
  | { type: "released"; id: string }
  /** The whole fleet was torn down. */
  | { type: "cleared" };

type SessionListener = (event: SessionEvent) => void;

const listeners = new Set<SessionListener>();

/** Subscribe to session events. Returns the unsubscribe. */
export function onSessionEvent(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The drone manager's half. */
export function emitSessionEvent(event: SessionEvent): void {
  for (const listener of listeners) listener(event);
}
