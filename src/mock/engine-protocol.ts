/**
 * The protocol each demo drone speaks, by firmware.
 *
 * @license GPL-3.0-only
 */

import { INAV_WP_ACTION, INAV_WP_FLAG_LAST } from "@/lib/protocol/msp/msp-decoders-inav";
import { INavMockProtocol } from "./inav-mock-protocol";
import type { MockFirmware } from "./mock-firmware";
import { MockProtocol } from "./mock-protocol";

/** A demo protocol: the MAVLink mock for most firmwares, or the dedicated iNav
 * MSP mock (name-based settings round-trip) for an iNav vehicle. */
export type DemoProtocol = MockProtocol | INavMockProtocol;

/** The iNav plane's circuit: inside its geozone, south of the no-fly circle, back to its home. */
const INAV_CIRCUIT: readonly (readonly [lat: number, lon: number])[] = [
  [12.9168, 77.5992], [12.9200, 77.5992], [12.9200, 77.5935], [12.9168, 77.5935], [12.9185, 77.5965],
];

export function createDemoProtocol(firmware: MockFirmware = "ardupilot-copter"): DemoProtocol {
  if (firmware === "inav-plane") {
    return new INavMockProtocol({
      vehicleClass: "plane",
      missionWaypoints: INAV_CIRCUIT.map(([lat, lon], i) => ({
        number: i + 1, action: INAV_WP_ACTION.WAYPOINT, lat, lon, altitude: 8000, p1: 0, p2: 0, p3: 0,
        flag: i === INAV_CIRCUIT.length - 1 ? INAV_WP_FLAG_LAST : 0,
      })),
      safehomes: [{ index: 0, enabled: true, lat: 12.9212, lon: 77.5938 }, { index: 1, enabled: true, lat: 12.9176, lon: 77.5979 }],
      geozones: [
        { number: 0, type: 1, shape: 1, minAlt: 0, maxAlt: 12000, isSeaLevelRef: false, fenceAction: 3, vertexCount: 4 },
        { number: 1, type: 0, shape: 0, minAlt: 0, maxAlt: 0, isSeaLevelRef: false, fenceAction: 1, vertexCount: 2 },
      ],
      geozoneVertices: [
        { geozoneId: 0, vertexIdx: 0, lat: 12.9150, lon: 77.5900 }, { geozoneId: 0, vertexIdx: 1, lat: 12.9150, lon: 77.6010 },
        { geozoneId: 0, vertexIdx: 2, lat: 12.9250, lon: 77.6010 }, { geozoneId: 0, vertexIdx: 3, lat: 12.9250, lon: 77.5900 },
        { geozoneId: 1, vertexIdx: 0, lat: 12.9225, lon: 77.5982, radius: 12000 },
      ],
    });
  }
  return new MockProtocol(firmware);
}
