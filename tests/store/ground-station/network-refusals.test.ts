/**
 * @license GPL-3.0-only
 *
 * Ground-station network writes against real refusal bodies: an armed vehicle
 * and an access point holding the radio are two questions, asked and answered
 * apart.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroundStationApi } from "@/lib/api/ground-station-api";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import { useGroundStationStore } from "@/stores/ground-station-store";

const api = new GroundStationApi("http://gs.example:8080", "key");
const requests: Array<{ url: string; body: unknown }> = [];
let reply: { status: number; body: unknown };

const ARMED = { status: 409, body: { error: "E_ARMED", message: "Vehicle is armed", override: "force" } };
const AP_BUSY = {
  status: 409,
  body: {
    detail: { error: { code: "E_WLAN0_BUSY_AP_ACTIVE", message: "The access point is using the radio" } },
    needs_force: true,
  },
};

beforeEach(() => {
  requests.length = 0;
  useGroundStationStore.getState().reset();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("joinWifi", () => {
  it("does not raise the hotspot question when the vehicle is armed", async () => {
    reply = ARMED;
    await expect(useGroundStationStore.getState().joinWifi(api, "BenchNet", "pw")).rejects.toBeInstanceOf(
      AgentArmedRefusal,
    );
  });

  it("raises it when the access point holds the radio", async () => {
    reply = AP_BUSY;
    expect(await useGroundStationStore.getState().joinWifi(api, "BenchNet", "pw")).toEqual({
      joined: false,
      needsForce: true,
      error: "The access point is using the radio",
    });
  });

  it("answers each question on its own", async () => {
    reply = ARMED;
    const join = useGroundStationStore.getState().joinWifi;
    await join(api, "BenchNet", "pw", true).catch(() => undefined);
    await join(api, "BenchNet", "pw", false, { force: true }).catch(() => undefined);
    expect(requests.map((r) => [new URL(r.url).search, r.body])).toEqual([
      ["", { ssid: "BenchNet", passphrase: "pw", force: true }],
      ["?force=1", { ssid: "BenchNet", passphrase: "pw" }],
    ]);
  });
});

describe("applyAp", () => {
  it("hands back the node's reason when the access point did not start", async () => {
    reply = { status: 500, body: { detail: { error: { code: "E_AP_START_FAILED", message: "It did not start." } } } };
    expect(await useGroundStationStore.getState().applyAp(api, { enabled: true })).toEqual({
      ap: null,
      error: "It did not start.",
    });
  });

  it("lets the armed question through", async () => {
    reply = ARMED;
    await expect(useGroundStationStore.getState().applyAp(api, { enabled: true })).rejects.toBeInstanceOf(
      AgentArmedRefusal,
    );
  });
});
