/**
 * Reads a panel's parameters from the flight controller in batches, with
 * retries. It keeps no state: the hook decides what a result does to the page.
 *
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "@/lib/protocol/types";
import type { PanelParamEvent } from "./use-panel-params-types";
import { RETRY_DELAYS } from "./use-panel-params-types";

interface ReadPanelParamsOptions {
  /** Ask the vehicle itself, past the protocol's cache. */
  fresh: boolean;
  maxRetries: number;
  batchSize: number;
  /** The page moved on: stop, and report nothing more. */
  isStale: () => boolean;
  /** After each batch, with everything read so far and how many names were tried. */
  onBatch: (loaded: ReadonlyMap<string, number>, done: number) => void;
  onEvent?: (event: PanelParamEvent) => void;
}

interface PanelParamsRead {
  loaded: Map<string, number>;
  /** Names that never answered. One the board does not have is in neither. */
  failed: string[];
}

/** Null when the page went stale before the read finished. */
export async function readPanelParams(
  protocol: DroneProtocol,
  names: readonly string[],
  { fresh, maxRetries, batchSize, isStale, onBatch, onEvent }: ReadPanelParamsOptions,
): Promise<PanelParamsRead | null> {
  const loaded = new Map<string, number>();
  const failed: string[] = [];

  const readOne = async (name: string): Promise<void> => {
    onEvent?.({ type: "read", message: `Reading ${name}...` });
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      if (isStale()) return;
      try {
        const result = fresh
          ? await protocol.getParameter(name, { fresh: true })
          : await protocol.getParameter(name);
        loaded.set(name, result.value);
        onEvent?.({ type: "read", message: `${name} = ${result.value}` });
        return;
      } catch (err) {
        // A param this board does not have will never answer. Once the full
        // param list has been downloaded the protocol knows this and rejects
        // immediately with code "param_absent" — don't burn the retry budget
        // (5s × N) on it and don't record it as a failed read. It is simply
        // absent: left out of both `loaded` and `failed`, so it neither
        // blocks the panel nor shows as an error.
        if ((err as { code?: string } | null)?.code === "param_absent") {
          onEvent?.({ type: "read", message: `${name} not present on this board` });
          return;
        }
        if (attempt < maxRetries - 1) {
          const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
    failed.push(name);
    onEvent?.({ type: "error", message: `Failed to read ${name} after ${maxRetries} retries` });
  };

  for (let i = 0; i < names.length; i += batchSize) {
    if (isStale()) return null;
    await Promise.all(names.slice(i, i + batchSize).map(readOne));
    if (isStale()) return null;
    onBatch(loaded, Math.min(i + batchSize, names.length));
  }
  return isStale() ? null : { loaded, failed };
}
