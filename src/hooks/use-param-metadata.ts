"use client";

import { useState, useEffect } from "react";
import { useDroneManager, selectSelectedDrone } from "@/stores/drone-manager";
import { loadParamMetadata, type ParamMetadata } from "@/lib/protocol/param-metadata";

const EMPTY_MAP = new Map<string, ParamMetadata>();

/**
 * Hook to fetch and cache parameter metadata for the connected drone's firmware.
 * Works for every firmware (ArduPilot/PX4/iNav/Betaflight) and offline (the
 * bundled floor). Returns an empty Map when no drone is connected.
 */
export function useParamMetadataMap(): Map<string, ParamMetadata> {
  const [metadata, setMetadata] = useState<Map<string, ParamMetadata>>(EMPTY_MAP);
  const drone = useDroneManager(selectSelectedDrone);

  useEffect(() => {
    const info = drone?.vehicleInfo;
    if (!info) return;
    let cancelled = false;
    const show = (map: Map<string, ParamMetadata>) => { if (!cancelled) setMetadata(map); };
    loadParamMetadata({
      firmwareType: info.firmwareType,
      vehicleClass: info.vehicleClass,
      protocol: drone?.protocol,
    }, show).then(show);
    return () => { cancelled = true; };
  }, [drone?.vehicleInfo, drone?.protocol]);

  return metadata;
}
