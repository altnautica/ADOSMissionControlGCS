/**
 * Loads the selected drone's full parameter list for the raw Parameters grid:
 * served from the per-drone cache when it still describes the current link,
 * otherwise downloaded in one streamed pass with live progress.
 *
 * A download that is superseded (the operator re-read, switched drones or the
 * link reconnected) is dropped: it neither reaches the cache nor the grid.
 *
 * @module fc/parameters/use-parameter-list
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReportedFirmware } from "@/hooks/use-param-metadata";
import { metadataForRelease } from "@/lib/fc/option-versions";
import { useDroneManager } from "@/stores/drone-manager";
import {
  beginParamDownload,
  commitParamDownload,
  endParamDownload,
  getCachedParamList,
} from "@/stores/param-list-cache";
import { loadParamMetadata, type ParamMetadata } from "@/lib/protocol/param-metadata";
import { loadParamDefaults } from "@/lib/protocol/param-defaults";
import type { DroneProtocol, ParameterValue } from "@/lib/protocol/types";
import { ParamDownloadIncompleteError } from "@/lib/protocol/mavlink-adapter/params";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export interface ParameterListState {
  parameters: ParameterValue[];
  metadata: Map<string, ParamMetadata>;
  /** Default values by name; null while they are unknown for this vehicle. */
  defaults: ReadonlyMap<string, number> | null;
  loading: boolean;
  progress: { current: number; total: number };
  error: string | null;
  setError: (error: string | null) => void;
  /** Re-read every parameter from the FC. */
  downloadParams: () => Promise<void>;
  /** Show values the vehicle acknowledged over this protocol; nothing when the grid shows another by now. */
  applyWritten: (protocol: DroneProtocol, values: ReadonlyMap<string, number>) => void;
}

/**
 * @param onReset called whenever the list is replaced by another drone's or a
 *   fresh download, so staged edits never carry over onto different values.
 */
export function useParameterList(onReset: () => void): ParameterListState {
  const t = useTranslations("parameters");
  const [parameters, setParameters] = useState<ParameterValue[]>([]);
  const [metadata, setMetadata] = useState<Map<string, ParamMetadata>>(new Map());
  const [defaults, setDefaults] = useState<ReadonlyMap<string, number> | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const selectedProtocol = useDroneManager((s) => {
    const id = s.selectedDroneId;
    return id ? s.drones.get(id)?.protocol ?? null : null;
  });
  const onResetRef = useRef(onReset);
  const tRef = useRef(t);
  useEffect(() => {
    onResetRef.current = onReset;
    tRef.current = t;
  });
  // The generation of the download this panel is waiting for; any other
  // completion is stale.
  const activeGeneration = useRef(0);
  const lastProgressUpdate = useRef(0);

  const downloadParams = useCallback(async () => {
    const manager = useDroneManager.getState();
    const droneId = manager.selectedDroneId;
    const protocol = manager.getSelectedProtocol();
    if (!droneId || !protocol) { setError(tRef.current("noDroneConnected")); return; }
    const generation = beginParamDownload(droneId, protocol);
    activeGeneration.current = generation;
    setLoading(true); setError(null); setProgress({ current: 0, total: 0 });
    onResetRef.current();
    // Keyed by param index, not a raw per-frame counter: a lossy link makes
    // the GCS re-request missing indices and the FC itself may retransmit,
    // so the same index can legitimately arrive more than once during one
    // download. Overwriting by index mirrors the adapter's own dedup so the
    // displayed count can never exceed reality.
    const receivedByIndex = new Map<number, ParameterValue>();
    // A stray or malformed frame can report an index outside its own count;
    // a real indexed parameter always satisfies 0 <= index < count.
    const unsub = protocol.onParameter((param) => {
      if (activeGeneration.current !== generation) return;
      // A count of 0 means the link cannot say how many there are.
      if (param.index < 0 || (param.count > 0 && param.index >= param.count)) return;
      receivedByIndex.set(param.index, param);
      const now = Date.now();
      if (now - lastProgressUpdate.current >= 100 || receivedByIndex.size === param.count) {
        lastProgressUpdate.current = now;
        setProgress({ current: receivedByIndex.size, total: param.count });
      }
    });
    try {
      const params = [...await protocol.getAllParameters()];
      params.sort((a, b) => collator.compare(a.name, b.name));
      // With what was written while it ran; the stream may carry older values.
      const current = commitParamDownload(droneId, protocol, generation, params);
      if (current && activeGeneration.current === generation) setParameters(current);
    } catch (err) {
      if (activeGeneration.current !== generation) return;
      if (err instanceof ParamDownloadIncompleteError) {
        // Show what arrived, flagged as partial; never cache it as the board's
        // list. Read re-runs the download for the missing indices.
        setParameters([...err.params].sort((a, b) => collator.compare(a.name, b.name)));
        setError(err.total > 0
          ? tRef.current("incompleteDownload", { received: err.received, total: err.total })
          : tRef.current("incompleteDownloadUnknownTotal", { received: err.received }));
      } else {
        setError(err instanceof Error ? err.message : tRef.current("downloadFailed"));
      }
    } finally {
      unsub();
      endParamDownload(protocol, generation);
      if (activeGeneration.current === generation) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Whatever was on screen belonged to the previous selection or link.
    activeGeneration.current = 0;
    setLoading(false);
    const cached = selectedDroneId && selectedProtocol
      ? getCachedParamList(selectedDroneId, selectedProtocol)
      : null;
    if (cached) {
      setParameters([...cached].sort((a, b) => collator.compare(a.name, b.name)));
      onResetRef.current();
    } else {
      setParameters([]);
      void downloadParams();
    }
    // A slower metadata load for a previous selection must not land after
    // the current one's.
    let cancelled = false;
    const drone = useDroneManager.getState().getSelectedDrone();
    if (drone?.vehicleInfo) {
      loadParamMetadata({
        firmwareType: drone.vehicleInfo.firmwareType,
        vehicleClass: drone.vehicleInfo.vehicleClass,
        protocol: drone.protocol,
      }).then((meta) => {
        if (!cancelled) setMetadata(meta);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selectedDroneId, selectedProtocol, downloadParams]);

  // Read once the list is in, so the defaults never compete with it for the
  // link. Unknown defaults stay null: "at default" is then not claimed.
  const listReady = parameters.length > 0 && !loading;
  useEffect(() => {
    setDefaults(null);
    if (!listReady || !selectedProtocol) return;
    const firmwareType = useDroneManager.getState().getSelectedDrone()?.vehicleInfo?.firmwareType;
    if (!firmwareType) return;
    let cancelled = false;
    void loadParamDefaults(selectedProtocol, firmwareType, metadata).then((next) => {
      if (!cancelled) setDefaults(next);
    });
    return () => { cancelled = true; };
  }, [listReady, selectedProtocol, metadata]);

  const applyWritten = useCallback((protocol: DroneProtocol, values: ReadonlyMap<string, number>) => {
    if (useDroneManager.getState().getSelectedProtocol() !== protocol) return;
    setParameters((prev) => prev.map((p) => {
      const value = values.get(p.name);
      return value === undefined ? p : { ...p, value };
    }));
  }, []);

  const firmware = useReportedFirmware();
  const offered = useMemo(() => metadataForRelease(metadata, firmware), [metadata, firmware]);

  return { parameters, metadata: offered, defaults, loading, progress, error, setError, downloadParams, applyWritten };
}
