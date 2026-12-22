/**
 * @module mock/mock-fc-detected
 * @description The firmware and vehicle class each demo drone's agent reports
 * for its flight controller.
 */

import type { VehicleClass } from "@/lib/fc-setup/types";
import { DEMO_DRONES } from "./drones";

/** What the demo agent found on each drone's flight controller. */
const DETECTED: Record<string, { firmware: string; version: string; vehicleClass: VehicleClass | null }> = {
  px4: { firmware: "PX4", version: "1.15.0", vehicleClass: "multirotor" },
  "px4-vtol": { firmware: "PX4", version: "1.15.0", vehicleClass: "vtol" },
  "ardupilot-plane": { firmware: "ArduPlane", version: "4.5.7", vehicleClass: "fixedwing" },
  "ardupilot-plane-tailsitter": { firmware: "ArduPlane", version: "4.5.7", vehicleClass: "vtol" },
  "ardupilot-plane-tiltrotor": { firmware: "ArduPlane", version: "4.5.7", vehicleClass: "vtol" },
  "ardupilot-rover": { firmware: "ArduRover", version: "4.5.7", vehicleClass: null },
  "ardupilot-boat": { firmware: "ArduRover", version: "4.5.7", vehicleClass: null },
  "ardupilot-sub": { firmware: "ArduSub", version: "4.5.7", vehicleClass: null },
};
const COPTER = { firmware: "ArduCopter", version: "4.5.7", vehicleClass: "multirotor" as const };

/** What was detected on a demo drone; an ArduCopter quad unless it names another firmware. */
export function detected(deviceId: string) {
  return DETECTED[DEMO_DRONES.find((d) => d.id === deviceId)?.firmware ?? ""] ?? COPTER;
}
