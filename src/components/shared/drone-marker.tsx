"use client";

import dynamic from "next/dynamic";
import { memo, useMemo } from "react";
import L from "leaflet";
import { useTranslations } from "next-intl";
import type { DroneStatus } from "@/lib/types";
import { VEHICLE_OUTLINE, vehicleKind, type VehicleKind } from "./vehicle-outline";

const Marker = dynamic(
  () => import("react-leaflet").then((m) => m.Marker),
  { ssr: false }
);
const Popup = dynamic(
  () => import("react-leaflet").then((m) => m.Popup),
  { ssr: false }
);

interface DroneMarkerProps {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Degrees 0-360; undefined when the source reports no heading. */
  heading?: number;
  /** Airframe label; decides the marker's outline. */
  frameType?: string;
  status: DroneStatus;
  /** When the position was reported, once the link is lost. */
  lostAt?: number;
  battery?: number;
  onClick?: (id: string) => void;
}

// A divIcon's SVG lives in the document, so theme variables resolve there and
// the marker follows the active theme.
const statusColors: Record<DroneStatus, string> = {
  online: "var(--alt-status-success)",
  in_mission: "var(--alt-accent-primary)",
  idle: "var(--alt-text-secondary)",
  returning: "var(--alt-status-warning)",
  maintenance: "var(--alt-status-error)",
  offline: "var(--alt-text-tertiary)",
};
/** Where an aircraft was last heard: never the colour of a live one. */
const LINK_LOST_COLOR = "var(--alt-status-error)";

const droneIconCache = new Map<string, L.DivIcon>();

// With no reported heading the marker is a dot: a nose would claim a
// direction the vehicle never sent.
function createDroneIcon(heading: number | undefined, color: string, kind: VehicleKind): L.DivIcon {
  const key = `${heading ?? "none"}-${color}-${kind}`;
  const cached = droneIconCache.get(key);
  if (cached) return cached;
  const shape =
    heading === undefined
      ? `<circle cx="12" cy="12" r="6" fill="${color}" stroke="var(--alt-bg-primary)" stroke-width="1" opacity="0.9"/>`
      : `<path d="${VEHICLE_OUTLINE[kind]}" fill="${color}" stroke="var(--alt-bg-primary)" stroke-width="1" opacity="0.9"/>`;
  const rotation = heading === undefined ? "" : ` style="transform:rotate(${heading}deg)"`;
  const svg = `<svg width="24" height="24" viewBox="0 0 24 24"${rotation} xmlns="http://www.w3.org/2000/svg">
    ${shape}
  </svg>`;
  const icon = L.divIcon({
    html: svg,
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
  droneIconCache.set(key, icon);
  return icon;
}

export const DroneMarker = memo(function DroneMarker({ id, name, lat, lon, heading, frameType, status, lostAt, battery, onClick }: DroneMarkerProps) {
  const t = useTranslations("flightMap");
  const quantizedHeading = heading === undefined ? undefined : Math.round(heading / 5) * 5;
  const kind = vehicleKind(frameType);
  const color = lostAt === undefined ? statusColors[status] : LINK_LOST_COLOR;
  const icon = useMemo(() => createDroneIcon(quantizedHeading, color, kind), [quantizedHeading, color, kind]);

  const position = useMemo<[number, number]>(() => [lat, lon], [lat, lon]);
  const eventHandlers = useMemo(() => ({ click: () => onClick?.(id) }), [onClick, id]);

  return (
    <Marker
      position={position}
      icon={icon}
      eventHandlers={eventHandlers}
    >
      <Popup>
        <div className="text-xs font-mono text-text-primary bg-bg-primary" style={{ padding: "4px 8px", margin: "-8px -12px" }}>
          <strong>{name}</strong>
          <br />
          {lostAt !== undefined
            ? t("linkLost", { time: new Date(lostAt).toLocaleTimeString() })
            : `${status}${battery !== undefined && battery >= 0 ? ` | ${Math.round(battery)}%` : ""}`}
        </div>
      </Popup>
    </Marker>
  );
});
