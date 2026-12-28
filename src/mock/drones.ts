import type { FleetDrone, DroneStatus, FlightMode } from "@/lib/types";
import type { MockFirmware } from "./mock-firmware";

export interface DemoDroneConfig {
  id: string;
  name: string;
  status: DroneStatus;
  flightMode: FlightMode;
  suiteName?: string;
  homeLat: number;
  homeLon: number;
  homeAlt: number;
  batteryStart: number;
  pathIndex: number; // index into FLIGHT_PATHS
  healthScore: number;
  hasAgent?: boolean;
  /** Firmware + vehicle-class variant; defaults to ardupilot-copter. */
  firmware?: MockFirmware;
}

/**
 * The demo fleet's flight-controller drones — a firmware-flavor lineup so every
 * vehicle-gated configuration panel is reachable in demo. Every drone is a
 * companion (SBC + one FC): an ADOS Drone Agent on an onboard computer bridging
 * to a single flight controller (`hasAgent: true`), so it shows the onboard-
 * computer band (live video / Vision / compute / services).
 * The one exception is Bravo-02, the single ArduPilot Copter kept as the FC-only
 * baseline (a direct MAVLink connection, no companion → the node console's
 * FC-only overview + "add a companion computer" CTA). The airframe/firmware
 * flavors span PX4, PX4-VTOL, ArduPlane and its tailsitter / tiltrotor
 * variants, ArduRover, ArduBoat (sailboat), ArduHeli, ArduSub, Betaflight and
 * iNav — each lighting up a different config panel set (the MSP flavors run
 * their FC through the agent as a byte-pipe). The `idle` ones sit disarmed on
 * the ground, so their configuration can be edited. The copters at the end fill
 * the ground station's fleet: with Bravo-02 left out, the companions are the 24
 * drones it carries. The workstation (compute) and ground-station
 * nodes are defined below.
 */
export const DEMO_DRONES: DemoDroneConfig[] = [
  {
    id: "alpha-1", name: "Alpha-01", status: "in_mission", flightMode: "AUTO",
    suiteName: "Sentry : Security Patrol",
    homeLat: 12.950, homeLon: 77.668, homeAlt: 0, batteryStart: 82, pathIndex: 0, healthScore: 95,
    hasAgent: true,
  },
  {
    // FC-only baseline: direct MAVLink, no companion agent → FC-only overview +
    // "add a companion computer" CTA.
    id: "bravo-2", name: "Bravo-02", status: "in_mission", flightMode: "AUTO",
    suiteName: "Survey : Area Mapping",
    homeLat: 12.955, homeLon: 77.673, homeAlt: 0, batteryStart: 67, pathIndex: 1, healthScore: 88,
    hasAgent: false,
  },
  // Companion (SBC + FC) demos across firmware + vehicle classes so the
  // vehicle-gated configuration panels are all reachable in demo.
  {
    id: "charlie-3", name: "Charlie-03", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.946, homeLon: 77.662, homeAlt: 0, batteryStart: 74, pathIndex: 2, healthScore: 90,
    hasAgent: true, firmware: "px4",
  },
  {
    id: "delta-4", name: "Delta-04", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.958, homeLon: 77.676, homeAlt: 0, batteryStart: 71, pathIndex: 0, healthScore: 89,
    hasAgent: true, firmware: "px4-vtol",
  },
  {
    id: "echo-5", name: "Echo-05", status: "idle", flightMode: "MANUAL",
    homeLat: 12.920, homeLon: 77.595, homeAlt: 0, batteryStart: 84, pathIndex: 4, healthScore: 93,
    hasAgent: true, firmware: "ardupilot-plane",
  },
  {
    id: "golf-7", name: "Golf-07", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.944, homeLon: 77.658, homeAlt: 0, batteryStart: 69, pathIndex: 2, healthScore: 91,
    hasAgent: true, firmware: "ardupilot-plane-tailsitter",
  },
  {
    id: "hotel-8", name: "Hotel-08", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.916, homeLon: 77.600, homeAlt: 0, batteryStart: 76, pathIndex: 4, healthScore: 90,
    hasAgent: true, firmware: "ardupilot-plane-tiltrotor",
  },
  {
    id: "india-9", name: "India-09", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.92343, homeLon: 77.64021, homeAlt: 0, batteryStart: 63, pathIndex: 5, healthScore: 90,
    hasAgent: true, firmware: "ardupilot-rover",
  },
  {
    id: "juliet-10", name: "Juliet-10", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.92211, homeLon: 77.6413, homeAlt: 0, batteryStart: 72, pathIndex: 6, healthScore: 90,
    hasAgent: true, firmware: "ardupilot-boat",
  },
  {
    id: "kilo-11", name: "Kilo-11", status: "idle", flightMode: "ACRO",
    homeLat: 12.948, homeLon: 77.671, homeAlt: 0, batteryStart: 97, pathIndex: 1, healthScore: 96,
    hasAgent: true, firmware: "betaflight",
  },
  {
    id: "lima-12", name: "Lima-12", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.958, homeLon: 77.652, homeAlt: 0, batteryStart: 88, pathIndex: 3, healthScore: 93,
    hasAgent: true, firmware: "ardupilot-heli",
  },
  {
    id: "mike-13", name: "Mike-13", status: "idle", flightMode: "MANUAL",
    homeLat: 12.9224, homeLon: 77.6434, homeAlt: 0, batteryStart: 91, pathIndex: 7, healthScore: 92,
    hasAgent: true, firmware: "ardupilot-sub",
  },
  {
    id: "november-14", name: "November-14", status: "idle", flightMode: "MANUAL",
    homeLat: 12.925, homeLon: 77.600, homeAlt: 0, batteryStart: 82, pathIndex: 4, healthScore: 90,
    hasAgent: true, firmware: "inav-plane",
  },
  {
    id: "oscar-15", name: "Oscar-15", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.952, homeLon: 77.668, homeAlt: 0, batteryStart: 79, pathIndex: 0, healthScore: 94,
    hasAgent: true,
  },
  {
    id: "papa-16", name: "Papa-16", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.955, homeLon: 77.679, homeAlt: 0, batteryStart: 86, pathIndex: 1, healthScore: 95,
    hasAgent: true, firmware: "px4",
  },
  {
    id: "quebec-17", name: "Quebec-17", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.940, homeLon: 77.683, homeAlt: 0, batteryStart: 65, pathIndex: 2, healthScore: 91,
    hasAgent: true,
  },
  {
    id: "romeo-18", name: "Romeo-18", status: "idle", flightMode: "STABILIZE",
    homeLat: 12.953, homeLon: 77.676, homeAlt: 0, batteryStart: 98, pathIndex: 1, healthScore: 97,
    hasAgent: true,
  },
  {
    id: "sierra-19", name: "Sierra-19", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.953, homeLon: 77.673, homeAlt: 0, batteryStart: 73, pathIndex: 0, healthScore: 92,
    hasAgent: true,
  },
  {
    id: "tango-20", name: "Tango-20", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.957, homeLon: 77.682, homeAlt: 0, batteryStart: 81, pathIndex: 1, healthScore: 93,
    hasAgent: true,
  },
  {
    id: "uniform-21", name: "Uniform-21", status: "idle", flightMode: "STABILIZE",
    homeLat: 12.949, homeLon: 77.667, homeAlt: 0, batteryStart: 94, pathIndex: 0, healthScore: 96,
    hasAgent: true,
  },
  {
    id: "victor-22", name: "Victor-22", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.942, homeLon: 77.686, homeAlt: 0, batteryStart: 70, pathIndex: 2, healthScore: 90,
    hasAgent: true, firmware: "px4",
  },
  {
    id: "whiskey-23", name: "Whiskey-23", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.929, homeLon: 77.600, homeAlt: 0, batteryStart: 77, pathIndex: 3, healthScore: 94,
    hasAgent: true,
  },
  {
    id: "xray-24", name: "Xray-24", status: "idle", flightMode: "STABILIZE",
    homeLat: 12.957, homeLon: 77.673, homeAlt: 0, batteryStart: 99, pathIndex: 1, healthScore: 98,
    hasAgent: true,
  },
  {
    id: "yankee-25", name: "Yankee-25", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.951, homeLon: 77.674, homeAlt: 0, batteryStart: 83, pathIndex: 0, healthScore: 93,
    hasAgent: true,
  },
  {
    id: "zulu-26", name: "Zulu-26", status: "in_mission", flightMode: "AUTO",
    homeLat: 12.938, homeLon: 77.680, homeAlt: 0, batteryStart: 68, pathIndex: 2, healthScore: 92,
    hasAgent: true,
  },
];

/**
 * The demo workstation (compute) node. The id is shared by the node-registry
 * presence (seeded in `engine.ts`) and the paired-agent seed (in
 * `DemoProvider`), so `resolveNodeId(deviceId)` and `nodeIdForDevice(deviceId)`
 * collapse to the same `node:<deviceId>` — a fleet card opens a matching
 * profile-aware detail panel. No flight controller: a workstation runs
 * extensions, it does not fly.
 */
export const DEMO_WORKSTATION = {
  deviceId: "forge-1",
  name: "Forge Workstation",
  board: "Workstation",
} as const;

/**
 * The demo ground-station node — id shared like {@link DEMO_WORKSTATION}. A
 * mesh receiver so its mesh, combined-stream and pairing-window surfaces are
 * exercised (the Mesh & RX seed in mock/ground-station-mesh matches).
 */
export const DEMO_GROUND_STATION = {
  deviceId: "groundstation-1",
  name: "Ground Station Alpha",
  board: "Ground Node",
  role: "receiver",
} as const;

/**
 * A second demo ground station in the `direct` role (it transmits and owns
 * its radio), so the multi-adapter Radio tab — three WFB adapters with
 * receive diversity — and the GNSS / LoRa lanes are visible in the demo
 * without patching the receiver above.
 */
export const DEMO_GROUND_STATION_DIRECT = {
  deviceId: "groundstation-2",
  name: "Ground Station Bravo",
  board: "Ground Node",
  role: "direct",
} as const;

/**
 * Map a mock firmware variant to the canonical FC firmware family + a short
 * airframe label, so every demo drone badges its firmware/airframe on the fleet
 * card (not just the companion-paired ones).
 */
export function firmwareMeta(fw: MockFirmware | undefined): { fcFirmware: string; frameType: string } {
  switch (fw) {
    case "px4": return { fcFirmware: "px4", frameType: "Copter" };
    case "px4-vtol": return { fcFirmware: "px4", frameType: "VTOL" };
    case "betaflight": return { fcFirmware: "betaflight", frameType: "FPV" };
    case "inav-plane": return { fcFirmware: "inav", frameType: "Wing" };
    case "ardupilot-heli": return { fcFirmware: "ardupilot", frameType: "Heli" };
    case "ardupilot-plane": return { fcFirmware: "ardupilot", frameType: "Plane" };
    case "ardupilot-plane-vtol": return { fcFirmware: "ardupilot", frameType: "VTOL" };
    case "ardupilot-plane-tailsitter": return { fcFirmware: "ardupilot", frameType: "Tailsitter" };
    case "ardupilot-plane-tiltrotor": return { fcFirmware: "ardupilot", frameType: "Tiltrotor" };
    case "ardupilot-rover": return { fcFirmware: "ardupilot", frameType: "Rover" };
    case "ardupilot-boat": return { fcFirmware: "ardupilot", frameType: "Boat" };
    case "ardupilot-sub": return { fcFirmware: "ardupilot", frameType: "Sub" };
    default: return { fcFirmware: "ardupilot", frameType: "Copter" };
  }
}

/** Whether the vehicle drives or floats: it has no altitude, take-off or airspeed. */
export function isSurfaceVehicle(fw: MockFirmware | undefined): boolean {
  return fw === "ardupilot-rover" || fw === "ardupilot-boat" || fw === "ardupilot-sub";
}

/** Convert config to initial FleetDrone state. */
export function configToFleetDrone(cfg: DemoDroneConfig): FleetDrone {
  const meta = firmwareMeta(cfg.firmware);
  const alt = cfg.status === "in_mission" && !isSurfaceVehicle(cfg.firmware) ? 50 : 0;
  return {
    id: cfg.id,
    name: cfg.name,
    status: cfg.status,
    suiteName: cfg.suiteName,
    fcFirmware: meta.fcFirmware,
    frameType: meta.frameType,
    connectionState: cfg.status === "maintenance" ? "disconnected" : "connected",
    flightMode: cfg.flightMode,
    armState: cfg.status === "in_mission" ? "armed" : "disarmed",
    lastHeartbeat: 1740600000000,
    healthScore: cfg.healthScore,
    hasAgent: cfg.hasAgent,
    position: {
      timestamp: 1740600000000,
      lat: cfg.homeLat,
      lon: cfg.homeLon,
      alt,
      relativeAlt: alt,
      heading: 0,
      groundSpeed: 0,
      airSpeed: 0,
      climbRate: 0,
    },
    battery: {
      timestamp: 1740600000000,
      voltage: 22.2 * (cfg.batteryStart / 100),
      current: cfg.status === "in_mission" ? 12.5 : 0,
      remaining: cfg.batteryStart,
      consumed: (100 - cfg.batteryStart) * 22,
    },
    gps: {
      timestamp: 1740600000000,
      fixType: cfg.status === "maintenance" ? 0 : 3,
      satellites: cfg.status === "maintenance" ? 0 : 17,
      hdop: 1.0,
      lat: cfg.homeLat,
      lon: cfg.homeLon,
      alt: 10,
    },
  };
}
