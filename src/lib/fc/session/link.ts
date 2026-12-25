/**
 * @module fc/session/link
 * @description What a kind of flight-controller link tells the session
 * supervisor: which vehicles it reaches, how each is dialled, and what it now
 * knows about a session that is open. When to dial, redial, stop and give up
 * is the supervisor's alone.
 * @license GPL-3.0-only
 */

import type { ConnectionMeta } from "@/lib/connection-meta";
import { protocolEnv } from "@/lib/fc/protocol-env";
import { createFcAdapter } from "@/lib/protocol/select-fc-adapter";
import type { DroneProtocol, Transport, VehicleInfo } from "@/lib/protocol/types";

/** A dialled link whose flight controller answered, ready for the drone manager. */
export interface OpenedLink {
  protocol: DroneProtocol;
  transport: Transport;
  vehicleInfo: VehicleInfo;
  name: string;
  meta: ConnectionMeta;
}

/**
 * What the facts known now ask of a link:
 *   - `dial`: keep a session open, and open one that is missing;
 *   - `hold`: nothing speaks against an open session, but a missing one is not
 *     dialled;
 *   - `end`: evidence that an open session must close;
 *   - `lose`: the same for a vehicle that may be flying, whose row must say so.
 */
export type FcLinkWant = "dial" | "hold" | "end" | "lose";

/** One vehicle a link reaches. */
export interface FcLink {
  /** The drone manager's id for its session. */
  id: string;
  /** The facts whose change makes it another link: a dial in flight for the
   * old one is abandoned, and a refusal no longer stands. */
  key: string;
  want: FcLinkWant;
  /** The operator has this node open. */
  focused: boolean;
  /** The pairing the link rests on. A new one lifts an operator's disconnect. */
  pairKey: string | null;
  session: { ownsFleetRow: boolean; autoSelect: boolean };
  /** Set on a link with no node behind it: what to call the drone, and where it
   * goes. An operator's own connect to the same place supersedes it. */
  direct?: { name: string; endpoint: ConnectionMeta };
  /** One dial. Null when it did not open, `refused` when dialling the same
   * link again cannot help. Leaves nothing open but what it returns. */
  dial(cancelled: () => boolean): Promise<OpenedLink | "refused" | null>;
}

/** A source of links that names them from the stores. */
export interface FcLinkKind<L extends FcLink = FcLink> {
  /** Call `changed` when a fact behind `links` may have changed. */
  subscribe(changed: () => void): () => void;
  /**
   * Every vehicle this kind reaches now, `held` being those with an open
   * session. A held one it leaves out has ended. Null while the kind is not in
   * use, which leaves everything as it is.
   */
  links(held: ReadonlyMap<string, L>): readonly L[] | null;
  /** Called every few seconds with the ids of the open sessions. */
  tick?(held: readonly string[]): void;
  /** A session was closed on this kind's evidence. */
  ended?(id: string): void;
}

/**
 * Run the flight-controller handshake over an open transport, with the adapter
 * for the FC family `fcVariant` names: MSP for Betaflight and iNav, MAVLink
 * for the rest. A handshake that fails, or a vehicle `expected` does not
 * accept, closes the transport: a leaked UDP listener keeps its port bound and
 * wedges the next dial.
 */
export async function handshake(
  transport: Transport,
  fcVariant: string | undefined,
  expected: (vehicle: VehicleInfo) => boolean = () => true,
): Promise<{ protocol: DroneProtocol; vehicleInfo: VehicleInfo }> {
  try {
    const protocol = await createFcAdapter(fcVariant, protocolEnv);
    const vehicleInfo = await protocol.connect(transport);
    if (expected(vehicleInfo)) return { protocol, vehicleInfo };
    await protocol.disconnect().catch(() => {});
    throw new Error("The link answered as a different vehicle");
  } catch (err) {
    await transport.disconnect().catch(() => {});
    throw err;
  }
}

/** Call `changed` when any of the values `pick` reads from `store` changes. */
export function onChange<S>(
  store: { getState(): S; subscribe(listener: (state: S) => void): () => void },
  pick: (state: S) => readonly unknown[],
  changed: () => void,
): () => void {
  let last = pick(store.getState());
  return store.subscribe((state) => {
    const next = pick(state);
    if (next.every((value, i) => Object.is(value, last[i]))) return;
    last = next;
    changed();
  });
}
