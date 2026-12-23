/**
 * @license GPL-3.0-only
 *
 * The controller, transmitter and mesh writes an armed vehicle refuses carry
 * the operator's override in the query, where the agent reads it, and only
 * after the operator gave it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import { setMeshConfig, setMeshGatewayPreference } from "../mesh";
import { forgetBluetooth, setGroundRc, setPrimaryGamepad } from "../peripherals";

const CTX = { baseUrl: "http://gs.example.test", apiKey: null };
const WRITES: [string, (opts?: ArmedOverrideOptions) => Promise<unknown>][] = [
  ["primary gamepad", (o) => setPrimaryGamepad(CTX, "js0", o)],
  ["Bluetooth forget", (o) => forgetBluetooth(CTX, "02:00:5e:00:00:01", o)],
  ["RC input", (o) => setGroundRc(CTX, { mode: "off" } as never, o)],
  ["mesh config", (o) => setMeshConfig(CTX, {} as never, o)],
  ["mesh gateway", (o) => setMeshGatewayPreference(CTX, { mode: "auto" } as never, o)],
];

let urls: string[] = [];
beforeEach(() => {
  urls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(String(url));
    return new Response('{"error":"E_ARMED","message":"Vehicle is armed","override":"force"}', { status: 409 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("armed override", () => {
  it.each(WRITES)("%s asks first, then resends with the override", async (_name, write) => {
    await expect(write()).rejects.toBeInstanceOf(AgentArmedRefusal);
    await expect(write({ force: true })).rejects.toBeInstanceOf(AgentArmedRefusal);
    expect(urls[0]).not.toContain("force");
    expect(urls[1]).toBe(`${urls[0]}?force=1`);
  });
});
