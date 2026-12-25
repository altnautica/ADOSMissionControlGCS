// @vitest-environment node
/**
 * The desktop app's one port: what holds it when it is busy, and asking the
 * operator until it is free or they quit.
 *
 * @license GPL-3.0-only
 */

import http from "http";
import net, { type AddressInfo } from "net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claimPort, probePort } from "../../../electron/server-port";

const open: net.Server[] = [];

async function listen<T extends net.Server>(server: T): Promise<number> {
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

function close(server: net.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

function page(title: string): http.Server {
  return http.createServer((_req, res) => {
    res.setHeader("connection", "close");
    res.end(`<html><head><title>${title}</title></head></html>`);
  });
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(open.splice(0).map((s) => (s.listening ? close(s) : undefined)));
});

describe("probePort", () => {
  it("tells another copy of the app from another program", async () => {
    expect(await probePort(await listen(page("ADOS Mission Control")))).toBe("this-app");
    expect(await probePort(await listen(page("Something else")))).toBe("other-program");
  });

  it("calls a listener that does not speak HTTP another program", async () => {
    const port = await listen(net.createServer((socket) => socket.destroy()));
    expect(await probePort(port)).toBe("other-program");
  });

  it("reports a port the operating system refuses", async () => {
    vi.spyOn(net.Server.prototype, "listen").mockImplementation(function (this: net.Server) {
      queueMicrotask(() => this.emit("error", Object.assign(new Error("denied"), { code: "EACCES" })));
      return this;
    });
    expect(await probePort(4000)).toBe("denied");
  });
});

describe("claimPort", () => {
  it("does not ask when the port is free, and leaves it free", async () => {
    const holder = page("x");
    const port = await listen(holder);
    await close(holder);
    const ask = vi.fn(async () => false);
    expect(await claimPort(port, ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(await probePort(port)).toBeNull();
  });

  it("asks on every busy look and goes on once the port is free", async () => {
    const holder = page("ADOS Mission Control");
    const port = await listen(holder);
    const ask = vi.fn(async () => {
      if (ask.mock.calls.length === 2) await close(holder);
      return true;
    });
    expect(await claimPort(port, ask)).toBe(true);
    expect(ask.mock.calls).toEqual([["this-app"], ["this-app"]]);
  });

  it("gives up when the operator quits", async () => {
    const port = await listen(page("Something else"));
    const ask = vi.fn(async () => false);
    expect(await claimPort(port, ask)).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
