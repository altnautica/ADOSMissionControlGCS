/**
 * Type definitions and constants for usePanelParams hook.
 *
 * @license GPL-3.0-only
 */

import { sameParamValue } from "@/lib/protocol/param-value-codec";
import type { ParamWords } from "@/lib/fc/param-judgement";
import type { ParamLimits } from "@/lib/protocol/param-fixed-limits";
import type { FlashCommitOutcome } from "./use-flash-commit-toast";

export interface PanelParamOptions {
  /** List of parameter names to load. Accepts readonly tuples (`as const` arrays) directly. */
  paramNames: readonly string[];
  /** Params that may not exist on all firmware. They fail silently when absent. */
  optionalParams?: readonly string[];
  /** The names an older release has for a parameter, read when the current one does not answer. */
  olderNames?: (name: string) => readonly string[];
  /** Panel identifier for tracking */
  panelId: string;
  /** Checked and asked by every save, whatever started it. */
  checks?: PanelSaveChecks;
}

export interface PanelSaveChecks {
  /** Why these values cannot be saved together, or null. */
  problem: (params: ReadonlyMap<string, number>, dirty: ReadonlySet<string>) => string | null;
  /** Asks what the operator must agree to first; false keeps the edits unsaved. */
  confirm: (params: ReadonlyMap<string, number>, dirty: ReadonlySet<string>) => Promise<boolean>;
  /** How the page writes a parameter, for what is said about its value; its own name without one. */
  words?: (name: string, params: ReadonlyMap<string, number>) => ParamWords;
}

/** What to tell the operator about a save that finished. */
export interface SaveReport {
  message: string;
  level: "success" | "warning";
}

/** What a panel shows, and what the vehicle holds as far as it was read or written here. */
export interface PanelValues {
  params: ReadonlyMap<string, number>;
  originals: ReadonlyMap<string, number>;
}

/** The names whose shown value the vehicle does not have. */
export function dirtyNames({ params, originals }: PanelValues): Set<string> {
  const dirty = new Set<string>();
  for (const [name, value] of params) {
    const original = originals.get(name);
    if (original === undefined || !sameParamValue(value, original)) dirty.add(name);
  }
  return dirty;
}

export interface UndoEntry {
  name: string;
  previousValue: number;
}

export const MAX_UNDO_STACK = 50;

export interface PanelParamState {
  /** Values read from the vehicle or edited here. A parameter that is absent or
   *  could not be read has no entry: it is undefined, never 0. */
  params: ReadonlyMap<string, number>;
  loading: boolean;
  /** Why the last read or save did not finish. */
  error: string | null;
  /** Which params differ from what the vehicle holds. */
  dirtyParams: ReadonlySet<string>;
  /** A save is writing; the edits cannot be discarded meanwhile. */
  saving: boolean;
  /** Whether params have been loaded at least once */
  hasLoaded: boolean;
}

export interface PanelParamActions {
  /** The value the vehicle holds, before any edit here. */
  loadedValue: (name: string) => number | undefined;
  /** Why the last `saveAllToRam` returned false, naming the parameter. */
  lastSaveError: () => string | null;
  /** What the last save did beyond writing the values; null when there is nothing to add. */
  lastSaveReport: () => SaveReport | null;
  /** The value the vehicle holds instead of the one the last save asked for. */
  settledAt: (name: string) => { asked: number; held: number } | undefined;
  /** What the vehicle and its documentation say about a parameter's values. */
  limits: (name: string) => ParamLimits;
  /** Re-read every param from the vehicle, bypassing the protocol's cache.
   *  Edits stay staged: whoever offers it to the operator asks about them. */
  refresh: () => Promise<void>;
  /** Stage a value. A non-number is ignored; the vehicle's own value unstages. */
  setLocalValue: (name: string, value: number) => void;
  /** Write all dirty params. Nothing is written when the vehicle cannot hold
   *  one of them, a value outside its documented range is asked about, and it
   *  stops when another drone is selected. Over MSP the save also stores them,
   *  and reads the page again: the board may have changed some. */
  saveAllToRam: () => Promise<boolean>;
  /** Commit all RAM writes to flash. Reports whether the command reached the
   *  vehicle AND whether the vehicle acknowledged it — a sent-but-unacked
   *  commit is not a confirmed write. */
  commitToFlash: () => Promise<FlashCommitOutcome>;
  /** Drop every edit; does nothing while a save is writing them. */
  revertAll: () => void;
  /** Undo the last param edit */
  undo: () => void;
}

export const RETRY_DELAYS = [500, 1000, 2000];
export const MAX_READ_ATTEMPTS = 3;
export const READ_BATCH_SIZE = 8;
export const EMPTY_ARRAY: string[] = [];
