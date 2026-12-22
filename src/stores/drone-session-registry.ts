/**
 * @module stores/drone-session-registry
 * @description Keeps a node's registry row in step with its flight controller
 * session. Every managed session is keyed by its node id, so the drone manager
 * is the one place that attaches and detaches; no bridge has to remember to.
 * @license GPL-3.0-only
 */

import type { ConnectionMeta } from "@/lib/connection-meta";
import type { Transport } from "@/lib/protocol/types";
import { useNodeRegistryStore } from "./node-registry";

/**
 * A session opened. One that owns its row (a direct USB/serial/BLE FC) creates
 * the row here; one behind a paired or relayed agent attaches onto the
 * presence row.
 */
export function attachSession(id: string, transport: Transport, meta: ConnectionMeta | undefined): void {
  const registry = useNodeRegistryStore.getState();
  registry.attachFc(id, id);
  registry.updateConnection(id, {
    ...(meta?.type === "websocket" ? { transport: meta.type, mavlinkUrl: meta.url } : {}),
    fcConnected: true,
    // From the transport rather than assumed from the connection: on the relay
    // the FC can be attached and talking while the send lane is refused.
    canCommand: transport.canCommand,
  });
}

/**
 * A session ended. A row with no presence anchor (a direct FC) is then removed
 * and its fleet card disappears; an anchored row stays and reverts to "flight
 * controller not connected". Safe when the row is already gone.
 */
export function detachSession(id: string): void {
  const registry = useNodeRegistryStore.getState();
  registry.updateConnection(id, { fcConnected: false });
  registry.detachFc(id);
}
