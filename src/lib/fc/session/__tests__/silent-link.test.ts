/**
 * @license GPL-3.0-only
 *
 * At link loss the socket that still holds undelivered commands is dropped and
 * dialled again under the same session, and given up after a bounded window.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REDIAL_MS } from "../redial";
import { SILENT_WINDOW_MS, redialSilentLink } from "../silent-link";
import { SystemIdFilterTransport } from "@/lib/agent/relayed-sysid-filter";
import { SigningTransport } from "@/lib/protocol/signing-transport";
import { NetMavlinkTransport } from "@/lib/protocol/transport/net-mavlink";
import { WebSocketTransport } from "@/lib/protocol/transport/websocket";
import { testProtocolEnv } from "../../../../../tests/helpers/protocol-env";
import type { DroneProtocol, Transport } from "@/lib/protocol/types";

class FakeSocket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static all: FakeSocket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string, readonly protocols?: string | string[]) {
    FakeSocket.all.push(this);
  }
  send(data: Uint8Array): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  accept(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  refuse(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

const URL = "ws://192.168.1.50:8765/";
const last = () => FakeSocket.all.at(-1)!;

async function connected(renew?: () => Promise<string[] | null>): Promise<WebSocketTransport> {
  const transport = new WebSocketTransport();
  const dial = transport.connect(URL, ["ticket", "one"], renew);
  last().accept();
  await dial;
  return transport;
}

/** The two members the module reads, over one transport. */
function session(transport: Transport) {
  let lose = () => {};
  const protocol = {
    commandTransport: transport,
    onLinkLost: (cb: () => void) => {
      lose = cb;
      return () => {
        lose = () => {};
      };
    },
  } as Partial<DroneProtocol> as DroneProtocol;
  const stop = redialSilentLink(protocol);
  return { stop, lose: () => lose() };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a WebSocket link that is lost", () => {
  it("drops the old socket and carries on over a new one, with a fresh ticket and no close", async () => {
    const transport = await connected(async () => ["ticket", "two"]);
    const closed = vi.fn();
    const data = vi.fn();
    transport.on("close", closed);
    transport.on("data", data);
    const first = last();

    session(transport).lose();
    expect(first.readyState).toBe(3);
    expect(transport.isConnected).toBe(false);
    transport.send(Uint8Array.of(1));
    await vi.advanceTimersByTimeAsync(0);

    const second = last();
    expect(second).not.toBe(first);
    expect(second.protocols).toEqual(["ticket", "two"]);
    second.accept();
    await vi.advanceTimersByTimeAsync(0);
    expect(transport.isConnected).toBe(true);
    transport.send(Uint8Array.of(2));
    second.onmessage?.({ data: Uint8Array.of(9).buffer });

    expect(first.sent).toEqual([]);
    expect(second.sent).toEqual([Uint8Array.of(2)]);
    expect(data).toHaveBeenCalledWith(Uint8Array.of(9));
    expect(closed).not.toHaveBeenCalled();
  });

  it("retries a refused dial, then closes the transport once the window is over", async () => {
    const transport = await connected();
    const closed = vi.fn();
    transport.on("close", closed);
    session(transport).lose();

    for (let t = 0; t < SILENT_WINDOW_MS; t += REDIAL_MS) {
      await vi.advanceTimersByTimeAsync(0);
      last().refuse();
      expect(closed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(REDIAL_MS);
    }
    last().refuse();
    await vi.advanceTimersByTimeAsync(0);
    expect(closed).toHaveBeenCalledTimes(1);

    const dials = FakeSocket.all.length;
    await vi.advanceTimersByTimeAsync(SILENT_WINDOW_MS);
    expect(FakeSocket.all).toHaveLength(dials);
  });

  it("stops dialling when the session ends mid-redial", async () => {
    const transport = await connected();
    const s = session(transport);
    s.lose();
    await vi.advanceTimersByTimeAsync(0);
    s.stop();
    expect(last().readyState).toBe(3);
    const dials = FakeSocket.all.length;
    await vi.advanceTimersByTimeAsync(SILENT_WINDOW_MS);
    expect(FakeSocket.all).toHaveLength(dials);
    expect(transport.isConnected).toBe(false);
  });

  it("reaches the socket through the signing and relay wrappers", async () => {
    const transport = await connected();
    session(new SigningTransport(new SystemIdFilterTransport(transport, 1), () => null)).lose();
    expect(FakeSocket.all[0].readyState).toBe(3);
  });
});

describe("the desktop app's native link", () => {
  function nativeNet() {
    let opened = 0;
    const net = {
      open: vi.fn(async () => ({ id: `s${++opened}` })),
      close: vi.fn(async () => {}),
      send: vi.fn(),
      onData: () => () => {},
      onClose: () => () => {},
      onPeer: () => () => {},
    };
    vi.stubGlobal("electronAPI", { isElectron: true, net });
    return net;
  }

  it("replaces a TCP socket", async () => {
    const net = nativeNet();
    const transport = new NetMavlinkTransport("tcp", testProtocolEnv.diagnostics);
    await transport.connect({ proto: "tcp", host: "127.0.0.1", port: 5760 });
    session(transport).lose();
    await vi.advanceTimersByTimeAsync(0);
    expect(net.close).toHaveBeenCalledWith("s1");
    expect(net.open).toHaveBeenCalledTimes(2);
    transport.send(Uint8Array.of(7));
    expect(net.send).toHaveBeenCalledWith("s2", Uint8Array.of(7));
  });

  it("leaves a UDP socket alone", async () => {
    const net = nativeNet();
    const transport = new NetMavlinkTransport("udp", testProtocolEnv.diagnostics);
    await transport.connect({ proto: "udp", host: "0.0.0.0", port: 14550 });
    session(transport).lose();
    await vi.advanceTimersByTimeAsync(0);
    expect(net.close).not.toHaveBeenCalled();
    expect(transport.isConnected).toBe(true);
  });
});
