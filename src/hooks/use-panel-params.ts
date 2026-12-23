import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useDroneManager } from "@/stores/drone-manager";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { cachePanelToIDB, getCachedPanelFromIDB } from "@/lib/param-cache-idb";
import { limitsOf } from "@/lib/fc/param-judgement";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import {
  dirtyNames, EMPTY_ARRAY, MAX_UNDO_STACK,
  type PanelParamActions, type PanelParamOptions, type PanelParamState, type PanelValues, type UndoEntry,
} from "./use-panel-params-types";
import { readPanelParams } from "./read-panel-params";
import { usePanelParamWrites } from "./use-panel-param-writes";

const NO_VALUES: PanelValues = { params: new Map(), originals: new Map() };

export function usePanelParams({
  paramNames, optionalParams = EMPTY_ARRAY, olderNames, panelId, checks,
}: PanelParamOptions): PanelParamState & PanelParamActions {
  const t = useTranslations("panelCommit");
  const metadata = useParamMetadataMap();
  const optionalSet = useMemo(() => new Set(optionalParams), [optionalParams]);
  // Every name the panel renders is read: required names first, then any
  // optional-only name. `optionalParams` only decides whether a failed read
  // blocks the panel, never whether the read happens.
  const loadNames = useMemo(() => {
    const required = new Set(paramNames);
    return [...paramNames, ...optionalParams.filter((n) => !required.has(n))];
  }, [paramNames, optionalParams]);

  // What is edited is whatever differs from the vehicle's value, so no path (a
  // save, an undo, a read) can leave a mark that says otherwise. The ref is the
  // same value for code that runs between renders.
  const [values, setValues] = useState(NO_VALUES);
  const valuesRef = useRef(NO_VALUES);
  const update = useCallback((change: (now: PanelValues) => PanelValues) => {
    valuesRef.current = change(valuesRef.current);
    setValues(valuesRef.current);
  }, []);
  const dirtyParams = useMemo(() => dirtyNames(values), [values]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const undoStack = useRef<UndoEntry[]>([]);
  // Bumped by every load, by a param-set change and by a drone switch. A load
  // that settles after a newer one started (or after the drone changed) must
  // not write its values, originals or cache entry: they describe what the
  // panel asked of another drone or another parameter set.
  const loadGenRef = useRef(0);
  const loadParamsRef = useRef<(fresh: boolean) => Promise<void>>(async () => {});
  // Names written since the running load began; its answers may predate them.
  const writtenDuringLoad = useRef(new Set<string>());

  const getProtocol = useDroneManager((s) => s.getSelectedProtocol);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const cachePanel = usePanelCacheStore((s) => s.cachePanel);

  const onWritten = useCallback((names: Iterable<string>) => { for (const name of names) writtenDuringLoad.current.add(name); }, []);
  /** Storage types from this page's own reads, for a vehicle whose list is not in. */
  const typesRef = useRef(new Map<string, number>());
  const limits = useCallback((name: string) => {
    const protocol = getProtocol();
    // A panel may use the generic name; the documentation goes by the vehicle's own.
    const known = limitsOf(protocol, metadata, protocol?.getFirmwareHandler?.()?.mapParameterName(name) ?? name);
    return { ...known, type: known.type ?? typesRef.current.get(name) };
  }, [getProtocol, metadata]);
  const reread = useCallback((): Promise<void> => loadParamsRef.current(false), []);
  const {
    saving, isSaving, saveError, setSaveError, lastSaveError, lastSaveReport, asked, forgetAsked, saveAllToRam, commitToFlash,
  } = usePanelParamWrites({
    panelId, droneId: selectedDroneId, limits, checks, values: valuesRef, update, onWritten, reread,
  });

  /** `fresh` asks the vehicle itself; otherwise a value the protocol heard
   *  recently is good enough to paint the page. Edits stay staged either way. */
  const loadParams = useCallback(async (fresh: boolean) => {
    const protocol = getProtocol();
    if (!protocol || !protocol.isConnected) {
      setError(t("notConnected"));
      return;
    }

    const gen = ++loadGenRef.current;
    const stale = () => gen !== loadGenRef.current;
    writtenDuringLoad.current = new Set();
    setLoading(true);
    setError(null);
    setSaveError(null);

    /** `now` with the values read so far, over what is already shown (cached values, edits). */
    const land = (now: PanelValues, read: ReadonlyMap<string, number>): PanelValues => {
      const dirty = dirtyNames(now);
      const params = new Map(now.params);
      const originals = new Map(now.originals);
      for (const [name, value] of read) {
        if (writtenDuringLoad.current.has(name)) continue;
        originals.set(name, value);
        if (!dirty.has(name)) params.set(name, value);
      }
      return { params, originals };
    };

    try {
      const read = await readPanelParams(protocol, loadNames, {
        fresh,
        olderNames,
        isStale: stale,
        onBatch: (sofar) => update((now) => land(now, sofar)),
      });
      if (!read) return;
      const { loaded, types, failed } = read;
      for (const [name, type] of types) typesRef.current.set(name, type);

      // What did not answer this time is not shown as if it had; an edit stays.
      update((now) => {
        const next = land(now, loaded);
        const dirty = dirtyNames(next);
        const keep = ([name]: [string, number]) => loaded.has(name) || dirty.has(name);
        return { params: new Map([...next.params].filter(keep)), originals: new Map([...next.originals].filter(keep)) };
      });
      undoStack.current = [];

      const criticalFailed = failed.filter((f) => !optionalSet.has(f));
      if (criticalFailed.length > 0) setError(t("failedToLoad", { names: criticalFailed.join(", ") }));
      else setHasLoaded(true);

      const held = new Map(valuesRef.current.originals);
      cachePanel(panelId, held, held);
      if (selectedDroneId) cachePanelToIDB(selectedDroneId, panelId, held).catch(() => {});
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [getProtocol, selectedDroneId, loadNames, olderNames, optionalSet, panelId, cachePanel, setSaveError, t, update]);

  useEffect(() => { loadParamsRef.current = loadParams; });

  useEffect(() => {
    const show = (held: ReadonlyMap<string, number>) => {
      update(() => ({ params: held, originals: held }));
      setHasLoaded(true);
    };
    const cached = usePanelCacheStore.getState().getCachedPanel(panelId);
    if (cached) {
      show(new Map(cached.originalValues));
      return;
    }
    if (getProtocol()?.isConnected || !selectedDroneId) return;
    const gen = loadGenRef.current;
    getCachedPanelFromIDB(selectedDroneId, panelId).then((idbData) => {
      // A load or a drone switch since then owns the panel now.
      if (idbData && gen === loadGenRef.current) show(new Map(Object.entries(idbData.params)));
    }).catch(() => {});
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
    void loadParamsRef.current(false);
    return () => { loadGenRef.current += 1; };
  }, [paramSetKey]);

  // Belt and braces for per-drone isolation.
  //
  // `NodeDetailPanel` keys its surfaces on the node id, so a drone switch
  // normally remounts this hook. This reset covers every OTHER mount site: a
  // panel hosted outside that panel, or a surface that memoises across the key.
  // A carried-over edit would show drone A's numbers as drone B's.
  const seenDroneRef = useRef(selectedDroneId);
  useEffect(() => {
    if (seenDroneRef.current === selectedDroneId) return;
    seenDroneRef.current = selectedDroneId;
    // Whatever the previous drone's load was still fetching is now stale.
    loadGenRef.current += 1;
    update(() => NO_VALUES);
    setHasLoaded(false);
    setLoading(false);
    setError(null);
    undoStack.current = [];
    typesRef.current = new Map();
    setSaveError(null);
    forgetAsked();
    void loadParamsRef.current(false);
  }, [selectedDroneId, setSaveError, forgetAsked, update]);

  const refresh = useCallback(() => {
    forgetAsked();
    return loadParamsRef.current(true);
  }, [forgetAsked]);

  const setLocalValue = useCallback((name: string, value: number) => {
    if (!Number.isFinite(value)) return;
    setSaveError(null);
    forgetAsked(name);
    update((now) => {
      const previousValue = now.params.get(name);
      if (previousValue !== undefined) {
        undoStack.current.push({ name, previousValue });
        if (undoStack.current.length > MAX_UNDO_STACK) undoStack.current.shift();
      }
      // Typing the vehicle's value back stages nothing, its digits included.
      const original = now.originals.get(name);
      const next = original !== undefined && sameParamValue(original, value) ? original : value;
      return { ...now, params: new Map(now.params).set(name, next) };
    });
  }, [setSaveError, forgetAsked, update]);

  const revertAll = useCallback(() => {
    // The save has these values in hand; dropping them here would not stop it.
    if (isSaving()) return;
    update(({ originals }) => ({ params: originals, originals }));
    setSaveError(null);
    undoStack.current = [];
  }, [isSaving, setSaveError, update]);

  const undo = useCallback(() => {
    const entry = undoStack.current.pop();
    if (entry) update((now) => ({ ...now, params: new Map(now.params).set(entry.name, entry.previousValue) }));
  }, [update]);

  const registerActions = useFcPanelActionsStore((s) => s.register);
  const unregisterActions = useFcPanelActionsStore((s) => s.unregister);

  useEffect(() => {
    const wrappedSave = async () => {
      // Counted before the write: `saveAllToRam` resolves `true` with nothing
      // staged, so the shortcut layer needs the count to tell "saved" from
      // "there was nothing to save".
      const attempted = dirtyNames(valuesRef.current).size;
      const ok = await saveAllToRam();
      return ok ? { attempted, ok } : { attempted, ok, message: lastSaveError() ?? undefined };
    };
    registerActions(wrappedSave, refresh);
    return () => unregisterActions(wrappedSave);
  }, [registerActions, unregisterActions, saveAllToRam, lastSaveError, refresh]);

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

  const loadedValue = useCallback((name: string) => valuesRef.current.originals.get(name), []);
  const { originals } = values;
  const settledAt = useCallback((name: string) => {
    const wanted = asked.get(name);
    const held = originals.get(name);
    return wanted === undefined || held === undefined || sameParamValue(wanted, held) ? undefined : { asked: wanted, held };
  }, [asked, originals]);

  useUnsavedGuard({
    panelId,
    count: dirtyParams.size,
    saving,
    save: async () => {
      const ok = await saveAllToRam();
      return { ok, message: ok ? undefined : lastSaveError() ?? undefined };
    },
    discard: revertAll,
  });

  return {
    params: values.params, loading, error: saveError ?? error, dirtyParams, saving, hasLoaded,
    loadedValue, settledAt, limits, lastSaveError, lastSaveReport, refresh, setLocalValue, saveAllToRam, commitToFlash, revertAll, undo,
  };
}
