/**
 * @module LocateControl
 * @description Map control button that flies to the user's GPS position.
 * If location is not enabled, clicking enables it and requests permission.
 * Uses Leaflet control container positioning (bottom-right).
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useMap } from "react-leaflet";
import { LocateFixed, Locate } from "lucide-react";
import { useSettingsStore } from "@/stores/settings-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { cn } from "@/lib/utils";
import { MapControl } from "./MapControl";

interface LocateControlProps {
  /** Draw the button into this element of the host's own controls instead of
   *  the map's bottom right corner. Null while the host has not mounted it. */
  controlSlot?: HTMLElement | null;
}

export function LocateControl({ controlSlot }: LocateControlProps) {
  const map = useMap();
  const t = useTranslations("flightMap");
  const locationEnabled = useSettingsStore((s) => s.locationEnabled);
  const setLocationEnabled = useSettingsStore((s) => s.setLocationEnabled);
  const position = useGcsLocationStore((s) => s.position);
  const requestPermission = useGcsLocationStore((s) => s.requestPermission);
  const startWatching = useGcsLocationStore((s) => s.startWatching);

  const hasPosition = locationEnabled && position !== null;

  const iscentered = useMemo(() => {
    if (!hasPosition || !position) return false;
    const center = map.getCenter();
    return (
      Math.abs(center.lat - position.lat) < 0.0001 &&
      Math.abs(center.lng - position.lon) < 0.0001
    );
  }, [hasPosition, position, map]);

  const handleClick = useCallback(async () => {
    if (hasPosition && position) {
      map.flyTo([position.lat, position.lon], 15);
      return;
    }

    // Enable location and request permission in one tap
    setLocationEnabled(true);
    const perm = await requestPermission();
    if (perm === "granted") {
      startWatching();
      const pos = useGcsLocationStore.getState().position;
      if (pos) {
        map.flyTo([pos.lat, pos.lon], 15);
      }
    } else {
      setLocationEnabled(false);
    }
  }, [hasPosition, position, map, setLocationEnabled, requestPermission, startWatching]);

  const Icon = hasPosition ? LocateFixed : Locate;
  const active = hasPosition && iscentered;

  const label = hasPosition ? t("locate") : t("enableLocation");
  const button = (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={label}
      className={cn(
        "grid h-7 w-7 place-items-center rounded transition-colors",
        active ? "text-accent-primary" : hasPosition ? "text-text-secondary hover:text-text-primary" : "text-text-tertiary hover:text-text-secondary",
      )}
    >
      <Icon size={14} aria-hidden="true" />
    </button>
  );

  if (controlSlot !== undefined) return controlSlot && createPortal(button, controlSlot);
  return (
    <MapControl className="leaflet-bottom leaflet-right">
      <div
        className="leaflet-control rounded-md border border-border-default bg-bg-secondary/90 shadow-popover backdrop-blur-md"
        style={{ marginBottom: 10, marginRight: 10 }}
      >
        {button}
      </div>
    </MapControl>
  );
}
