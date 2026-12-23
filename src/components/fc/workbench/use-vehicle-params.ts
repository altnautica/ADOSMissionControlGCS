"use client";

/**
 * @module fc/workbench/use-vehicle-params
 * @description The connected vehicle as a page sees it: what it is, and the
 * full list of parameters it has with the values last read or written.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { selectSelectedDrone, selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { ensureParamList, getListedNames, getListedParams, isParamListStale, refreshParamList, subscribeParamLists } from "@/stores/param-list-cache";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import type { GateVehicle } from "./vehicle-gate";

/** The selected vehicle for page gates; closed while disconnected. */
export function useGateVehicle(): GateVehicle {
  const { supports, hasFacet, firmwareType } = useFirmwareCapabilities();
  const info = useDroneManager(selectSelectedDrone)?.vehicleInfo;
  const vehicleClass = info?.vehicleClass;
  const vehicleType = info?.vehicleType;
  const names = useListedNames();
  return useMemo(
    () => ({ supports, hasFacet, firmwareType, vehicleClass, vehicleType, hasParam: names ? (name: string) => names.has(name) : undefined }),
    [supports, hasFacet, firmwareType, vehicleClass, vehicleType, names],
  );
}

/** The names in the vehicle's list once something has read it; it asks for nothing. */
function useListedNames(): ReadonlySet<string> | null {
  const protocol = useDroneManager(selectSelectedProtocol);
  return useSyncExternalStore(subscribeParamLists, () => getListedNames(protocol), () => null);
}

export interface VehicleParams {
  /** `failed`: the download did not complete, so what is missing is unknown. */
  status: "loading" | "ready" | "failed";
  /** Values by the vehicle's own names; null until the list is complete. */
  values: ReadonlyMap<string, number> | null;
  /** Their names. It stays the same set when a value changes. */
  names: ReadonlySet<string> | null;
  /** The vehicle may have other parameters by now; `refresh` finds out. */
  stale: boolean;
  /** `refresh` is reading the list. */
  refreshing: boolean;
  /** Ask for the list again after a failure. */
  retry: () => void;
  /** Read the list again when the vehicle may have other parameters by now; done at once when not. */
  refresh: () => Promise<void>;
}

export function useVehicleParams(): VehicleParams {
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const protocol = useDroneManager(selectSelectedProtocol);
  const list = useSyncExternalStore(
    subscribeParamLists,
    () => getListedParams(protocol),
    () => null,
  );
  // The protocol whose download failed; another link starts afresh.
  const [failed, setFailed] = useState<object | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Also when something the vehicle did (a profile switch) made the list void.
  const missing = list === null;
  useEffect(() => {
    if (!missing || !droneId || !protocol?.isConnected) return;
    let current = true;
    void ensureParamList(droneId, protocol).then((complete) => {
      if (current) setFailed(complete ? null : protocol);
    });
    return () => { current = false; };
  }, [droneId, protocol, attempt, missing]);

  const values = useMemo(() => {
    if (!list) return null;
    const byName = new Map<string, number>();
    for (const p of list) if (p.text === undefined) byName.set(p.name, p.value);
    return byName;
  }, [list]);
  const [refreshing, setRefreshing] = useState<object | null>(null);
  const refresh = useCallback(async () => {
    if (!droneId || !protocol?.isConnected || !isParamListStale(protocol)) return;
    setRefreshing(protocol);
    await refreshParamList(droneId, protocol);
    setRefreshing((now) => (now === protocol ? null : now));
  }, [droneId, protocol]);

  const stale = useSyncExternalStore(subscribeParamLists, () => isParamListStale(protocol), () => false);
  const refreshes = refreshing !== null && refreshing === protocol;
  return {
    status: refreshes ? "loading" : values ? "ready" : failed !== null && failed === protocol ? "failed" : "loading",
    stale,
    refreshing: refreshes,
    values,
    names: useListedNames(),
    refresh,
    retry: () => {
      setFailed(null);
      setAttempt((n) => n + 1);
    },
  };
}
