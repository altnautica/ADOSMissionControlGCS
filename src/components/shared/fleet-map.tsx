"use client";

import dynamic from "next/dynamic";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import type { FleetDrone } from "@/lib/types";

const MapWrapper = dynamic(
  () => import("./map-wrapper").then((m) => ({ default: m.MapWrapper })),
  { ssr: false }
);
const DroneMarker = dynamic(
  () => import("./drone-marker").then((m) => ({ default: m.DroneMarker })),
  { ssr: false }
);

const MapResizer = dynamic(
  () => import("./map-resizer").then((m) => ({ default: m.MapResizer })),
  { ssr: false }
);
const FleetFit = dynamic(
  () => import("./fleet-fit").then((m) => ({ default: m.FleetFit })),
  { ssr: false }
);

interface FleetMapProps {
  drones: FleetDrone[];
  onDroneClick?: (id: string) => void;
  className?: string;
}

export function FleetMap({ drones, onDroneClick, className }: FleetMapProps) {
  const profiles = useDroneMetadataStore((s) => s.profiles);
  return (
    <MapWrapper className={className}>
      <MapResizer />
      <FleetFit
        positions={drones.flatMap((d): [number, number][] =>
          d.position ? [[d.position.lat, d.position.lon]] : [],
        )}
      />
      {drones.map((drone) =>
        drone.position ? (
          <DroneMarker
            key={drone.id}
            id={drone.id}
            name={profiles[drone.id]?.displayName ?? drone.name}
            lat={drone.position.lat}
            lon={drone.position.lon}
            heading={drone.position.heading}
            frameType={drone.frameType}
            status={drone.status}
            lostAt={drone.fcLinkLost ? drone.position.timestamp : undefined}
            battery={drone.battery?.remaining}
            onClick={onDroneClick}
          />
        ) : null
      )}
    </MapWrapper>
  );
}
