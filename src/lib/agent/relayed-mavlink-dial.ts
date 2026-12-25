/**
 * @module agent/relayed-mavlink-dial
 * @description Opens one MAVLink session to a drone through its ground
 * station's MAVLink WebSocket: mints a `gs.mavlink_ws` ticket against the
 * station, dials its `:8765`, confines the stream to the drone's system id and
 * runs the flight controller handshake.
 * @license GPL-3.0-only
 */

import { connectWithin, secureWsUrl, ticketMint } from "@/lib/agent/mavlink-ws-dial";
import { SystemIdFilterTransport } from "@/lib/agent/relayed-sysid-filter";
import type { ResolvedLocalAgent } from "@/lib/agent/resolve-agent";
import { handshake } from "@/lib/fc/session/link";
import { WebSocketTransport } from "@/lib/protocol/transport/websocket";
import type { DroneProtocol, Transport, VehicleInfo } from "@/lib/protocol/types";
import { agentMavlinkWsUrl } from "@/stores/agent-connection/client-manager/mavlink-url";

const WS_TIMEOUT_MS = 5000;

export interface RelayedSocket {
  protocol: DroneProtocol;
  transport: Transport;
  vehicleInfo: VehicleInfo;
  url: string;
}

/**
 * Dial `station` for the drone at `systemId`. Null when there is nothing to
 * dial: no URL, or the station issues no ticket. Throws when the dial or the
 * handshake failed. The transport is closed in every case but success.
 */
export async function dialRelayedDrone(
  station: ResolvedLocalAgent,
  systemId: number,
  fcVariant: string | undefined,
): Promise<RelayedSocket | null> {
  const derived = agentMavlinkWsUrl(station.agentUrl);
  const url = derived ? secureWsUrl(derived) : null;
  if (!url) return null;
  const mint = ticketMint({ baseUrl: station.agentUrl, apiKey: station.apiKey });
  const protocols = await mint();
  if (!protocols) return null;

  // The filter wraps the socket before any byte can arrive, so the adapter
  // never sees another aircraft.
  const transport = new SystemIdFilterTransport(new WebSocketTransport(), systemId);
  await connectWithin(WS_TIMEOUT_MS, transport, url, protocols, mint);
  const opened = await handshake(transport, fcVariant, (vehicle) => vehicle.systemId === systemId);
  return { ...opened, transport, url };
}
