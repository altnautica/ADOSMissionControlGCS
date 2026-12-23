"use client";

import { useState, useEffect, useMemo } from "react";
import { useDroneManager, selectSelectedDrone, selectSelectedProtocol } from "@/stores/drone-manager";
import { metadataForRelease, type ReportedFirmware } from "@/lib/fc/option-versions";
import { loadParamMetadata, type ParamMetadata } from "@/lib/protocol/param-metadata";

const EMPTY_MAP = new Map<string, ParamMetadata>();

/**
 * The firmware and release the selected vehicle reports. The release arrives
 * after the connection is up, so the identity is selected itself: the drone
 * object stays the same when it is stamped.
 */
export function useReportedFirmware(): ReportedFirmware {
  const info = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo);
  const firmwareType = info?.firmwareType;
  const versionString = info?.firmwareVersionString;
  return useMemo(() => ({ firmwareType, versionString }), [firmwareType, versionString]);
}

export interface ParamMetadataState {
  metadata: Map<string, ParamMetadata>;
  /** It could not be loaded: names, ranges, options and restart notices are missing. */
  failed: boolean;
}

/**
 * The parameter metadata of the connected drone's firmware. Works for every
 * firmware (ArduPilot/PX4/iNav/Betaflight) and offline (the bundled floor);
 * empty when no drone is connected. Options the vehicle's release would ignore
 * are left out.
 */
export function useParamMetadata(): ParamMetadataState {
  const [metadata, setMetadata] = useState<Map<string, ParamMetadata>>(EMPTY_MAP);
  const [failed, setFailed] = useState(false);
  const firmware = useReportedFirmware();
  const info = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo);
  const protocol = useDroneManager(selectSelectedProtocol);

  useEffect(() => {
    if (!info) return;
    let cancelled = false;
    const show = (map: Map<string, ParamMetadata>) => { if (!cancelled) setMetadata(map); };
    loadParamMetadata({
      firmwareType: info.firmwareType,
      vehicleClass: info.vehicleClass,
      protocol: protocol ?? undefined,
    }, show).then((map) => {
      show(map);
      if (!cancelled) setFailed(map.size === 0);
    });
    return () => { cancelled = true; };
  }, [info, protocol]);

  return useMemo(() => ({ metadata: metadataForRelease(metadata, firmware), failed }), [metadata, firmware, failed]);
}

/** {@link useParamMetadata} for what needs only the map. */
export const useParamMetadataMap = (): Map<string, ParamMetadata> => useParamMetadata().metadata;
