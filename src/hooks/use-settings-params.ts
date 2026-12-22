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
 * @module hooks/use-settings-params
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { useArmedConfirmStore } from "@/stores/armed-confirm-store";
import { RETRY_DELAYS } from "@/hooks/use-panel-params-types";
import { withLinkLock } from "@/lib/protocol/link-lock";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";

export interface SettingsPanelOptions<T> {
  /** Stable panel id, used as the armed-confirm dialog context. */
  panelId: string;
  /** Values shown before the first successful read. */
  initial: T;
  /** Read the current values from the FC through the `DroneProtocol` contract. */
  read: (protocol: DroneProtocol) => Promise<T>;
  /** Write the current values to the FC through the `DroneProtocol` contract. */
  write: (protocol: DroneProtocol, values: T, saved: T) => Promise<void>;
  /** Whether the connected firmware exposes the capability this panel needs. */
  supported: (protocol: DroneProtocol) => boolean;
  /** Error shown when the firmware lacks the capability. */
  unsupportedMessage: string;
  /** How many edits `values` holds over `saved`. Without it any edit counts
   *  as one, even one that was typed back. */
  countChanges?: (values: T, saved: T) => number;
  /** Read attempts per `read()` call (default 3). */
  maxRetries?: number;
}

export interface SettingsPanelResult<T> {
  /** Current (possibly edited) values. */
  values: T;
  /** Replace values (or map from the previous) and mark the panel dirty. */
  setValues: (next: T | ((prev: T) => T)) => void;
  loading: boolean;
  error: string | null;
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
  /** Read values from the FC, retrying transient failures. */
  read: () => Promise<void>;
  /** Write the current values to the FC and save them to EEPROM (armed-write confirm gated). */
  write: () => Promise<PanelSaveResult>;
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
    write: writeFn,
    supported,
    unsupportedMessage,
    countChanges,
    maxRetries = 3,
  } = options;

  const getSelectedProtocol = useDroneManager((s) => s.getSelectedProtocol);
  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);

  const [values, setValuesState] = useState<T>(initial);
  const [saved, setSaved] = useState<T>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);

  const { isArmed, lockMessage } = useArmedLock();
  // Bumped on a drone switch and on unmount: a read or write that settles
  // afterwards belongs to a drone this panel no longer shows.
  const sessionRef = useRef(0);
  // Bumped on every local edit, so a write only marks the panel clean when
  // nothing was edited while it was in flight.
  const editRef = useRef(0);
  const initialRef = useRef(initial);
  initialRef.current = initial;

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
    setValuesState(initialRef.current);
    setSaved(initialRef.current);
    setHasLoaded(false);
    setDirty(false);
    setError(null);
    setLoading(false);
  }, [selectedDroneId]);

  const setValues = useCallback((next: T | ((prev: T) => T)) => {
    editRef.current += 1;
    setValuesState((prev) => (typeof next === "function" ? (next as (p: T) => T)(prev) : next));
    setDirty(true);
  }, []);

  const readOnce = useCallback(async (protocol: DroneProtocol) => {
    const session = sessionRef.current;
    const edit = editRef.current;
    setLoading(true);
    setError(null);
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const result = await readFn(protocol);
        if (session !== sessionRef.current) return;
        setSaved(result);
        // An edit made while the read was in flight is kept.
        if (editRef.current === edit) {
          setValuesState(result);
          setDirty(false);
        }
        setHasLoaded(true);
        setLoading(false);
        return;
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries - 1) {
          const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
          await new Promise((r) => setTimeout(r, delay));
        }
      }
      if (session !== sessionRef.current) return;
    }
    setError(lastErr instanceof Error ? lastErr.message : String(lastErr));
    setLoading(false);
  }, [readFn, maxRetries]);

  const read = useCallback(async () => {
    const protocol = getSelectedProtocol();
    if (!protocol) { setError("Not connected to flight controller"); return; }
    if (!supported(protocol)) { setError(unsupportedMessage); return; }
    const session = sessionRef.current;
    await withLinkLock(protocol, () => readOnce(protocol), () => session === sessionRef.current);
  }, [getSelectedProtocol, supported, unsupportedMessage, readOnce]);

  // Read when the page opens and again for another drone. Declared after the
  // reset above, so a switch clears the old values first.
  const readRef = useRef(read);
  useEffect(() => { readRef.current = read; });
  useEffect(() => {
    if (connected) void readRef.current();
  }, [connected, selectedDroneId]);

  const write = useCallback(async (): Promise<PanelSaveResult> => {
    const fail = (message: string): PanelSaveResult => {
      setError(message);
      return { ok: false, message };
    };
    const protocol = getSelectedProtocol();
    if (!protocol) return fail("Not connected to flight controller");
    if (!supported(protocol)) return fail(unsupportedMessage);

    const session = sessionRef.current;
    // Armed-write guard : identical flow to usePanelParams.saveAllToRam. The
    // Write button is also disabled while armed, so this is belt-and-suspenders.
    const armState = useDroneStore.getState().armState;
    const connectionState = useDroneStore.getState().connectionState;
    if (armState === "armed" && connectionState !== "disconnected") {
      const confirmed = await useArmedConfirmStore
        .getState()
        .requestConfirm({ panelId, paramNames: [] });
      // The panel moved to another drone while the dialog was open: these
      // values were read from the previous one.
      if (!confirmed || session !== sessionRef.current) return { ok: false };
    }

    const edit = editRef.current;
    setLoading(true);
    setError(null);
    try {
      await writeFn(protocol, values, saved);
      // Named-setting and MSP2 config writes only change the FC's RAM; the
      // EEPROM write is what makes them survive a power cycle, so the panel
      // stays dirty until it succeeds.
      const stored = await protocol.commitParamsToFlash();
      if (session !== sessionRef.current) return { ok: false };
      if (!stored.success) {
        return fail(`Written to the flight controller's RAM but not saved: ${stored.message}`);
      }
      setSaved(values);
      // An edit made while the write was in flight was not written.
      if (editRef.current === edit) setDirty(false);
      return { ok: true };
    } catch (err) {
      if (session !== sessionRef.current) return { ok: false };
      return fail(err instanceof Error ? err.message : String(err));
    } finally {
      if (session === sessionRef.current) setLoading(false);
    }
  }, [getSelectedProtocol, supported, unsupportedMessage, writeFn, values, saved, panelId]);

  const discard = useCallback(() => {
    setValuesState(saved);
    setDirty(false);
  }, [saved]);
  const changes = !dirty ? 0 : countChanges ? countChanges(values, saved) : 1;
  useUnsavedGuard({ panelId, count: changes, save: write, discard });

  return {
    values, setValues, loading, error, hasLoaded, dirty: changes > 0, saved, discard,
    connected, isArmed, lockMessage, read, write,
  };
}
