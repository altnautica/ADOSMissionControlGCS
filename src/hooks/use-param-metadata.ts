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

/**
 * Hook to fetch and cache parameter metadata for the connected drone's firmware.
 * Works for every firmware (ArduPilot/PX4/iNav/Betaflight) and offline (the
 * bundled floor). Returns an empty Map when no drone is connected. Options the
 * vehicle's release would ignore are left out.
 */
export function useParamMetadataMap(): Map<string, ParamMetadata> {
  const [metadata, setMetadata] = useState<Map<string, ParamMetadata>>(EMPTY_MAP);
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
    }, show).then(show);
    return () => { cancelled = true; };
  }, [info, protocol]);

  return useMemo(() => metadataForRelease(metadata, firmware), [metadata, firmware]);
}
