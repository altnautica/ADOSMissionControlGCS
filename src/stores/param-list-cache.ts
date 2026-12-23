/**
 * The full parameter list downloaded by the raw Parameters grid, kept per
 * drone so leaving and re-opening the page does not re-download a thousand
 * parameters.
 *
 * An entry belongs to one drone AND one protocol instance: a reconnect makes a
 * new protocol, so the old list no longer describes what the FC holds. Every
 * download takes a generation token, and a completion is kept only when its
 * token is still the drone's latest; a download superseded by a newer one, by
 * an invalidation, or by a reconnect is dropped instead of overwriting the
 * cache.
 *
 * A value written while a download runs may be in the stream with the value it
 * had before, so such writes are kept and put onto the list when it is stored.
 *
 * @module stores/param-list-cache
 * @license GPL-3.0-only
 */

import type { DroneProtocol, ParameterValue } from "@/lib/protocol/types";

/** How long a downloaded list is served without re-reading the FC. */
export const PARAM_LIST_CACHE_TTL_MS = 300_000;

interface Entry {
  protocol: DroneProtocol | null;
  params: ParameterValue[] | null;
  storedAt: number;
  generation: number;
}

const entries = new Map<string, Entry>();
let nextGeneration = 1;

/** The downloads running on a link and what was written since the first began.
 * They can share one stream, so the writes stay until the last has ended. */
interface Running {
  generations: Set<number>;
  writes: Map<string, number>;
}
const running = new WeakMap<object, Running>();

const listeners = new Set<() => void>();

/** Hear about every change to a cached list. */
export function subscribeParamLists(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function changed(): void {
  for (const listener of listeners) listener();
}

/**
 * The last complete list read over this link, however old: which parameters a
 * vehicle has does not change while it is connected, and written values are
 * kept in it. Null until a download finished.
 */
export function getListedParams(protocol: object | null): readonly ParameterValue[] | null {
  if (!protocol) return null;
  for (const entry of entries.values()) if (entry.protocol === protocol) return entry.params;
  return null;
}

function entryFor(droneId: string): Entry {
  let entry = entries.get(droneId);
  if (!entry) {
    entry = { protocol: null, params: null, storedAt: 0, generation: 0 };
    entries.set(droneId, entry);
  }
  return entry;
}

/** The cached list for this drone and protocol, or null when absent, stale or
 * from another link. */
export function getCachedParamList(
  droneId: string,
  protocol: DroneProtocol,
  now: number = Date.now(),
): ParameterValue[] | null {
  const entry = entries.get(droneId);
  if (!entry?.params || entry.protocol !== protocol) return null;
  if (now - entry.storedAt >= PARAM_LIST_CACHE_TTL_MS) return null;
  return entry.params;
}

/** Start a download for a drone; the returned token must accompany the commit
 * and, however the download went, {@link endParamDownload}. Any download
 * started earlier for the same drone is superseded. */
export function beginParamDownload(droneId: string, protocol: DroneProtocol): number {
  const generation = nextGeneration++;
  entryFor(droneId).generation = generation;
  const now = running.get(protocol);
  if (now) now.generations.add(generation);
  else running.set(protocol, { generations: new Set([generation]), writes: new Map() });
  return generation;
}

/** The download with this token is over. */
export function endParamDownload(protocol: DroneProtocol, generation: number): void {
  const now = running.get(protocol);
  now?.generations.delete(generation);
  if (now?.generations.size === 0) running.delete(protocol);
}

/** Store a finished download, with what was written while it ran. Returns the
 * stored list, or null (and stores nothing) when the download was superseded,
 * so the caller also knows not to show it. */
export function commitParamDownload(
  droneId: string,
  protocol: DroneProtocol,
  generation: number,
  params: ParameterValue[],
  now: number = Date.now(),
): ParameterValue[] | null {
  const entry = entries.get(droneId);
  if (!entry || entry.generation !== generation) return null;
  const writes = running.get(protocol)?.writes;
  entry.protocol = protocol;
  entry.params = writes?.size
    ? params.map((p) => (writes.has(p.name) ? { ...p, value: writes.get(p.name)! } : p))
    : params;
  entry.storedAt = now;
  changed();
  return entry.params;
}

const downloads = new WeakMap<DroneProtocol, Promise<boolean>>();

/**
 * Have the vehicle's full list, from the cache or by one download however many
 * callers ask. Resolves false when the download did not complete; asking again
 * then starts a new one.
 */
export function ensureParamList(droneId: string, protocol: DroneProtocol): Promise<boolean> {
  if (getListedParams(protocol)) return Promise.resolve(true);
  const shared = downloads.get(protocol);
  if (shared) return shared;
  const generation = beginParamDownload(droneId, protocol);
  const run = protocol.getAllParameters()
    .then((params) => commitParamDownload(droneId, protocol, generation, params) !== null, () => false)
    .finally(() => {
      endParamDownload(protocol, generation);
      downloads.delete(protocol);
    });
  downloads.set(protocol, run);
  return run;
}

/** Record one written value in the list read over the same link, and in the
 * one being read. */
export function noteParamWritten(protocol: object, name: string, value: number): void {
  running.get(protocol)?.writes.set(name, value);
  for (const entry of entries.values()) {
    if (entry.protocol !== protocol || !entry.params) continue;
    entry.params = entry.params.map((p) => (p.name === name ? { ...p, value } : p));
    changed();
  }
}

/** Forget one drone's list (its link went away), or every drone's list. Any
 * download in flight for the forgotten drones is superseded. */
export function invalidateParamList(droneId?: string): void {
  if (droneId === undefined) {
    entries.clear();
    changed();
    return;
  }
  entries.delete(droneId);
  changed();
}
