"use client";

/**
 * Settings-panel lifecycle hook : the name-based-settings sibling of
 * `usePanelParams`.
 *
 * FC panels that read/write iNav name-based settings (or a dedicated iNav MSP2
 * config block) get the same lifecycle as numeric-parameter panels — loading,
 * a read on mount and on a drone switch, error, has-loaded, dirty tracking,
 * read retry, armed-write confirmation, and an unsaved-changes guard — while going through the `DroneProtocol` contract
 * (never a concrete adapter cast). The panel supplies typed `read`/`write`
 * callbacks that operate on the protocol; the hook owns the lifecycle.
 *
 * A save is one write of everything that changed, one EEPROM write, and a read:
 * the board may store something else than it was sent, and a save that fails
 * part-way has already changed some of it.
 *
 * @module hooks/use-settings-params
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { RETRY_DELAYS } from "@/hooks/use-panel-params-types";
import { confirmArmedParamWrite } from "@/lib/fc/param-write";
import { withLinkLock } from "@/lib/protocol/link-lock";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";

/**
 * Thrown by a `write` that changed nothing: the page is not read again, so what
 * it was read under (a profile the vehicle has since left) stays on record, and
 * saving again is refused until the operator refreshes.
 */
export class NothingWrittenError extends Error {}

export interface SettingsPanelOptions<T> {
  /** Stable panel id, used as the armed-confirm dialog context. */
  panelId: string;
  /** Values shown before the first successful read. */
  initial: T;
  /** Read the current values from the FC through the `DroneProtocol` contract. */
  read: (protocol: DroneProtocol) => Promise<T>;
  /** What the read asks for, where that can change while the page is open: the
   *  page reads again when it does. */
  readKey?: string;
  /** Write the current values to the FC through the `DroneProtocol` contract. */
  write: (protocol: DroneProtocol, values: T, saved: T) => Promise<void>;
  /** Whether the connected firmware exposes the capability this panel needs. */
  supported: (protocol: DroneProtocol) => boolean;
  /** Error shown when the firmware lacks the capability. */
  unsupportedMessage: string;
  /** How many edits `values` holds over `saved`. Without it any edit counts
   *  as one, even one that was typed back. */
  countChanges?: (values: T, saved: T) => number;
  /** Puts the edits `values` holds over `saved` onto what was just read.
   *  Without it edited values stay as they are, whole. */
  merge?: (values: T, saved: T, fresh: T) => T;
  /** The names a save changes, for the armed-write question. */
  changedNames?: (values: T, saved: T) => string[];
  /** Why the values cannot be saved as they are. Every save asks, whatever started it. */
  problem?: (values: T, saved: T) => string | null;
  /** Asks what the operator must agree to first; false keeps the edits unsaved. */
  confirm?: (values: T, saved: T) => Promise<boolean>;
  /** Read attempts per `read()` call (default 3). */
  maxRetries?: number;
}

export interface SettingsPanelResult<T> {
  /** Current (possibly edited) values. */
  values: T;
  /** Replace values (or map from the previous) and mark the panel dirty. */
  setValues: (next: T | ((prev: T) => T)) => void;
  loading: boolean;
  /** A save is writing; the edits cannot be discarded meanwhile. */
  saving: boolean;
  error: string | null;
  /** The board refused the page's read: this build does not have what the page is about. */
  absent: boolean;
  hasLoaded: boolean;
  dirty: boolean;
  /** What the FC last reported or accepted. */
  saved: T;
  /** Drop the edits. */
  discard: () => void;
  /** Whether a protocol is currently selected. */
  connected: boolean;
  isArmed: boolean;
  lockMessage: string;
  /** Read values from the FC, retrying transient failures. Edits stay staged:
   *  whoever offers it to the operator asks about them. */
  read: () => Promise<void>;
  /** Write the current values to the FC and save them to EEPROM (armed-write confirm gated). */
  write: () => Promise<PanelSaveResult>;
}

interface Held<T> {
  values: T;
  saved: T;
  /** Something was edited since `saved`; `countChanges` may know it was typed back. */
  touched: boolean;
}

/**
 * Manage the read/edit/write lifecycle for a settings-backed FC panel.
 *
 * The `read`/`write`/`supported` callbacks should be stable references
 * (module-level functions or `useCallback`) so the returned `read`/`write`
 * stay stable across renders.
 */
export function useSettingsParams<T>(options: SettingsPanelOptions<T>): SettingsPanelResult<T> {
  const {
    panelId,
    initial,
    read: readFn,
    readKey = "",
    write: writeFn,
    supported,
    unsupportedMessage,
    maxRetries = 3,
  } = options;

  const t = useTranslations("panelCommit");
  const getSelectedProtocol = useDroneManager((s) => s.getSelectedProtocol);
  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);

  // The ref is the same value for code that runs between renders: a read that
  // lands, or a save that starts, right after an edit.
  const [held, setHeld] = useState<Held<T>>({ values: initial, saved: initial, touched: false });
  const heldRef = useRef(held);
  const hold = useCallback((next: Held<T>) => {
    heldRef.current = next;
    setHeld(next);
  }, []);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const { isArmed, lockMessage } = useArmedLock();
  // Bumped on a drone switch and on unmount: a read or write that settles
  // afterwards belongs to a drone this panel no longer shows.
  const sessionRef = useRef(0);
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });
  // A save changed the vehicle and it has not been read since.
  const unreadRef = useRef(false);
  const writing = useRef<Promise<PanelSaveResult> | null>(null);

  useEffect(() => () => {
    sessionRef.current += 1;
  }, []);

  // Values read from one drone must never be written to another: a switch
  // returns the panel to its unread state.
  const seenDroneRef = useRef(selectedDroneId);
  useEffect(() => {
    if (seenDroneRef.current === selectedDroneId) return;
    seenDroneRef.current = selectedDroneId;
    sessionRef.current += 1;
    unreadRef.current = false;
    const { initial: unread } = optionsRef.current;
    hold({ values: unread, saved: unread, touched: false });
    setHasLoaded(false);
    setError(null);
    setRefused(false);
    setLoading(false);
  }, [selectedDroneId, hold]);

  const setValues = useCallback((next: T | ((prev: T) => T)) => {
    const { values, saved } = heldRef.current;
    hold({ values: typeof next === "function" ? (next as (p: T) => T)(values) : next, saved, touched: true });
  }, [hold]);

  const readOnce = useCallback(async (protocol: DroneProtocol) => {
    const session = sessionRef.current;
    setLoading(true);
    setError(null);
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const fresh = await readFn(protocol);
        if (session !== sessionRef.current) return;
        const { values, saved, touched } = heldRef.current;
        const edited = touched && (optionsRef.current.countChanges?.(values, saved) ?? 1) > 0;
        const merged = edited ? optionsRef.current.merge?.(values, saved, fresh) ?? values : fresh;
        hold({ values: merged, saved: fresh, touched: edited });
        unreadRef.current = false;
        setHasLoaded(true);
        setRefused(false);
        setLoading(false);
        return;
      } catch (err) {
        lastErr = err;
        // It answered, and will answer the same again.
        if (isMspRefusal(err)) break;
        if (attempt < maxRetries - 1) {
          const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
          await new Promise((r) => setTimeout(r, delay));
        }
      }
      if (session !== sessionRef.current) return;
    }
    if (session !== sessionRef.current) return;
    setError(lastErr instanceof Error ? lastErr.message : String(lastErr));
    setRefused(isMspRefusal(lastErr));
    setLoading(false);
  }, [readFn, maxRetries, hold]);

  const read = useCallback(async () => {
    const protocol = getSelectedProtocol();
    if (!protocol) { setError(t("notConnected")); return; }
    if (!supported(protocol)) { setError(unsupportedMessage); return; }
    const session = sessionRef.current;
    await withLinkLock(protocol, () => readOnce(protocol), () => session === sessionRef.current);
  }, [getSelectedProtocol, supported, unsupportedMessage, readOnce, t]);

  // Read when the page opens, again for another drone, and when it asks for
  // something else. Declared after the reset above, so a switch clears the old
  // values first.
  const readRef = useRef(read);
  useEffect(() => { readRef.current = read; });
  useEffect(() => {
    if (connected) void readRef.current();
  }, [connected, selectedDroneId, readKey]);

  const save = useCallback(async (): Promise<PanelSaveResult> => {
    const fail = (message: string): PanelSaveResult => {
      setError(message);
      return { ok: false, message };
    };
    const protocol = getSelectedProtocol();
    if (!protocol || selectedDroneId === null) return fail(t("notConnected"));
    if (!supported(protocol)) return fail(unsupportedMessage);

    const { values, saved } = heldRef.current;
    const { problem, confirm, changedNames } = optionsRef.current;
    const reason = problem?.(values, saved);
    if (reason) return fail(reason);

    // The panel may move to another drone while a question is open: these
    // values were read from the previous one.
    const session = sessionRef.current;
    const isCurrent = () => session === sessionRef.current;
    if (await confirm?.(values, saved) === false || !isCurrent()) return { ok: false };
    const names = changedNames?.(values, saved) ?? [panelId];
    if (!(await confirmArmedParamWrite(selectedDroneId, panelId, names)) || !isCurrent()) return { ok: false };

    setLoading(true);
    setError(null);
    let failure: string | null = null;
    let unchanged = false;
    try {
      await writeFn(protocol, values, saved);
      // Named-setting and MSP2 config writes only change the FC's RAM; the
      // EEPROM write is what makes them survive a power cycle, so the panel
      // stays dirty until it succeeds.
      const stored = await protocol.commitParamsToFlash();
      if (!stored.success) failure = t("memoryOnlyReason", { reason: stored.message });
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
      unchanged = err instanceof NothingWrittenError;
      useParamSafetyStore.getState().noteSaveRefused();
    }
    if (!isCurrent()) return failure === null ? { ok: true } : { ok: false, message: failure };

    if (failure === null) {
      // An edit made while the write was in flight was not written.
      const now = heldRef.current;
      hold({ values: now.values, saved: values, touched: now.values !== values });
    }
    if (unchanged) {
      setLoading(false);
      return fail(failure!);
    }
    // Read back either way: what the board kept, or what a save that failed
    // part-way already changed, so Discard never shows a value it lost.
    unreadRef.current = true;
    await withLinkLock(protocol, () => readOnce(protocol), isCurrent);
    return failure === null ? { ok: true } : fail(failure);
  }, [getSelectedProtocol, selectedDroneId, supported, unsupportedMessage, writeFn, panelId, hold, readOnce, t]);

  /** A second press while a save writes joins it. */
  const write = useCallback((): Promise<PanelSaveResult> => {
    if (writing.current) return writing.current;
    setSaving(true);
    const run = save().finally(() => {
      writing.current = null;
      setSaving(false);
    });
    writing.current = run;
    return run;
  }, [save]);

  const discard = useCallback(() => {
    if (writing.current) return;
    const { saved } = heldRef.current;
    hold({ values: saved, saved, touched: false });
    // The read after a failed save failed too, so `saved` may be out of date.
    if (unreadRef.current) void read();
  }, [hold, read]);

  const { values, saved, touched } = held;
  const changes = !touched ? 0 : options.countChanges?.(values, saved) ?? 1;
  useUnsavedGuard({ panelId, count: changes, saving, save: write, discard });

  return {
    values, setValues, loading, saving, error, absent: refused && !hasLoaded, hasLoaded, dirty: changes > 0, saved, discard,
    connected, isArmed, lockMessage, read, write,
  };
}
