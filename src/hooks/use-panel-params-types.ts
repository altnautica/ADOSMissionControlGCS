/**
 * Type definitions and constants for usePanelParams hook.
 *
 * @license GPL-3.0-only
 */

import type { FlashCommitOutcome } from "./use-flash-commit-toast";

export interface PanelParamEvent {
  type: "read" | "write" | "flash" | "error" | "info";
  message: string;
}

export interface PanelParamOptions {
  /** List of parameter names to load. Accepts readonly tuples (`as const` arrays) directly. */
  paramNames: readonly string[];
  /** Params that may not exist on all firmware. They fail silently when absent. */
  optionalParams?: readonly string[];
  /** Panel identifier for tracking */
  panelId: string;
  /** Read on mount and on a drone switch (default: true). False only for a
   *  section that opens collapsed and reads when it is opened. */
  autoLoad?: boolean;
  /** Max retry attempts (default: 3) */
  maxRetries?: number;
  /** Concurrent fetch batch size (default: 8) */
  batchSize?: number;
  /** Optional callback for logging parameter operations */
  onEvent?: (event: PanelParamEvent) => void;
}

export interface UndoEntry {
  name: string;
  previousValue: number;
}

export const MAX_UNDO_STACK = 50;

export interface PanelParamState {
  /** Values read from the vehicle or edited here. A parameter that is absent or
   *  could not be read has no entry: it is undefined, never 0. */
  params: Map<string, number>;
  loading: boolean;
  /** Why the last read or save did not finish. */
  error: string | null;
  /** Which params have been modified but not saved to RAM */
  dirtyParams: Set<string>;
  /** Whether any params have been written to RAM but not flashed */
  hasRamWrites: boolean;
  /** Progress of current load operation */
  loadProgress: { loaded: number; total: number } | null;
  /** Whether params have been loaded at least once */
  hasLoaded: boolean;
  /** Optional params that were not found on this firmware */
  missingOptional: Set<string>;
  /** Number of entries in the undo stack */
  undoCount: number;
  /** If loaded from IDB cache (offline), this is the cache timestamp */
  idbCacheTimestamp: number | null;
}

export interface PanelParamActions {
  /** Whether the vehicle answered for this parameter. */
  isPresent: (name: string) => boolean;
  /** The value the vehicle holds, before any edit here. */
  loadedValue: (name: string) => number | undefined;
  /** Why the last `saveAllToRam` returned false, naming the parameter. */
  lastSaveError: () => string | null;
  /** Re-read every param from the vehicle, bypassing the protocol's cache */
  refresh: () => Promise<void>;
  /** Stage a value. A non-number is ignored; the vehicle's own value unstages. */
  setLocalValue: (name: string, value: number) => void;
  /** Write a single param to RAM on the FC */
  saveToRam: (name: string, value: number) => Promise<boolean>;
  /** Write all dirty params to RAM. Nothing is written when any of them is
   *  outside its documented range. */
  saveAllToRam: () => Promise<boolean>;
  /** Commit all RAM writes to flash. Reports whether the command reached the
   *  vehicle AND whether the vehicle acknowledged it — a sent-but-unacked
   *  commit is not a confirmed write. */
  commitToFlash: () => Promise<FlashCommitOutcome>;
  /** Revert a param to its loaded value */
  revert: (name: string) => void;
  /** Revert all dirty params */
  revertAll: () => void;
  /** Undo the last param edit */
  undo: () => void;
}

export const RETRY_DELAYS = [500, 1000, 2000];
export const DEFAULT_BATCH_SIZE = 8;
export const EMPTY_ARRAY: string[] = [];
