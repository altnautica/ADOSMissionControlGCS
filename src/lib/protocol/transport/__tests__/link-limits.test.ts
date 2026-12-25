/**
 * @license GPL-3.0-only
 *
 * A dial ended by the operator settles, and a serial port that stops taking
 * bytes refuses new frames instead of piling them up.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { STM32SerialFlasher } from "@/lib/firmware/stm32-serial";
import { enqueueFrame, SEND_BACKLOG_MAX_FRAMES } from "../../../../../electron/send-backlog";
import { WebSerialTransport } from "../webserial";
import { WebSocketTransport } from "../websocket";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("WebSocketTransport", () => {
  it("rejects connect() when disconnected before the socket opens", async () => {
    class SilentSocket {
      static OPEN = 1;
      static CONNECTING = 0;
      readyState = 0;
      close() {}
    }
    vi.stubGlobal("WebSocket", SilentSocket);
    const t = new WebSocketTransport();
    const dial = expect(t.connect("ws://192.0.2.1:1")).rejects.toThrow(/Disconnected/);
    await t.disconnect();
    await dial;
    expect(t.isConnected).toBe(false);
  });
});

describe("enqueueFrame", () => {
  it("takes a stick frame past a full backlog, and keeps only the newest", () => {
    const stick = (n: number) => Uint8Array.of(0xfe, 0, 0, 0, 0, 69, n);
    const backlog = Array.from({ length: SEND_BACKLOG_MAX_FRAMES }, (_, i) => Uint8Array.of(i));
    enqueueFrame(backlog, stick(1), "test");
    enqueueFrame(backlog, stick(2), "test");
    expect(backlog).toHaveLength(SEND_BACKLOG_MAX_FRAMES + 1);
    expect(backlog.at(-1)).toEqual(stick(2));
    expect(() => enqueueFrame(backlog, Uint8Array.of(1), "test")).toThrow(/backlog full/);
  });
});

/** A port whose writes settle only when the test says so. */
function serialPort() {
  const written: number[][] = [];
  const stall = Promise.withResolvers<void>();
  const port = {
    readable: new ReadableStream<Uint8Array>(),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        written.push(Array.from(chunk));
        return stall.promise;
      },
    }),
    open: async () => {},
    close: async () => {},
    getInfo: () => ({}),
  };
  return { port: port as unknown as SerialPort, written, recover: stall.resolve };
}

describe("WebSerialTransport backlog", () => {
  it("refuses frames once a stalled port has a full backlog, and drains in order when it recovers", async () => {
    const { port, written, recover } = serialPort();
    const t = new WebSerialTransport();
    await t.connectToPort(port, 115200);
    t.send(new Uint8Array(513));
    for (let i = 0; i < SEND_BACKLOG_MAX_FRAMES; i++) t.send(Uint8Array.of(i));
    expect(() => t.send(Uint8Array.of(99))).toThrow(/backlog full/);

    recover();
    await vi.waitFor(() => expect(written).toHaveLength(1 + SEND_BACKLOG_MAX_FRAMES));
    expect(written.slice(1).map((f) => f[0])).toEqual([...Array(SEND_BACKLOG_MAX_FRAMES).keys()]);
  });
});

describe("STM32SerialFlasher", () => {
  it("does not open the port when the flash was already canceled", async () => {
    const open = vi.fn();
    const flasher = new STM32SerialFlasher({ open } as unknown as SerialPort);
    const signal = AbortSignal.abort();
    await expect(flasher.flash({ blocks: [] } as never, () => {}, signal)).rejects.toThrow(/aborted/);
    expect(open).not.toHaveBeenCalled();
  });

  it("keeps bytes that arrive after a read timed out", async () => {
    const flasher = new STM32SerialFlasher({} as SerialPort);
    let push!: (r: { value: Uint8Array; done: boolean }) => void;
    const read = vi.fn(() => new Promise((resolve) => { push = resolve; }));
    Object.assign(flasher, { reader: { read } });
    const wait = (count: number, ms: number) =>
      (flasher as unknown as { waitForBytes(c: number, t: number): Promise<number[]> }).waitForBytes(count, ms);
    await expect(wait(1, 10)).rejects.toThrow(/timeout/);
    const next = wait(1, 1000);
    push({ value: Uint8Array.of(0x79), done: false });
    expect(await next).toEqual([0x79]);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
