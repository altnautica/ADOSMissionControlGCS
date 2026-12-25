// @vitest-environment node
/**
 * The embedded server's process: started again on its own port when it exits,
 * ended for good on quit, and gone when the app's process is gone.
 *
 * @license GPL-3.0-only
 */

import type * as ChildProcessModule from "child_process";
import { EventEmitter, once } from "events";
import fs from "fs";
import http from "http";
import type { AddressInfo } from "net";
import os from "os";
import path from "path";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { fork } = vi.hoisted(() => ({ fork: vi.fn() }));

vi.mock("child_process", async (original) => {
  const actual = await original<typeof ChildProcessModule>();
  return { ...actual, default: { ...actual, fork }, fork };
});
vi.mock("electron", () => ({ app: { isPackaged: true } }));

import { startServer, stopServer } from "../../../electron/server";
import { SERVER_RESTART_DELAY_MS } from "../../../electron/server-supervisor";

class FakeChild extends EventEmitter {
  pid: number | undefined = 1;
  kill = vi.fn(() => {
    this.emit("exit", null);
    return true;
  });
}

let resources: string;
let page: http.Server;
let port: number;
let children: FakeChild[];

beforeEach(async () => {
  resources = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-server-"));
  fs.mkdirSync(path.join(resources, "standalone", ".next", "static"), { recursive: true });
  fs.writeFileSync(path.join(resources, "standalone", "server.js"), "");
  Object.assign(process, { resourcesPath: resources });
  page = http.createServer((_req, res) => res.setHeader("connection", "close").end("ok"));
  await new Promise<void>((resolve) => page.listen(0, "127.0.0.1", resolve));
  port = (page.address() as AddressInfo).port;
  children = [];
  fork.mockReset().mockImplementation(() => {
    const child = new FakeChild();
    children.push(child);
    return child;
  });
  for (const level of ["log", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(async () => {
  await stopServer();
  await new Promise((resolve) => page.close(resolve));
  fs.rmSync(resources, { recursive: true });
  vi.restoreAllMocks();
});

describe("startServer", () => {
  it("starts an exited server again on the same port, after the delay, every time", async () => {
    await startServer(port);
    vi.useFakeTimers();
    for (let i = 1; i <= 4; i += 1) {
      children.at(-1)!.emit("exit", 1);
      vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS - 1);
      expect(children).toHaveLength(i);
      vi.advanceTimersByTime(1);
      expect(children).toHaveLength(i + 1);
    }
    const ports = fork.mock.calls.map(([, , options]) => options.env.PORT);
    expect(new Set(ports)).toEqual(new Set([String(port)]));
  });

  it("tries again when the restart itself cannot be spawned", async () => {
    await startServer(port);
    vi.useFakeTimers();
    fork.mockImplementationOnce(() => {
      throw new Error("EAGAIN");
    });
    children[0].emit("exit", 1);
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS);
    expect(children).toHaveLength(1);
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS);
    expect(children).toHaveLength(2);
  });

  it("starts one replacement when a failed spawn reports more than once", async () => {
    await startServer(port);
    vi.useFakeTimers();
    children[0].pid = undefined;
    children[0].emit("error", new Error("ENOENT"));
    children[0].emit("exit", -2);
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS * 3);
    expect(children).toHaveLength(2);
  });

  it("fails the start, without a restart, when the server exits before it answers", async () => {
    page.removeAllListeners("request");
    page.on("request", (_req, res) => {
      res.statusCode = 503;
      res.setHeader("connection", "close").end();
    });
    const started = startServer(port);
    children[0].emit("exit", 1);
    vi.useFakeTimers();
    await expect(started).rejects.toThrow("exited with code 1");
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS * 3);
    expect(children).toHaveLength(1);
  });
});

describe("stopServer", () => {
  it("ends the server and starts it no more", async () => {
    await startServer(port);
    vi.useFakeTimers();
    await stopServer();
    expect(children[0].kill).toHaveBeenCalledWith("SIGTERM");
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS * 3);
    expect(children).toHaveLength(1);
  });

  it("cancels a restart that is waiting", async () => {
    await startServer(port);
    vi.useFakeTimers();
    children[0].emit("exit", 1);
    await stopServer();
    vi.advanceTimersByTime(SERVER_RESTART_DELAY_MS * 3);
    expect(children).toHaveLength(1);
  });
});

describe("server child guard", () => {
  /** Run `script` in a real process with the guard preloaded. */
  async function forkGuarded(script: string) {
    const source = fs.readFileSync(path.resolve("electron/server-child-guard.ts"), "utf8");
    const guard = path.join(resources, "guard.cjs");
    const target = path.join(resources, "target.cjs");
    fs.writeFileSync(guard, ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }));
    fs.writeFileSync(target, script);
    const real = await vi.importActual<typeof ChildProcessModule>("child_process");
    return real.fork(target, [], { execArgv: ["-r", guard], stdio: "ignore" });
  }

  it("ends the server when the channel to the app closes", async () => {
    const child = await forkGuarded("setInterval(() => {}, 1000); process.send('up');");
    await once(child, "message");
    child.disconnect();
    expect((await once(child, "exit"))[0]).toBe(0);
  }, 30_000);

  it("does not keep a finished process alive", async () => {
    const child = await forkGuarded("process.exitCode = 7;");
    expect((await once(child, "exit"))[0]).toBe(7);
  }, 30_000);
});
