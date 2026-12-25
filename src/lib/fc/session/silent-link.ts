/**
 * @module fc/session/silent-link
 * @description What happens to an open session's socket when the vehicle goes
 * silent. The bytes a quiet connection still holds are commands and sticks the
 * operator has been told timed out; delivered when the network comes back, they
 * would act on a vehicle nobody is commanding. So the connection is dropped at
 * link loss and dialled again, under the same session: the drone keeps its
 * link-lost state until the vehicle's heartbeat returns.
 *
 * Dialling stops after {@link SILENT_WINDOW_MS}. The transport is then closed,
 * which ends the session, and the supervisor dials a new one.
 * @license GPL-3.0-only
 */

import type { DroneProtocol, Transport } from "@/lib/protocol/types";
import { redial } from "./redial";

/** How long one link loss is redialled before the session is given up. */
export const SILENT_WINDOW_MS = 30_000;

/** Redial `protocol`'s sockets at link loss; returns the teardown. */
export function redialSilentLink(protocol: DroneProtocol): () => void {
  /** The transports being dialled again, with the cancel of each. */
  const redialling = new Map<Transport, () => void>();

  const start = (transport: Transport) => {
    // Listed before the first dial, which drops the socket at once.
    redialling.set(transport, () => {});
    const cancel = redial(
      async () => {
        try {
          await transport.redial?.();
        } catch {
          return false;
        }
        redialling.delete(transport);
        return true;
      },
      {
        windowMs: SILENT_WINDOW_MS,
        onGiveUp: () => {
          redialling.delete(transport);
          void transport.disconnect();
        },
      },
    );
    redialling.set(transport, cancel);
  };

  const off = protocol.onLinkLost?.(() => {
    // Dropping one link hands the command role to the next, which is as silent.
    for (;;) {
      const transport = protocol.commandTransport;
      if (!transport?.redial || redialling.has(transport)) return;
      start(transport);
    }
  });

  return () => {
    off?.();
    const dialling = [...redialling];
    redialling.clear();
    for (const [transport, cancel] of dialling) {
      cancel();
      void transport.disconnect();
    }
  };
}
