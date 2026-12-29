/**
 * @module mock/mock-fc-detected
 * @description The firmware and vehicle class each demo drone's agent reports
 * for its flight controller, and which setup the agent runs on it.
 */

import type { VehicleClass } from "@/lib/fc-setup/types";
import { DEMO_DRONES } from "./drones";
import type { MockFirmware } from "./mock-firmware";

/** The setups the demo engine plays (`SETUP_VEHICLES`). */
export type SetupKind = "copter" | "heli" | "plane" | "quadplane" | "tailsitter" | "px4" | "px4-vtol";

export interface DetectedFc {
  firmware: string;
  version: string;
  /** Null for a vehicle that is none of the three classes. */
  vehicleClass: VehicleClass | null;
  /** Null where the agent's setup does not work: it speaks MAVLink to
   *  ArduPilot and PX4, and its steps are for vehicles that fly. */
  setup: SetupKind | null;
}

const PLANE = { firmware: "ArduPlane", version: "4.5.7" };
const ROVER: DetectedFc = { firmware: "ArduRover", version: "4.5.7", vehicleClass: null, setup: null };

/** What the demo agent found on each drone's flight controller. */
const DETECTED: Record<MockFirmware, DetectedFc> = {
  "ardupilot-copter": { firmware: "ArduCopter", version: "4.5.7", vehicleClass: "multirotor", setup: "copter" },
  "ardupilot-heli": { firmware: "ArduCopter", version: "4.5.7", vehicleClass: null, setup: "heli" },
  "ardupilot-plane": { ...PLANE, vehicleClass: "fixedwing", setup: "plane" },
  "ardupilot-plane-vtol": { ...PLANE, vehicleClass: "vtol", setup: "quadplane" },
  "ardupilot-plane-tailsitter": { ...PLANE, vehicleClass: "vtol", setup: "tailsitter" },
  "ardupilot-plane-tiltrotor": { ...PLANE, vehicleClass: "vtol", setup: "quadplane" },
  "ardupilot-rover": ROVER,
  "ardupilot-boat": ROVER,
  "ardupilot-sub": { firmware: "ArduSub", version: "4.5.7", vehicleClass: null, setup: null },
  px4: { firmware: "PX4", version: "1.15.0", vehicleClass: "multirotor", setup: "px4" },
  "px4-vtol": { firmware: "PX4", version: "1.15.0", vehicleClass: "vtol", setup: "px4-vtol" },
  betaflight: { firmware: "Betaflight", version: "4.5.0", vehicleClass: null, setup: null },
  "inav-plane": { firmware: "INAV", version: "9.1.0", vehicleClass: null, setup: null },
};

/** What was detected on a demo drone; an ArduCopter quad unless it names another firmware. */
export function detected(deviceId: string): DetectedFc {
  return DETECTED[DEMO_DRONES.find((d) => d.id === deviceId)?.firmware ?? "ardupilot-copter"];
}
