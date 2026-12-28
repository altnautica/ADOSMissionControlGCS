/**
 * @license GPL-3.0-only
 *
 * A session to a drone behind a ground station names that drone by its device
 * id, on either address the station serves MAVLink at.
 */

import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ dialled: [] as string[] }));

vi.mock("@/lib/api/ground-station/ws-ticket-mint", () => ({
  mintWsTicket: async () => "ticket-1",
}));
vi.mock("@/lib/fc/session/link", () => ({
  handshake: async () => ({ protocol: {}, vehicleInfo: { systemId: 1 } }),
}));
vi.mock("@/lib/protocol/transport/websocket", () => ({
  WebSocketTransport: class {
    type = "websocket";
    isConnected = true;
    canCommand = true;
    on() {}
    off() {}
    async connect(url: string) {
      h.dialled.push(url);
    }
    async disconnect() {}
  },
}));

import { dialRelayedDrone } from "../relayed-mavlink-dial";

const station = (agentUrl: string) =>
  ({ agentUrl, apiKey: "station-key" }) as Parameters<typeof dialRelayedDrone>[0];

beforeEach(() => {
  h.dialled.length = 0;
});

it("names the drone on the router's port and on the station's own origin", async () => {
  const lan = await dialRelayedDrone(station("http://192.168.1.50:8080"), "drone-0007", undefined);
  expect(lan?.url).toBe("ws://192.168.1.50:8765/?device=drone-0007");
  await dialRelayedDrone(station("https://station-1.example-tailnet.ts.net"), "drone&24", undefined);
  expect(h.dialled).toEqual([
    "ws://192.168.1.50:8765/?device=drone-0007",
    "wss://station-1.example-tailnet.ts.net/api/mavlink/ws?device=drone%2624",
  ]);
});
