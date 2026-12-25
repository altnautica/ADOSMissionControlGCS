/**
 * @module fc/session/direct-link
 * @description The links the operator opens straight to a flight controller:
 * USB serial, a WebSocket, UDP or TCP. No store names them; one is known from
 * the session that dropped, and dialled again at the same place, for the same
 * aircraft, under the same id.
 * @license GPL-3.0-only
 */

import type { ConnectionMeta } from "@/lib/connection-meta";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { protocolEnv } from "@/lib/fc/protocol-env";
import { NetMavlinkTransport } from "@/lib/protocol/transport/net-mavlink";
import { WebSerialTransport } from "@/lib/protocol/transport/webserial";
import { WebSocketTransport } from "@/lib/protocol/transport/websocket";
import type { DroneProtocol, Transport, VehicleInfo } from "@/lib/protocol/types";
import { matchKnownPort, serialPortManager } from "@/lib/serial-port-manager";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import type { ManagedDrone } from "@/stores/drone-manager";
import { handshake, type FcLink } from "./link";

/**
 * The link to dial again for a dropped session. Null for a session behind an
 * agent, whose own link kind holds its credential, and for one with no
 * endpoint on record. `operator` for Bluetooth: the browser opens such a
 * device only from an operator's gesture.
 */
export function directLink({ id, name, connectionMeta: meta }: ManagedDrone): FcLink | "operator" | null {
  if (!meta || deviceIdFromNodeId(id) !== null) return null;
  if (meta.type === "ble") return "operator";
  return {
    id,
    key: id,
    want: "dial",
    focused: false,
    pairKey: null,
    session: { ownsFleetRow: true, autoSelect: true },
    direct: { name, endpoint: meta },
    dial: async () => ({ ...(await dialDirect(meta)), name }),
  };
}

/** Log one dial of a dropped direct link. */
export function logRedial(drone: { id: string; name: string }, via: ConnectionMeta, attempt: number): void {
  const { logConnection, logEvent } = useDiagnosticsStore.getState();
  const note = `Reconnect attempt ${attempt}`;
  logConnection("reconnect_attempt", `${note} (${via.type})`, drone);
  logEvent("reconnect_attempt", note, drone);
}

export interface DialledDirect {
  protocol: DroneProtocol;
  transport: Transport;
  vehicleInfo: VehicleInfo;
  /** `meta` with the USB identity of the port that was opened. */
  meta: ConnectionMeta;
}

/** Dial `meta` and run the handshake. Refuses another aircraft than the one the
 * link last answered as: under the old id it would receive that one's commands. */
export async function dialDirect(meta: ConnectionMeta): Promise<DialledDirect> {
  const opened = await openDirect(meta);
  const { protocol, vehicleInfo } = await handshake(opened.transport, meta.firmwareType, (vehicle) =>
    sameVehicle(meta, vehicle),
  );
  return { ...opened, protocol, vehicleInfo };
}

async function openDirect(meta: ConnectionMeta): Promise<{ transport: Transport; meta: ConnectionMeta }> {
  switch (meta.type) {
    case "serial": {
      const ports = await serialPortManager.getKnownPorts();
      // Only the port that carried this link, never whichever permitted port
      // is listed first.
      const match = matchKnownPort(ports, meta.portVendorId, meta.portProductId);
      if (!match) throw new Error("The original serial port is not uniquely present");
      const transport = new WebSerialTransport();
      await transport.connectToPort(match.port, meta.baudRate || 115200);
      return { transport, meta: { ...meta, portVendorId: match.vendorId, portProductId: match.productId } };
    }
    case "websocket": {
      if (!meta.url) throw new Error("No URL for the WebSocket link");
      const transport = new WebSocketTransport();
      await transport.connect(meta.url);
      return { transport, meta };
    }
    case "udp-proxy":
    case "tcp": {
      const { proto, host, port, mode, bridgeUrl } = meta;
      if (!proto || !host || port === undefined) throw new Error("Incomplete UDP/TCP endpoint");
      const transport = new NetMavlinkTransport(proto, protocolEnv.diagnostics);
      await transport.connect({ proto, host, port, mode, bridgeUrl });
      return { transport, meta };
    }
    case "ble":
      throw new Error("A Bluetooth link needs the operator to pick the device");
  }
}

function sameVehicle({ vehicle: expected }: ConnectionMeta, answered: VehicleInfo): boolean {
  return (
    !expected ||
    (expected.systemId === answered.systemId &&
      expected.firmwareType === answered.firmwareType &&
      expected.vehicleType === answered.vehicleType &&
      (expected.boardId === undefined ||
        answered.boardId === undefined ||
        expected.boardId === answered.boardId))
  );
}
