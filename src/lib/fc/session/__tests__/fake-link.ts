/**
 * The far end of a flight-controller link, for the session tests: a WebSocket
 * server that opens or refuses, and an adapter over whatever transport was
 * dialled whose vehicle can go silent.
 *
 * @license GPL-3.0-only
 */

import { MockProtocol } from "@/mock/mock-protocol";
import type { Transport, VehicleInfo } from "@/lib/protocol/types";

/** Whether a dial opens. */
type Gate = (protocols: string[]) => boolean;

export class FakeSocket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static all: FakeSocket[] = [];
  static gate: Gate = () => true;

  readyState = 0;
  bufferedAmount = 0;
  binaryType = "";
  readonly protocols: string[];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string, protocols?: string | string[]) {
    this.protocols = protocols === undefined ? [] : [protocols].flat();
    FakeSocket.all.push(this);
    const opens = FakeSocket.gate(this.protocols);
    queueMicrotask(() => {
      if (opens) this.accept();
      else this.drop();
    });
  }

  send(): void {}

  close(): void {
    this.readyState = 3;
  }

  /** The far end closed it. */
  drop(): void {
    this.readyState = 3;
    this.onclose?.();
  }

  private accept(): void {
    if (this.readyState !== 0) return;
    this.readyState = 1;
    this.onopen?.();
  }

  static reset(): void {
    FakeSocket.all = [];
    FakeSocket.gate = () => true;
  }
}

export const SYSTEM_ID = 7;

/** A flight controller that answers on any transport it is connected over. */
export class LinkedProtocol extends MockProtocol {
  static last: LinkedProtocol;
  commandTransport: Transport | null = null;
  private readonly silent = new Set<() => void>();

  constructor() {
    super();
    LinkedProtocol.last = this;
  }

  override async connect(transport: Transport): Promise<VehicleInfo> {
    const info = await super.connect(transport);
    this.commandTransport = transport;
    transport.on("close", () => void super.disconnect());
    return { ...info, systemId: SYSTEM_ID };
  }

  override async disconnect(): Promise<void> {
    await super.disconnect();
    await this.commandTransport?.disconnect();
  }

  override onLinkLost = (cb: () => void): (() => void) => {
    this.silent.add(cb);
    return () => void this.silent.delete(cb);
  };

  /** The vehicle's heartbeats stop while its socket stays open. */
  goSilent(): void {
    for (const cb of this.silent) cb();
  }
}
