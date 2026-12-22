import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useDroneManager } from "@/stores/drone-manager";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { confirmArmedParamWrite, writeParamToFc } from "@/lib/fc/param-write";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import { useDroneStore } from "@/stores/drone-store";
import { isFrameGeometryParam } from "@/components/fc/shared/frame-geometry-params";
import { cachePanelToIDB, getCachedPanelFromIDB } from "@/lib/param-cache-idb";
import type { PanelParamOptions, PanelParamState, PanelParamActions, UndoEntry } from "./use-panel-params-types";
import type { FlashCommitOutcome } from "./use-flash-commit-toast";
import { MAX_UNDO_STACK, RETRY_DELAYS, DEFAULT_BATCH_SIZE, EMPTY_ARRAY } from "./use-panel-params-types";

export type { PanelParamOptions, PanelParamState, PanelParamActions, PanelParamEvent } from "./use-panel-params-types";

export function usePanelParams(
  options: PanelParamOptions,
): PanelParamState & PanelParamActions {
  const { paramNames, optionalParams = EMPTY_ARRAY, panelId, autoLoad = true, maxRetries = 3, batchSize = DEFAULT_BATCH_SIZE, onEvent } = options;
  const metadata = useParamMetadataMap();
  const optionalSet = useMemo(() => new Set(optionalParams), [optionalParams]);
  // Every name the panel renders is read: required names first, then any
  // optional-only name. `optionalParams` only decides whether a failed read
  // blocks the panel, never whether the read happens.
  const loadNames = useMemo(() => {
    const required = new Set(paramNames);
    return [...paramNames, ...optionalParams.filter((n) => !required.has(n))];
  }, [paramNames, optionalParams]);

  const [params, setParams] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveErrorState] = useState<string | null>(null);
  const saveErrorRef = useRef<string | null>(null);
  const setSaveError = useCallback((message: string | null) => {
    saveErrorRef.current = message;
    setSaveErrorState(message);
  }, []);
  const [dirtyParams, setDirtyParams] = useState<Set<string>>(new Set());
  const [hasRamWrites, setHasRamWrites] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [missingOptional, setMissingOptional] = useState<Set<string>>(new Set());
  const [idbCacheTimestamp, setIdbCacheTimestamp] = useState<number | null>(null);

  const originalValues = useRef<Map<string, number>>(new Map());
  const undoStack = useRef<UndoEntry[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  // Bumped by every load, by a param-set change and by a drone switch. A load
  // that settles after a newer one started (or after the drone changed) must
  // not write its values, originals or cache entry: they describe what the
  // panel asked of another drone or another parameter set.
  const loadGenRef = useRef(0);
  // Names edited since the running load started. Those edits outlive it: a
  // page that is still refreshing from its cache must not drop what the
  // operator has just typed.
  const editedDuringLoad = useRef<Set<string>>(new Set());
  const dirtyRef = useRef(dirtyParams);
  useEffect(() => { dirtyRef.current = dirtyParams; });

  const getProtocol = useDroneManager((s) => s.getSelectedProtocol);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const commitFlashStore = useParamSafetyStore((s) => s.commitFlash);
  const markPanelLoaded = useParamSafetyStore((s) => s.markPanelLoaded);
  const cachePanel = usePanelCacheStore((s) => s.cachePanel);
  const getCachedPanel = usePanelCacheStore((s) => s.getCachedPanel);

  /** `fresh` asks the vehicle itself; otherwise a value the protocol heard
   *  recently is good enough to paint the page. */
  const loadParams = useCallback(async (fresh: boolean) => {
    const protocol = getProtocol();
    if (!protocol || !protocol.isConnected) {
      const msg = "Not connected to flight controller";
      setError(msg);
      onEvent?.({ type: "error", message: msg });
      return;
    }

    const gen = ++loadGenRef.current;
    const stale = () => gen !== loadGenRef.current;
    // The Refresh button starts from the vehicle's values; any other load (the
    // page opened, a section added its parameters) keeps what is staged.
    editedDuringLoad.current = new Set(fresh ? [] : dirtyRef.current);
    setLoading(true);
    setError(null);
    setSaveError(null);
    setLoadProgress({ loaded: 0, total: loadNames.length });
    onEvent?.({ type: "info", message: `Loading ${loadNames.length} parameters...` });

    const loaded = new Map<string, number>();
    const failed: string[] = [];
    let completedCount = 0;

    const fetchOne = async (name: string): Promise<void> => {
      if (stale()) return;
      onEvent?.({ type: "read", message: `Reading ${name}...` });
      let success = false;
      for (let attempt = 0; attempt < maxRetries && !success; attempt++) {
        if (stale()) return;
        try {
          const result = fresh
            ? await protocol.getParameter(name, { fresh: true })
            : await protocol.getParameter(name);
          loaded.set(name, result.value);
          success = true;
          onEvent?.({ type: "read", message: `${name} = ${result.value}` });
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
      if (!success) {
        failed.push(name);
        onEvent?.({ type: "error", message: `Failed to read ${name} after ${maxRetries} retries` });
      }
    };

    try {
      for (let i = 0; i < loadNames.length; i += batchSize) {
        if (stale()) return;
        const batch = loadNames.slice(i, i + batchSize);
        await Promise.allSettled(batch.map((name) => fetchOne(name)));
        completedCount = Math.min(i + batchSize, loadNames.length);
        if (stale()) return;
        // Over what is already shown (cached values, edits), never instead of it.
        setParams((prev) => {
          const next = new Map(prev);
          for (const [name, value] of loaded) {
            if (!editedDuringLoad.current.has(name)) next.set(name, value);
          }
          return next;
        });
        setLoadProgress({ loaded: completedCount, total: loadNames.length });
      }

      if (stale()) return;

      const originals = new Map(loaded);
      for (const name of editedDuringLoad.current) {
        const before = originalValues.current.get(name);
        if (!originals.has(name) && before !== undefined) originals.set(name, before);
      }
      originalValues.current = originals;
      undoStack.current = [];
      setUndoCount(0);
      const kept = editedDuringLoad.current;
      setParams((prev) => {
        const next = new Map(loaded);
        for (const name of kept) {
          const value = prev.get(name);
          if (value !== undefined) next.set(name, value);
        }
        return next;
      });
      setDirtyParams((prev) => new Set([...prev].filter((name) => kept.has(name))));
      setLoadProgress(null);

      setMissingOptional(new Set(failed.filter((f) => optionalSet.has(f))));
      if (failed.length > 0) {
        const criticalFailed = failed.filter((f) => !optionalSet.has(f));
        if (criticalFailed.length > 0) {
          setError(`Failed to load: ${criticalFailed.join(", ")}`);
        } else {
          setHasLoaded(true);
        }
      } else {
        setHasLoaded(true);
      }

      markPanelLoaded(panelId);
      cachePanel(panelId, new Map(loaded), new Map(loaded));
      if (selectedDroneId) {
        cachePanelToIDB(selectedDroneId, panelId, loaded).catch(() => {});
      }
      setIdbCacheTimestamp(null);
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [getProtocol, selectedDroneId, loadNames, optionalSet, panelId, maxRetries, batchSize, markPanelLoaded, cachePanel, onEvent, setSaveError]);

  const loadParamsRef = useRef(loadParams);
  loadParamsRef.current = loadParams;

  useEffect(() => {
    const cached = getCachedPanel(panelId);
    if (cached) {
      setParams(new Map(cached.params));
      originalValues.current = new Map(cached.originalValues);
      setHasLoaded(true);
      setDirtyParams(new Set());
      setHasRamWrites(false);
      markPanelLoaded(panelId);
    } else {
      const protocol = getProtocol();
      const isDisconnected = !protocol || !protocol.isConnected;
      if (isDisconnected && selectedDroneId) {
        const gen = loadGenRef.current;
        getCachedPanelFromIDB(selectedDroneId, panelId).then((idbData) => {
          // A load or a drone switch since then owns the panel now.
          if (idbData && gen === loadGenRef.current) {
            const paramMap = new Map(Object.entries(idbData.params).map(([k, v]) => [k, v]));
            setParams(paramMap);
            originalValues.current = new Map(paramMap);
            setHasLoaded(true);
            setDirtyParams(new Set());
            setHasRamWrites(false);
            setIdbCacheTimestamp(idbData.timestamp);
          }
        }).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The first paint comes from the cache above; the read below replaces it.
  // Auto-load on mount AND whenever the requested parameter set changes.
  //
  // `paramNames` used to be absent from this dep array while `loadParams`
  // itself depends on it, so switching the Copter/Plane/Rover tab or opening
  // the Filters group swapped the param set with NO reload: every
  // newly-requested gain rendered as a live slider at 0, and one drag marked it
  // dirty so Save overwrote the tuned value on the vehicle. Same failure in
  // `StreamRatesPanel` on channel switch, where 0 disables a telemetry group.
  //
  // The dep is the set's CONTENT, not the array identity: a caller that builds
  // `paramNames` inline would otherwise reload on every render and hammer the
  // flight controller with PARAM_REQUEST_READ.
  const paramSetKey = loadNames.join("\u0000");
  useEffect(() => {
    if (autoLoad) void loadParamsRef.current(false);
    return () => { loadGenRef.current += 1; };
  }, [autoLoad, paramSetKey]);

  // Belt and braces for per-drone isolation.
  //
  // `NodeDetailPanel` keys its surfaces on the node id, so a drone switch
  // normally remounts this hook. This reset covers every OTHER mount site —
  // a panel hosted outside that panel, a surface that memoises across the
  // key — because the consequence is not cosmetic: `saveToRam` resolves
  // `getProtocol()` live, so a carried-over dirty edit writes drone A's
  // numbers into drone B.
  const seenDroneRef = useRef(selectedDroneId);
  useEffect(() => {
    if (seenDroneRef.current === selectedDroneId) return;
    seenDroneRef.current = selectedDroneId;
    // Whatever the previous drone's load was still fetching is now stale.
    loadGenRef.current += 1;
    setParams(new Map());
    originalValues.current = new Map();
    setDirtyParams(new Set());
    // The load below keeps staged edits; the previous drone's must not be among them.
    dirtyRef.current = new Set();
    setHasRamWrites(false);
    setHasLoaded(false);
    setLoading(false);
    setLoadProgress(null);
    setMissingOptional(new Set());
    setError(null);
    undoStack.current = [];
    setUndoCount(0);
    setIdbCacheTimestamp(null);
    setSaveError(null);
    if (autoLoad) void loadParamsRef.current(false);
  }, [selectedDroneId, autoLoad, setSaveError]);

  const refresh = useCallback(() => loadParams(true), [loadParams]);

  const setLocalValue = useCallback((name: string, value: number) => {
    if (!Number.isFinite(value)) return;
    setSaveError(null);
    editedDuringLoad.current.add(name);
    setParams((prev) => {
      const previousValue = prev.get(name);
      if (previousValue !== undefined) {
        const stack = undoStack.current;
        stack.push({ name, previousValue });
        if (stack.length > MAX_UNDO_STACK) stack.shift();
        setUndoCount(stack.length);
      }
      const next = new Map(prev);
      next.set(name, value);
      return next;
    });
    // Setting a value back to what the vehicle holds is no change at all.
    const unchanged = originalValues.current.get(name) === value;
    setDirtyParams((prev) => {
      if (prev.has(name) !== unchanged) return prev;
      const next = new Set(prev);
      if (unchanged) next.delete(name);
      else next.add(name);
      return next;
    });
  }, [setSaveError]);

  /** The parameter's metadata; panels use canonical names, metadata the vehicle's own. */
  const metaFor = useCallback((name: string) => {
    const native = getProtocol()?.getFirmwareHandler?.()?.mapParameterName(name) ?? name;
    return metadata.get(native) ?? metadata.get(name);
  }, [getProtocol, metadata]);

  const saveToRam = useCallback(async (name: string, value: number): Promise<boolean> => {
    const protocol = getProtocol();
    if (!protocol || !protocol.isConnected) {
      const message = `Cannot save ${name}: not connected`;
      setSaveError(message);
      onEvent?.({ type: "error", message });
      return false;
    }
    const meta = metaFor(name);
    const refusal = describeRefusal(name, value, meta);
    if (refusal) {
      setSaveError(`Not saved: ${refusal}`);
      onEvent?.({ type: "error", message: `Not saved: ${refusal}` });
      return false;
    }
    try {
      onEvent?.({ type: "write", message: `Saving ${name} = ${value} to RAM...` });
      const result = await writeParamToFc({
        writer: protocol,
        name,
        value,
        oldValue: originalValues.current.get(name),
        panelId,
        rebootRequired: meta?.rebootRequired,
      });
      if (result.success) {
        setDirtyParams((prev) => { const next = new Set(prev); next.delete(name); return next; });
        originalValues.current.set(name, value);
        setHasRamWrites(true);
        // The write dropped every cached copy of this parameter; put this
        // page's own back, so returning here shows what was saved.
        if (getProtocol() === protocol) {
          cachePanel(panelId, originalValues.current, originalValues.current);
          if (selectedDroneId) {
            cachePanelToIDB(selectedDroneId, panelId, originalValues.current).catch(() => {});
          }
        }
        onEvent?.({ type: "write", message: `Saved ${name} = ${value} to RAM` });
        return true;
      }
      setSaveError(`Not saved: ${name}: ${result.message}`);
      onEvent?.({ type: "error", message: `Failed to save ${name}` });
      return false;
    } catch (err) {
      setSaveError(`Not saved: ${name}: ${err instanceof Error ? err.message : String(err)}`);
      onEvent?.({ type: "error", message: `Error saving ${name}` });
      return false;
    }
  }, [getProtocol, panelId, selectedDroneId, cachePanel, metaFor, onEvent, setSaveError]);

  const saveAllToRam = useCallback(async (): Promise<boolean> => {
    setSaveError(null);
    const refuse = (message: string, type: "error" | "info" = "error"): false => {
      setSaveError(message);
      onEvent?.({ type, message });
      return false;
    };
    // Frame and actuator geometry is hard-blocked while the vehicle may be
    // armed: an edit staged before arming is refused, not merely confirmed.
    // Checked again after the confirm, since the vehicle can arm meanwhile.
    const refuseGeometry = (): boolean => {
      const { armState, connectionState } = useDroneStore.getState();
      if (connectionState === "disconnected" || armState === "disarmed") return false;
      const blocked = Array.from(dirtyParams).filter(isFrameGeometryParam);
      if (blocked.length === 0) return false;
      refuse(`Frame geometry not written while the vehicle may be armed: ${blocked.join(", ")}`);
      return true;
    };
    if (refuseGeometry()) return false;

    // A value outside its parameter's range blocks the whole save, by the
    // button or by Ctrl+S, so nothing in the batch is written.
    const refusals = Array.from(dirtyParams).flatMap((n) => {
      const v = params.get(n);
      const reason = v === undefined ? null : describeRefusal(n, v, metaFor(n));
      return reason ? [reason] : [];
    });
    if (refusals.length > 0) return refuse(`Not saved: ${refusals.join("; ")}`);

    // Armed-write guard, shared with the raw Parameters grid so both surfaces
    // ask the same question in the same words, about the drone this panel
    // writes to.
    if (!selectedDroneId) return refuse("Cannot save: not connected");
    const confirmed = await confirmArmedParamWrite(
      selectedDroneId,
      panelId,
      Array.from(dirtyParams),
    );
    if (!confirmed) return refuse("Save cancelled: the vehicle is armed", "info");
    if (refuseGeometry()) return false;

    let allOk = true;
    for (const name of dirtyParams) {
      const value = params.get(name);
      if (value !== undefined) { const ok = await saveToRam(name, value); if (!ok) allOk = false; }
    }
    return allOk;
  }, [dirtyParams, params, saveToRam, metaFor, panelId, selectedDroneId, onEvent, setSaveError]);

  const commitToFlash = useCallback(async (): Promise<FlashCommitOutcome> => {
    const protocol = getProtocol();
    if (!protocol || !protocol.isConnected) {
      onEvent?.({ type: "error", message: "Cannot write to flash: not connected" });
      return { sent: false, acknowledged: false };
    }
    try {
      onEvent?.({ type: "flash", message: "Sending flash commit..." });
      const result = await protocol.commitParamsToFlash();
      if (result.success) {
        // The command is deliberately fire-and-forget, so a `success` here
        // means "reached the wire", not "the vehicle stored it". Saying
        // "written to flash" for an unacknowledged write trains an operator to
        // trust a claim nothing verified; the distinction is carried out to the
        // caller rather than collapsed into a boolean here.
        const acknowledged = result.acknowledged !== false;
        commitFlashStore(true);
        setHasRamWrites(false);
        useDiagnosticsStore.getState().logEvent("flash_commit", "Flash commit");
        onEvent?.({
          type: "flash",
          message: acknowledged
            ? "Written to flash"
            : "Flash commit sent (unacknowledged)",
        });
        return { sent: true, acknowledged };
      }
      onEvent?.({ type: "error", message: "Failed to send flash commit" });
      return { sent: false, acknowledged: false };
    } catch (err) {
      console.error(`[${panelId}] commitParamsToFlash error:`, err);
      onEvent?.({ type: "error", message: "Error sending flash commit" });
      return { sent: false, acknowledged: false };
    }
  }, [getProtocol, commitFlashStore, panelId, onEvent]);

  const revert = useCallback((name: string) => {
    const original = originalValues.current.get(name);
    if (original !== undefined) {
      setParams((prev) => { const next = new Map(prev); next.set(name, original); return next; });
      setDirtyParams((prev) => { const next = new Set(prev); next.delete(name); return next; });
    }
  }, []);

  const revertAll = useCallback(() => {
    setParams(new Map(originalValues.current));
    setDirtyParams(new Set());
    editedDuringLoad.current = new Set();
    setSaveError(null);
    undoStack.current = [];
    setUndoCount(0);
  }, [setSaveError]);

  const undo = useCallback(() => {
    const stack = undoStack.current;
    const entry = stack.pop();
    if (!entry) return;
    setUndoCount(stack.length);
    setParams((prev) => { const next = new Map(prev); next.set(entry.name, entry.previousValue); return next; });
    const original = originalValues.current.get(entry.name);
    if (original !== undefined && original === entry.previousValue) {
      setDirtyParams((prev) => { const next = new Set(prev); next.delete(entry.name); return next; });
    }
  }, []);

  const registerActions = useFcPanelActionsStore((s) => s.register);
  const unregisterActions = useFcPanelActionsStore((s) => s.unregister);

  useEffect(() => {
    const wrappedSave = async () => {
      // Snapshot the count before the write: `saveAllToRam` resolves `true`
      // for an empty dirty set, so the shortcut layer needs the count to tell
      // "saved" from "there was nothing to save".
      const attempted = dirtyParams.size;
      const ok = await saveAllToRam();
      return ok ? { attempted, ok } : { attempted, ok, message: saveErrorRef.current ?? undefined };
    };
    const wrappedRefresh = async () => { await refresh(); };
    registerActions(wrappedSave, wrappedRefresh);
    return () => unregisterActions(wrappedSave);
  }, [registerActions, unregisterActions, saveAllToRam, refresh, dirtyParams]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undo]);

  const isPresent = useCallback((name: string) => params.has(name), [params]);
  const loadedValue = useCallback((name: string) => originalValues.current.get(name), []);
  const lastSaveError = useCallback(() => saveErrorRef.current, []);

  useUnsavedGuard({
    panelId,
    count: dirtyParams.size,
    save: async () => {
      const ok = await saveAllToRam();
      return { ok, message: ok ? undefined : saveErrorRef.current ?? undefined };
    },
    discard: revertAll,
  });

  return {
    params, loading, error: saveError ?? error, dirtyParams, hasRamWrites, loadProgress, hasLoaded,
    missingOptional, undoCount, idbCacheTimestamp,
    isPresent, loadedValue, lastSaveError, refresh, setLocalValue, saveToRam, saveAllToRam, commitToFlash,
    revert, revertAll, undo,
  };
}
