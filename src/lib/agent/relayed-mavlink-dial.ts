/**
 * @module agent/relayed-mavlink-dial
 * @description Opens one MAVLink session to a drone through its ground
 * station's MAVLink WebSocket: mints a `gs.mavlink_ws` ticket against the
 * station, dials its `:8765` for that drone alone and runs the flight controller
 * handshake.
 * @license GPL-3.0-only
 */

import { connectWithin, secureWsUrl, ticketMint } from "@/lib/agent/mavlink-ws-dial";
import type { ResolvedLocalAgent } from "@/lib/agent/resolve-agent";
import { handshake } from "@/lib/fc/session/link";
import { WebSocketTransport } from "@/lib/protocol/transport/websocket";
import type { DroneProtocol, Transport, VehicleInfo } from "@/lib/protocol/types";
import { agentMavlinkWsUrl } from "@/stores/agent-connection/client-manager/mavlink-url";

const WS_TIMEOUT_MS = 5000;

/**
 * Names the one drone a socket is for, by its device id. The station then sends
 * what came over that drone's own links, and everything sent is for it alone,
 * though another drone may use the same MAVLink system id. A station refuses a
 * drone that is not in its fleet.
 */
const DEVICE_PARAM = "device";

export interface RelayedSocket {
  protocol: DroneProtocol;
  transport: Transport;
  vehicleInfo: VehicleInfo;
  url: string;
}

/**
 * Dial `station` for the drone `deviceId`, which its fleet table lists: a station
 * without one does not know the parameter and would send its whole fleet. Null when there is nothing to
 * dial: no URL, or the station issues no ticket. Throws when the dial or the
 * handshake failed. The transport is closed in every case but success.
 */
export async function dialRelayedDrone(
  station: ResolvedLocalAgent,
  deviceId: string,
  fcVariant: string | undefined,
): Promise<RelayedSocket | null> {
  const derived = agentMavlinkWsUrl(station.agentUrl);
  const secured = derived ? secureWsUrl(derived) : null;
  if (!secured) return null;
  const url = `${secured}?${DEVICE_PARAM}=${encodeURIComponent(deviceId)}`;
  const mint = ticketMint({ baseUrl: station.agentUrl, apiKey: station.apiKey });
  const protocols = await mint();
  if (!protocols) return null;

  const transport = new WebSocketTransport();
  await connectWithin(WS_TIMEOUT_MS, transport, url, protocols, mint);
  const opened = await handshake(transport, fcVariant);
  return { ...opened, transport, url };
}
