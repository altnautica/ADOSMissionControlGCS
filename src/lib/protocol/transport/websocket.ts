/**
 * WebSocket transport for mavlink-router / SITL connections.
 * Works in both browser and Node.js environments.
 */

import type { Transport } from "../types";
import { enqueueFrame } from "../../../../electron/send-backlog";

/** A dial that has not opened by then never will on a black-holed host. */
const CONNECT_TIMEOUT_MS = 10_000;
/**
 * Bytes the browser may hold unsent before frames wait in the bounded
 * backlog instead, where stick frames coalesce. Small, so a congested link
 * delays pilot input by a few frames, not seconds.
 */
const BUFFERED_HIGH_WATER = 512;
/** Retry cadence for draining the backlog while the browser buffer is full. */
const DRAIN_INTERVAL_MS = 10;

type TransportEventMap = {
  data: Uint8Array;
  close: void;
  error: Error;
};

/** Subprotocols for a fresh dial, or null when none could be had. */
export type RenewProtocols = () => Promise<string | string[] | null>;

interface WebSocketEndpoint {
  url: string;
  protocols: string | string[] | undefined;
  renewProtocols: RenewProtocols | undefined;
}

export class WebSocketTransport implements Transport {
  readonly type = "websocket" as const;
  /**
   * A direct link: bytes written here go to the flight controller over this
   * connection, so a command that leaves is a command that arrives.
   */
  readonly canCommand = true;

  private ws: WebSocket | null = null;
  private _connected = false;
  private _disconnecting = false;
  /** What `connect` dialled, for `redial`. */
  private endpoint: WebSocketEndpoint | null = null;
  /** From the start of a redial until it connects or the transport is closed. */
  private redialling = false;
  /** Rejects the dial in flight, so a disconnect never leaves connect() pending. */
  private failDial: ((err: Error) => void) | null = null;
  private backlog: Uint8Array[] = [];
  private drainTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners: Map<
    keyof TransportEventMap,
    Set<(data: never) => void>
  > = new Map();

  get isConnected(): boolean {
    return this._connected;
  }

  /**
   * Connect to a WebSocket endpoint.
   * @param url — WebSocket URL, e.g. "ws://localhost:14550"
   * @param protocols — optional WebSocket subprotocol(s). The authenticated
   *   agent MAVLink endpoint gates the upgrade on a ticket carried as a
   *   subprotocol value; callers that have minted a ticket pass it here.
   *   Omitting it preserves the unauthenticated dial against legacy proxies.
   * @param renewProtocols — mints the subprotocols of each later `redial`,
   *   for a ticket that is spent by one dial.
   */
  async connect(
    url: string,
    protocols?: string | string[],
    renewProtocols?: RenewProtocols,
  ): Promise<void> {
    if (this._connected || this.redialling) {
      throw new Error("Already connected");
    }
    this.endpoint = { url, protocols, renewProtocols };
    return this.dial(url, protocols);
  }

  /** See {@link Transport.redial}. */
  async redial(): Promise<void> {
    const endpoint = this.endpoint;
    if (!endpoint || (!this._connected && !this.redialling)) throw new Error("Not connected");
    this.redialling = true;
    this.dropSocket();
    let protocols: string | string[] | null | undefined = endpoint.protocols;
    if (endpoint.renewProtocols) {
      protocols = await endpoint.renewProtocols();
      if (protocols === null) throw new Error("No credential for the redial");
    }
    if (!this.redialling) throw new Error("Disconnected before the WebSocket opened");
    await this.dial(endpoint.url, protocols);
    this.redialling = false;
  }

  private dial(url: string, protocols?: string | string[]): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      try {
        this.ws =
          protocols !== undefined
            ? new WebSocket(url, protocols)
            : new WebSocket(url);
        this.ws.binaryType = "arraybuffer";
      } catch (err) {
        reject(err);
        return;
      }
      const ws = this.ws;
      this.failDial = (err) => {
        clearTimeout(timeout);
        reject(err);
      };
      const timeout = setTimeout(() => {
        if (this._connected || this.ws !== ws) return;
        this.failDial = null;
        ws.onopen = null; ws.onerror = null; ws.onclose = null; ws.onmessage = null;
        ws.close();
        this.ws = null;
        reject(new Error(`WebSocket did not open within ${CONNECT_TIMEOUT_MS / 1000} s`));
      }, CONNECT_TIMEOUT_MS);

      this.ws.onopen = () => {
        clearTimeout(timeout);
        this._connected = true;
        this.failDial = null;
        resolve();
      };

      this.ws.onerror = (ev) => {
        const error = new Error(
          "WebSocket error" + ("message" in ev ? `: ${(ev as ErrorEvent).message}` : "")
        );
        if (!this._connected) {
          // Connection failed
          this.failDial?.(error);
          this.failDial = null;
        } else {
          this.emit("error", error);
        }
      };

      this.ws.onmessage = (ev: MessageEvent) => {
        if (ev.data instanceof ArrayBuffer) {
          this.emit("data", new Uint8Array(ev.data));
        }
      };

      this.ws.onclose = () => {
        const wasConnected = this._connected;
        this.failDial?.(new Error("WebSocket closed before it opened"));
        this.failDial = null;
        this._connected = false;
        this.ws = null;
        this.dropBacklog();
        if (wasConnected && !this._disconnecting) {
          this.emit("close", undefined as never);
        }
      };
    });
  }

  /**
   * Send raw bytes over WebSocket. While the browser buffer is above its
   * high-water mark, frames wait in a bounded backlog where stick frames
   * coalesce; a full backlog refuses the send.
   */
  send(data: Uint8Array): void {
    // Lost with the connection being replaced, like a frame on a lossy link:
    // a transfer's own retry sends it again.
    if (this.redialling) return;
    if (!this._connected || !this.ws) {
      throw new Error("Not connected");
    }
    if (this.backlog.length === 0 && !(this.ws.bufferedAmount > BUFFERED_HIGH_WATER)) {
      this.ws.send(data);
      return;
    }
    enqueueFrame(this.backlog, data, "WebSocket");
    this.scheduleDrain();
  }

  private scheduleDrain(): void {
    if (this.drainTimer !== null) return;
    this.drainTimer = setTimeout(() => {
      this.drainTimer = null;
      const ws = this.ws;
      if (!ws || !this._connected) return;
      while (this.backlog.length > 0 && !(ws.bufferedAmount > BUFFERED_HIGH_WATER)) {
        ws.send(this.backlog.shift()!);
      }
      if (this.backlog.length > 0) this.scheduleDrain();
    }, DRAIN_INTERVAL_MS);
  }

  private dropBacklog(): void {
    clearTimeout(this.drainTimer ?? undefined);
    this.drainTimer = null;
    this.backlog = [];
  }

  /** Close the socket, if any, without reporting it, and forget its frames. */
  private dropSocket(): void {
    this._connected = false;
    this.dropBacklog();
    const ws = this.ws;
    if (!ws) return;
    this.ws = null;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
  }

  /** Close the WebSocket connection. Idempotent — safe to call multiple times. */
  async disconnect(): Promise<void> {
    if (this._disconnecting) return;
    if (!this.ws && !this.redialling) return;

    this._disconnecting = true;
    this.redialling = false;
    this.dropSocket();
    this.failDial?.(new Error("Disconnected before the WebSocket opened"));
    this.failDial = null;
    this._disconnecting = false;
    this.emit("close", undefined as never);
  }

  on<K extends keyof TransportEventMap>(
    event: K,
    handler: (data: TransportEventMap[K]) => void
  ): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler as (data: never) => void);
  }

  off<K extends keyof TransportEventMap>(
    event: K,
    handler: (data: TransportEventMap[K]) => void
  ): void {
    this.listeners.get(event)?.delete(handler as (data: never) => void);
  }

  private emit<K extends keyof TransportEventMap>(
    event: K,
    data: TransportEventMap[K]
  ): void {
    const handlers = this.listeners.get(event);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        (handler as (data: TransportEventMap[K]) => void)(data);
      } catch {
        // Don't let listener errors crash the transport
      }
    }
  }
}
