"use client";

/**
 * @module shared/fleet-fit
 * @description Brings the fleet into view: once, when its positions first
 * arrive, and then only when the operator asks. A map that recentres under the
 * operator's hand is a map they fight.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useMap } from "react-leaflet";
import { Maximize } from "lucide-react";
import { MapControl } from "@/components/map/MapControl";

export function FleetFit({ positions }: { positions: [number, number][] }) {
  const t = useTranslations("dashboard");
  const map = useMap();
  const fitted = useRef(false);

  const fit = useCallback(
    () => map.fitBounds(positions, { padding: [40, 40], maxZoom: 16 }),
    [map, positions],
  );

  useEffect(() => {
    if (fitted.current || positions.length === 0) return;
    fitted.current = true;
    fit();
  }, [positions, fit]);

  if (positions.length === 0) return null;
  return (
    <MapControl className="leaflet-bottom leaflet-right" style={{ marginBottom: 36 }}>
      <div className="leaflet-control" style={{ marginRight: 10, marginBottom: 6 }}>
        <button
          type="button"
          onClick={fit}
          title={t("fitFleet")}
          aria-label={t("fitFleet")}
          className="border border-border-default bg-bg-primary px-1.5 py-1.5 text-text-secondary transition-colors hover:text-text-primary focus-ring"
        >
          <Maximize size={14} aria-hidden />
        </button>
      </div>
    </MapControl>
  );
}
