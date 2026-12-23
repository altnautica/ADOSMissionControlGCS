/**
 * Operator snapshot — pilot and aircraft fields frozen into a
 * flight record at arm.
 *
 * @license GPL-3.0-only
 */

import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useDroneManager } from "@/stores/drone-manager";
import type { FlightRecord } from "../types";

/** The pilot and aircraft fields frozen into a record at arm. */
export function operatorSnapshot(droneId: string, droneName: string): Partial<FlightRecord> {
  const profile = useOperatorProfileStore.getState().profile;
  // Read now rather than at connect: the id arrives after the handshake.
  const vehicle = useDroneManager.getState().drones.get(droneId)?.protocol.getVehicleInfo();
  const aircraft = useAircraftRegistryStore.getState().resolveForFlight({
    droneId,
    droneName,
    hardwareUid: vehicle?.hardwareUid,
    vehicleClass: vehicle?.vehicleClass,
  });
  return {
    aircraftId: aircraft.id === droneId ? undefined : aircraft.id,
    pilotFirstName: profile.pilotFirstName,
    pilotLastName: profile.pilotLastName,
    pilotLicenseNumber: profile.pilotLicenseNumber,
    pilotLicenseIssuer: profile.pilotLicenseIssuer,
    aircraftRegistration: aircraft.registrationNumber,
    aircraftSerial: aircraft.serialNumber,
    aircraftMtomKg: aircraft.mtomKg,
  };
}
