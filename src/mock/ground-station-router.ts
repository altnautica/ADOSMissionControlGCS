/**
 * @module mock/ground-station-router
 * @description The Wi-Fi routers of the demo ground stations, in memory. The
 * station that carries the fleet has one switched on, and nine of its drones
 * are on the two access points behind it; the other station has none set up. A
 * save answers as a real station does and never gives the passphrase back.
 * @license GPL-3.0-only
 */

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import type { FleetRouterUpdate, FleetRouterView } from "@/lib/api/ground-station/types";
import { DEMO_GROUND_STATION, DEMO_GROUND_STATION_DIRECT } from "./drones";

/** The Wi-Fi name of the demo stations' hotspot. */
export const DEMO_HOTSPOT_SSID = "ADOS-GS-AP";

/** The access points behind the demo router. The second is busy, so its drones
 * send one quality step less. */
export const DEMO_ROUTER_APS = [
  { id: "router-020000000101", bssid: "02:00:00:00:01:01", down: 0 },
  { id: "router-020000000102", bssid: "02:00:00:00:01:02", down: 1 },
] as const;

const NOT_SET_UP = "The router is not set up. Enter its Wi-Fi name and passphrase first.";

function initial(deviceId: string): FleetRouterView {
  const carriesFleet = deviceId === DEMO_GROUND_STATION_DIRECT.deviceId;
  return {
    addr: null,
    enabled: carriesFleet,
    iface: null,
    interface: "",
    passphrase_set: carriesFleet,
    ports: carriesFleet
      ? [
          { mac: "02:00:00:00:00:0a", name: "eno1", addr: "192.168.50.10" },
          { mac: "02:00:00:00:00:0b", name: "enp3s0", addr: null },
        ]
      : [{ mac: "02:00:00:00:00:0c", name: "eth0", addr: "192.168.1.60" }],
    problem: null,
    ssid: carriesFleet ? "Field" : "",
    warnings: [],
  };
}

export class DemoRouter {
  private saved: FleetRouterView;
  /** How many drones joined over it; the demo fleet keeps it current. */
  joined = 0;

  constructor(private readonly deviceId: string) {
    this.saved = initial(deviceId);
  }

  reset(): void {
    this.saved = initial(this.deviceId);
    this.joined = 0;
  }

  /** `GET .../network/fleet-router`. */
  view(): FleetRouterView {
    const { saved } = this;
    if (!saved.enabled) return { ...saved };
    const port = saved.ports.find((p) => (saved.interface ? p.mac === saved.interface : p.addr !== null));
    return port?.addr
      ? { ...saved, addr: port.addr, iface: port.name }
      : {
          ...saved,
          problem:
            "No wired port has an address from the router. Check the cable between the router and this computer.",
        };
  }

  /** `PUT .../network/fleet-router`. */
  put(update: FleetRouterUpdate): FleetRouterView {
    const { saved } = this;
    const next = {
      ...saved,
      enabled: update.enabled ?? saved.enabled,
      ssid: update.ssid || saved.ssid,
      interface: update.interface ?? saved.interface,
      passphrase_set: saved.passphrase_set || Boolean(update.passphrase),
    };
    if (next.enabled && !(next.ssid && next.passphrase_set)) {
      const error = { code: "E_ROUTER_INVALID_CONFIG", message: NOT_SET_UP };
      throw new AgentHttpError(400, JSON.stringify({ detail: { error } }));
    }
    this.saved = next;
    const stranded = this.joined > 0 && (Boolean(update.passphrase) || next.ssid !== saved.ssid);
    const view = this.view();
    if (!stranded) return view;
    const warning = `The ${this.joined} drones that joined before this change cannot reach the router any more. Create a new join file and copy it to each of them.`;
    return { ...view, warnings: [warning] };
  }
}

/** The router of the station that carries the fleet. */
export const demoFleetRouter = new DemoRouter(DEMO_GROUND_STATION_DIRECT.deviceId);
const otherRouter = new DemoRouter(DEMO_GROUND_STATION.deviceId);

/** The router of the demo station at `baseUrl` (`mock://<device id>`). */
export const demoRouterAt = (baseUrl: string): DemoRouter =>
  baseUrl === `mock://${DEMO_GROUND_STATION_DIRECT.deviceId}` ? demoFleetRouter : otherRouter;
