"use client";

import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneManager } from "@/stores/drone-manager";
import { FleetMap } from "@/components/shared/fleet-map";

/** What a marker shows; the map ignores every other row change. */
const MAP_FLEET_EQUAL = fleetFieldsEqual(["name", "status", "position", "battery", "frameType", "fcLinkLost"]);

export function DashboardMap() {
  const drones = useFleetDrones(selectFleet, MAP_FLEET_EQUAL);
  const selectDrone = useDroneManager((s) => s.selectDrone);

  return (
    <FleetMap
      drones={drones}
      onDroneClick={selectDrone}
      className="h-full w-full"
    />
  );
}
