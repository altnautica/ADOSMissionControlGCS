/**
 * Reads a panel's parameters from the flight controller in batches, with
 * retries. It keeps no state: the hook decides what a result does to the page.
 *
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "@/lib/protocol/types";
import { MAX_READ_ATTEMPTS, READ_BATCH_SIZE, RETRY_DELAYS } from "./use-panel-params-types";

interface ReadPanelParamsOptions {
  /** Ask the vehicle itself, past the protocol's cache. */
  fresh: boolean;
  /** The names an older release has for a parameter. Given while the vehicle's
   *  list is not known: silence then most likely means it has no such name, so
   *  each is asked for once, and the older names of the silent ones after. */
  olderNames?: (name: string) => readonly string[];
  /** The page moved on: stop, and report nothing more. */
  isStale: () => boolean;
  /** After each batch, with everything read so far. */
  onBatch: (loaded: ReadonlyMap<string, number>) => void;
}

interface PanelParamsRead {
  loaded: Map<string, number>;
  /** MAV_PARAM_TYPE of what was read. */
  types: Map<string, number>;
  /** Names that never answered. One the board does not have is in neither. */
  failed: string[];
}

/** Null when the page went stale before the read finished. */
export async function readPanelParams(
  protocol: DroneProtocol,
  names: readonly string[],
  { fresh, olderNames, isStale, onBatch }: ReadPanelParamsOptions,
): Promise<PanelParamsRead | null> {
  const loaded = new Map<string, number>();
  const types = new Map<string, number>();
  let failed: string[] = [];
  const attempts = olderNames ? 1 : MAX_READ_ATTEMPTS;

  const readOne = async (name: string): Promise<void> => {
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (isStale()) return;
      try {
        const result = fresh
          ? await protocol.getParameter(name, { fresh: true })
          : await protocol.getParameter(name);
        loaded.set(name, result.value);
        types.set(name, result.type);
        return;
      } catch (err) {
        // A param this board does not have will never answer. Once the full
        // param list has been downloaded the protocol knows this and rejects
        // immediately with code "param_absent" — don't burn the retry budget
        // (5s × N) on it and don't record it as a failed read. It is simply
        // absent: left out of both `loaded` and `failed`, so it neither
        // blocks the panel nor shows as an error.
        if ((err as { code?: string } | null)?.code === "param_absent") return;
        if (attempt < attempts - 1) {
          const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
    failed.push(name);
  };

  const readAll = async (wanted: readonly string[]): Promise<void> => {
    for (let i = 0; i < wanted.length && !isStale(); i += READ_BATCH_SIZE) {
      await Promise.all(wanted.slice(i, i + READ_BATCH_SIZE).map(readOne));
      if (!isStale()) onBatch(loaded);
    }
  };
  await readAll(names);
  const older = olderNames ? failed.flatMap(olderNames) : [];
  if (older.length > 0) {
    const silent = failed;
    failed = [];
    await readAll(older);
    failed = silent.filter((name) => !olderNames!(name).some((old) => loaded.has(old)));
  }
  return isStale() ? null : { loaded, types, failed };
}
