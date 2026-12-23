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
 * Which parameters a vehicle has changes when a feature is switched on or off,
 * and with a restart. The list is then stale: it is still shown, and the next
 * refresh downloads it again.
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
  /** The names in `params` that hold a number; the same set until a download finds others. */
  names: ReadonlySet<string> | null;
  /** MAV_PARAM_TYPE by name. */
  types: ReadonlyMap<string, number>;
  /** The vehicle may have other parameters by now. */
  stale: boolean;
  storedAt: number;
  generation: number;
}

/**
 * Writing one of these can add parameters to the vehicle or take them away:
 * the parameters ArduPilot hides the rest of a group behind, whatever they are
 * called (BATT3_MONITOR, CAN_P1_DRIVER, RELAY2_FUNCTION, H_RSC_AROT_ENBL).
 */
const CHANGES_THE_LIST = /_(ENABLED?|EN|ENBL|TYPE|MONITOR|DRIVER|AXIS)$|^RELAY\d+_FUNCTION$|^SERVO_FTW_MASK$/;

const entries = new Map<string, Entry>();
let nextGeneration = 1;

/** The downloads running on a link and what was written since the first began.
 * They can share one stream, so the writes stay until the last has ended. */
interface Running {
  generations: Set<number>;
  writes: Map<string, number>;
  texts: Map<string, string>;
  /** The list changed while it was read. */
  stale: boolean;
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

function entryOver(protocol: object | null): Entry | null {
  if (!protocol) return null;
  for (const entry of entries.values()) if (entry.protocol === protocol) return entry;
  return null;
}

/**
 * The last complete list read over this link, however old, with the values
 * written since. Null until a download finished.
 */
export function getListedParams(protocol: object | null): readonly ParameterValue[] | null {
  return entryOver(protocol)?.params ?? null;
}

/** The names in that list, without the text settings. Unlike the list, it stays the same object when a value changes. */
export function getListedNames(protocol: object | null): ReadonlySet<string> | null {
  return entryOver(protocol)?.names ?? null;
}

/** The MAV_PARAM_TYPE the vehicle listed a parameter with. */
export function listedParamType(protocol: object | null, name: string): number | undefined {
  return entryOver(protocol)?.types.get(name);
}

/** Whether writing this parameter can change which parameters there are. */
export const changesParamList = (name: string): boolean => CHANGES_THE_LIST.test(name);

/** The vehicle may have other parameters than its list says. */
export function isParamListStale(protocol: object | null): boolean {
  return entryOver(protocol)?.stale === true;
}

/** Have the next refresh, or the next opening of the Parameters page, download the list again. */
export function markParamListStale(protocol: object): void {
  const now = running.get(protocol);
  if (now) now.stale = true;
  const entry = entryOver(protocol);
  if (!entry || entry.stale) return;
  entry.stale = true;
  changed();
}

function entryFor(droneId: string): Entry {
  let entry = entries.get(droneId);
  if (!entry) {
    entry = { protocol: null, params: null, names: null, types: new Map(), stale: false, storedAt: 0, generation: 0 };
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
  if (!entry?.params || entry.protocol !== protocol || entry.stale) return null;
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
  else running.set(protocol, { generations: new Set([generation]), writes: new Map(), texts: new Map(), stale: false });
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
  const { writes, texts, stale = false } = running.get(protocol) ?? {};
  const names = entry.protocol === protocol ? entry.names : null;
  entry.protocol = protocol;
  const numbers = params.filter((p) => p.text === undefined).map((p) => p.name);
  entry.names = names?.size === numbers.length && numbers.every((name) => names.has(name)) ? names : new Set(numbers);
  entry.types = new Map(params.map((p) => [p.name, p.type]));
  entry.stale = stale;
  entry.params = writes?.size || texts?.size
    ? params.map((p) => ({ ...p, value: writes?.get(p.name) ?? p.value, ...(texts?.has(p.name) && { text: texts.get(p.name) }) }))
    : params;
  entry.storedAt = now;
  followVehicle(protocol);
  changed();
  return entry.params;
}

/** Values heard outside a download, waiting to go onto the list together. */
const heard = new WeakMap<DroneProtocol, Map<string, number>>();
/** A page that reads or writes a hundred values changes the list once, not a hundred times. */
const HEARD_TOGETHER_MS = 250;

/** Keep the list true to what the vehicle reports by itself: a calibration's
 * result, or a value another ground station wrote. */
function followVehicle(protocol: DroneProtocol): void {
  if (heard.has(protocol)) return;
  const waiting = new Map<string, number>();
  heard.set(protocol, waiting);
  protocol.onParameter?.(({ name, value }) => {
    if (running.has(protocol)) return;
    if (waiting.size === 0) {
      setTimeout(() => {
        const news = new Map<string, number>();
        for (const p of entryOver(protocol)?.params ?? []) {
          const value = waiting.get(p.name);
          if (value !== undefined && value !== p.value && p.text === undefined) news.set(p.name, value);
        }
        waiting.clear();
        noteParamsWritten(protocol, news);
      }, HEARD_TOGETHER_MS);
    }
    waiting.set(name, value);
  });
}

const downloads = new WeakMap<DroneProtocol, Promise<boolean>>();

/**
 * Have the vehicle's full list, from the cache or by one download however many
 * callers ask. Resolves false when the download did not complete; asking again
 * then starts a new one.
 */
export function ensureParamList(droneId: string, protocol: DroneProtocol): Promise<boolean> {
  return getListedParams(protocol) ? Promise.resolve(true) : refreshParamList(droneId, protocol);
}

/** Download the list again, also when there is one; what is there stays until the new one is in. */
export function refreshParamList(droneId: string, protocol: DroneProtocol): Promise<boolean> {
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

/** Record written values in the list read over the same link, and in the one
 * being read. Everything built on the list follows, so a batch is one call. */
export function noteParamsWritten(protocol: object, values: ReadonlyMap<string, number>): void {
  if (values.size === 0) return;
  const now = running.get(protocol);
  if (now) for (const [name, value] of values) now.writes.set(name, value);
  if ([...values.keys()].some((name) => CHANGES_THE_LIST.test(name))) markParamListStale(protocol);
  const entry = entryOver(protocol);
  if (!entry?.params) return;
  entry.params = entry.params.map((p) => {
    const value = values.get(p.name);
    return value === undefined ? p : { ...p, value };
  });
  changed();
}

/** The same for a text setting, which has no number. */
export function noteTextWritten(protocol: object, name: string, text: string): void {
  running.get(protocol)?.texts.set(name, text);
  const entry = entryOver(protocol);
  if (!entry?.params) return;
  entry.params = entry.params.map((p) => (p.name === name ? { ...p, text } : p));
  changed();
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
