/**
 * A TCP peer that stops reading must not collect a queue of old stick frames:
 * above a small unsent mark frames wait in the bounded backlog, where only the
 * newest stick frame survives, and they go out in order once bytes drain.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";

const { handlers, sockets } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  sockets: [] as unknown[],
}));

vi.mock("electron", () => ({
  app: { isPackaged: true },
  ipcMain: {
    handle: (c: string, h: (...args: unknown[]) => unknown) => handlers.set(c, h),
    on: (c: string, h: (...args: unknown[]) => unknown) => handlers.set(c, h),
  },
  BrowserWindow: class {},
}));

/** A socket whose bytes leave only when the test drains them. */
class StalledSocket extends EventEmitter {
  destroyed = false;
  writableLength = 0;
  written: Uint8Array[] = [];
  private callbacks: Array<() => void> = [];
  setNoDelay(): void {}
  setTimeout(): void {}
  write(data: Uint8Array, cb: () => void): boolean {
    this.written.push(data);
    this.writableLength += data.byteLength;
    this.callbacks.push(cb);
    return true;
  }
  destroy(): void {
    this.destroyed = true;
  }
  drain(): void {
    this.writableLength = 0;
    for (const cb of this.callbacks.splice(0)) cb();
  }
}

vi.mock("node:net", () => {
  const createConnection = () => {
    const socket = new StalledSocket();
    sockets.push(socket);
    queueMicrotask(() => socket.emit("connect"));
    return socket;
  };
  return { default: { createConnection }, createConnection };
});

import { closeAllSockets, setupNetSockets } from "../../../electron/net-sockets";
import { SEND_BACKLOG_MAX_FRAMES } from "../../../electron/send-backlog";

const APP_PORT = 3123;
const frame = { url: `http://127.0.0.1:${APP_PORT}/` };
const webContents = { mainFrame: frame, on: () => {}, send: () => {} };
const event = { sender: webContents, senderFrame: frame };

const stick = (n: number) => Uint8Array.of(0xfe, 0, 0, 0, 0, 69, n);
const command = (n: number) => Uint8Array.of(0xfe, 0, 0, 0, 0, 76, n);

describe("desktop TCP send", () => {
  let socket: StalledSocket;
  let send: (data: Uint8Array) => void;

  beforeEach(async () => {
    setupNetSockets(
      { isDestroyed: () => false, on: () => {}, webContents } as unknown as Parameters<typeof setupNetSockets>[0],
      APP_PORT,
    );
    const { id } = (await handlers.get("net:open")!(event, { proto: "tcp", host: "127.0.0.1", port: 5760 })) as { id: string };
    socket = sockets.at(-1) as StalledSocket;
    send = (data) => void handlers.get("net:send")!(event, id, data);
  });

  afterEach(() => closeAllSockets("test teardown"));

  it("holds frames while the peer is stalled and sends only the newest stick", () => {
    send(new Uint8Array(600));
    for (let n = 1; n <= 50; n++) send(stick(n));
    send(command(1));
    send(stick(51));
    expect(socket.written).toHaveLength(1);

    socket.drain();
    expect(socket.written.slice(1)).toEqual([stick(51), command(1)]);
  });

  it("bounds what it holds", () => {
    send(new Uint8Array(600));
    for (let n = 0; n < SEND_BACKLOG_MAX_FRAMES + 20; n++) send(command(n));
    socket.drain();
    expect(socket.written).toHaveLength(1 + SEND_BACKLOG_MAX_FRAMES);
  });
});
