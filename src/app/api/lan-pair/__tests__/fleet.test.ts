// @vitest-environment node
/**
 * The fleet proxy forwards the ground station's own fleet routes and nothing
 * else: the path and method are matched here before any request leaves.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../fleet/route";

const upstream = vi.fn();

beforeEach(() => {
  upstream.mockReset().mockImplementation(async () => new Response("{}"));
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => vi.unstubAllGlobals());

function send(call: Record<string, unknown>) {
  return POST(
    new Request("http://localhost:4000/api/lan-pair/fleet", {
      method: "POST",
      headers: { host: "localhost:4000", origin: "http://localhost:4000", "content-type": "application/json" },
      body: JSON.stringify({ host: "192.168.1.50", apiKey: "k", ...call }),
    }) as never,
  );
}

const BASE = "http://192.168.1.50:8080/api/v1/ground-station/fleet";

describe("fleet proxy", () => {
  it.each([
    ["GET", "members", undefined, `${BASE}/members`],
    ["PUT", "members/drone-0001", { name: "Alpha" }, `${BASE}/members/drone-0001`],
    ["POST", "members/drone-0001/move", { ap_id: "b" }, `${BASE}/members/drone-0001/move`],
    ["DELETE", "invite", undefined, `${BASE}/invite`],
    ["DELETE", "reserved/7", undefined, `${BASE}/reserved/7`],
  ])("forwards %s %s with the key", async (method, path, body, url) => {
    expect((await send({ method, path, body })).status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(url, expect.objectContaining({
      method,
      body: body && JSON.stringify(body),
      headers: expect.objectContaining({ "X-ADOS-Key": "k" }),
    }));
  });

  it("names the lease of a released focus or a forced removal, and passes no other query", async () => {
    await send({ method: "DELETE", path: "focus", query: { device_id: "drone-0001", holder: "mc:1", extra: "x" } });
    await send({ method: "DELETE", path: "members/drone-0001", query: { force: "true", extra: "x" } });
    await send({ method: "DELETE", path: "members/drone-0001", query: { force: "1&x=y" } });
    expect(upstream.mock.calls.map(([url]) => url)).toEqual([
      `${BASE}/focus?device_id=drone-0001&holder=mc%3A1`,
      `${BASE}/members/drone-0001?force=true`,
      `${BASE}/members/drone-0001`,
    ]);
  });

  // The station's own worst case of each call, in seconds.
  it.each([
    ["POST", "members/drone-0001/restart-video", 40],
    ["POST", "members/drone-0001/move", 50],
    ["POST", "rebalance", 24 * 8],
    ["DELETE", "members/drone-0001", 25],
  ])("waits longer for %s %s than the station can take", async (method, path, seconds) => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await send({ method, path });
    expect(timeout.mock.calls[0][0]).toBeGreaterThan(seconds * 1000);
    timeout.mockRestore();
  });

  it.each([
    ["POST", "join", 400],
    ["GET", "members/../../status", 400],
    ["GET", "members/a/b/c", 400],
    ["POST", "members/drone-0001/reboot", 400],
    ["DELETE", "reserved/7/x", 400],
    ["DELETE", "reserved/..", 400],
    ["GET", "constructor", 400],
    ["DELETE", "members", 405],
    ["GET", "tier", 405],
  ])("refuses %s %s before any request", async (method, path, status) => {
    expect((await send({ method, path })).status).toBe(status);
    expect(upstream).not.toHaveBeenCalled();
  });
});
