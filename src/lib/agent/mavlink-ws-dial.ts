/**
 * @module agent/mavlink-ws-dial
 * @description What every dial of an agent's MAVLink WebSocket shares: the
 * address this page may use, the one-shot ticket, and the deadline.
 * @license GPL-3.0-only
 */

import { WS_TICKET_PROTOCOL } from "@/lib/api/ground-station/ws-ticket";
import { mintWsTicket } from "@/lib/api/ground-station/ws-ticket-mint";
import { wsTargetRoute } from "@/lib/nodes/target-reach";
import type { Transport } from "@/lib/protocol/types";

/**
 * Force a ws:// URL to wss:// when this page cannot dial it plain (see
 * `wsTargetRoute`), so the authenticated dial isn't blocked as mixed content.
 * Returns null on a malformed URL so the caller can skip the dial.
 */
export function secureWsUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol === "ws:" && wsTargetRoute(url) === "blocked") u.protocol = "wss:";
    return u.toString();
  } catch {
    return null;
  }
}

/** Mints the subprotocols of one dial. A ticket is spent by the dial that
 * carries it, so each needs its own. Null when the agent issues none. */
export function ticketMint(agent: { baseUrl: string; apiKey: string }): () => Promise<string[] | null> {
  return async () => {
    const ticket = await mintWsTicket(agent, "gs.mavlink_ws");
    return ticket ? [WS_TICKET_PROTOCOL, ticket] : null;
  };
}

/** Connect `transport`, or fail after `timeoutMs`. A failed connect closes it:
 * the socket underneath may still open on a slow agent, with no owner. */
export async function connectWithin(timeoutMs: number, transport: Transport, ...args: unknown[]): Promise<void> {
  const timeout = Promise.withResolvers<never>();
  const timer = setTimeout(() => timeout.reject(new Error("timeout")), timeoutMs);
  try {
    await Promise.race([transport.connect(...args), timeout.promise]);
  } catch (err) {
    await transport.disconnect().catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
