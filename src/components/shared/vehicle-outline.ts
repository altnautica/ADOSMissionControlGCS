/**
 * @module shared/vehicle-outline
 * @description The silhouette a map marker draws for a vehicle, by airframe
 * label, so a boat or a rover does not read as an aircraft.
 * @license GPL-3.0-only
 */

export type VehicleKind = "aircraft" | "rover" | "boat" | "sub";

/** SVG path data in a 24x24 box, nose up. */
export const VEHICLE_OUTLINE: Record<VehicleKind, string> = {
  aircraft: "M12 2 20 20 12 16 4 20Z",
  // A squared body behind a short nose.
  rover: "M12 2 18 8V21H6V8Z",
  // A hull: pointed bow, full beam, flat stern.
  boat: "M12 1C16.5 6 18 11 16.5 22H7.5C6 11 7.5 6 12 1Z",
  // A slim rounded hull that flares into tail fins.
  sub: "M12 1C14.5 1 15 4 15 7V16L19 20V22H5V20L9 16V7C9 4 9.5 1 12 1Z",
};

export function vehicleKind(frameType: string | undefined): VehicleKind {
  switch (frameType) {
    case "Rover": return "rover";
    case "Boat": return "boat";
    case "Sub": return "sub";
    default: return "aircraft";
  }
}
