/**
 * @license GPL-3.0-only
 *
 * A call the agent may take long over is given longer than the agent's own
 * bound, so a slow success is never reported as a failure.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { AgentClient } from "@/lib/agent/client";
import { setRole } from "../mesh";
import { scanWifiClient } from "../network";
import { pairBluetooth, scanBluetooth } from "../peripherals";

const CTX = { baseUrl: "http://192.168.1.50:8080", apiKey: "k" };

let deadline: MockInstance<typeof AbortSignal.timeout>;

beforeEach(() => {
  deadline = vi.spyOn(AbortSignal, "timeout");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});

afterEach(() => {
  deadline.mockRestore();
  vi.unstubAllGlobals();
});

describe("deadlines above the agent's own bounds", () => {
  it.each([
    ["mesh role change", 60_000, () => setRole(CTX, "relay")],
    ["Bluetooth pairing", 50_000, () => pairBluetooth(CTX, "AA:BB:CC:DD:EE:FF")],
    ["a 10 s Bluetooth scan", 30_000, () => scanBluetooth(CTX, 10)],
    ["Wi-Fi scan", 45_000, () => scanWifiClient(CTX)],
    ["video tuning", 10_000, () => new AgentClient(CTX.baseUrl, CTX.apiKey).setVideoConfig({})],
  ])("%s", async (_name, agentBoundMs, call) => {
    await call();
    expect(deadline).toHaveBeenCalledTimes(1);
    expect(deadline.mock.calls[0][0]).toBeGreaterThan(agentBoundMs);
  });
});
