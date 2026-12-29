/**
 * @module mock/ground-station-fleet.test
 * @description The demo ground station carries 12 drones on two hotspots and a
 * router and answers fleet calls the way a real one does: focus is limited and a displaced
 * holder stays refused, an armed drone is never moved, and an invite brings a
 * removed drone back to its slot.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/utils", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  isDemoMode: () => true,
}));

import {
  focusFleetMember,
  getFleetInvite,
  getFleetMembers,
  mintFleetInvite,
  moveFleetMember,
  rebalanceFleet,
  releaseFleetFocus,
  releaseReservedSlot,
  removeFleetMember,
  selectFleetDrone,
  setFleetTier,
} from "@/lib/api/ground-station/fleet-members";
import { setDemoFleetStation } from "@/lib/api/ground-station/fleet-request";
import { createDemoFleetStation, DEMO_FLEET_STATION_ID } from "@/mock/ground-station-fleet";
import { seedDemoNodes } from "@/mock/engine-seed";
import { buildDemoStatus, DEMO_AGENTS } from "@/mock/demo-seed/fleet";
import { DEMO_GROUND_STATION } from "@/mock/drones";
import { fleetContext } from "@/stores/ground-station/fleet-members-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

const ctx = fleetContext(DEMO_FLEET_STATION_ID)!;
const table = () => getFleetMembers(ctx);
const memberNow = async (id: string) => (await table()).members.find((m) => m.device_id === id)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_760_000_000_000);
  seedDemoNodes(Date.now());
  setDemoFleetStation(createDemoFleetStation());
});
afterEach(() => {
  setDemoFleetStation(null);
  useNodeRegistryStore.getState().clear();
  vi.useRealTimers();
});

describe("the demo fleet", () => {
  it("is 12 drones on two hotspots and a router, a couple of them with a poor link", async () => {
    const { members, hotspots, router, summary } = await table();
    expect(members.map((m) => m.slot)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(new Set(members.map((m) => m.device_id)).size).toBe(12);
    expect(summary).toMatchObject({ drones: 12, wifi: 12, focus_used: 0, focus_max: 4 });
    expect(hotspots.map((h) => h.channel)).toEqual([36, 149]);
    for (const h of hotspots) {
      expect(h.stations).toBe(members.filter((m) => m.ap_id === h.id).length);
      expect(h.stations).toBeLessThanOrEqual(h.max_stations);
      expect(h.busy_pct).toBeGreaterThan(5);
      expect(h.busy_pct).toBeLessThan(70);
    }
    const onRouter = members.filter((m) => m.via_router);
    expect(onRouter).toHaveLength(5);
    expect(onRouter.every((m) => m.bearer === "wifi" && m.ap_id === null && m.signal_dbm !== null)).toBe(true);
    expect(router).toMatchObject({ ssid: "Field", addr: "192.168.50.10", problem: null });
    expect(router?.aps.map((ap) => [ap.drones, ap.down])).toEqual([[3, 0], [2, 1]]);
    expect(onRouter.filter((m) => m.tier === "low")).toHaveLength(2);
    expect(members.filter((m) => (m.retry_pct ?? 0) > 15).map((m) => m.device_id)).toEqual(["lima-12", "november-14"]);
    expect(members[2].video).toMatchObject({ grid_path: "d03-grid", main_path: "d03-main", main_kbps: null });
  });

  it("is carried by one station; the other answers with an empty fleet", async () => {
    const { members, summary, hotspots } = await getFleetMembers(fleetContext(DEMO_GROUND_STATION.deviceId)!);
    expect(members).toEqual([]);
    expect(summary).toMatchObject({ drones: 0, wifi: 0, rtl: 0 });
    expect(hotspots.every((h) => h.stations === 0)).toBe(true);
    const peers = (id: string) =>
      buildDemoStatus(DEMO_AGENTS.find((a) => a.deviceId === id)!, 0, Date.now()).linkedPeers?.map((p) => p.deviceId);
    expect(peers(DEMO_GROUND_STATION.deviceId)).toEqual([]);
    expect(peers(DEMO_FLEET_STATION_ID)).toEqual(["alpha-1"]);
  });

  it("gives a fifth focus the place of the oldest, which stays refused until it lets go", async () => {
    const ids = (await table()).members.slice(0, 5).map((m) => m.device_id);
    for (const id of ids.slice(0, 4)) {
      await focusFleetMember(ctx, id, "me", 30);
      vi.advanceTimersByTime(10);
    }
    expect(await focusFleetMember(ctx, ids[4], "me", 30)).toMatchObject({ granted: true, released: [ids[0]] });
    expect(await memberNow(ids[4])).toMatchObject({ focus: true, tier: "main" });
    expect((await memberNow(ids[4])).video.main_kbps).toBeGreaterThan(3000);

    expect(await focusFleetMember(ctx, ids[0], "me", 30)).toMatchObject({ granted: false, released: [] });
    expect((await memberNow(ids[0])).focus).toBe(false);
    await releaseFleetFocus(ctx, ids[0], "me");
    expect((await focusFleetMember(ctx, ids[0], "me", 30)).granted).toBe(true);

    vi.advanceTimersByTime(31_000);
    expect((await table()).summary.focus_used).toBe(0);
  });

  it("puts its controls on the chosen drone, and lets go of one that left", async () => {
    expect((await table()).selected).toBeNull();
    await selectFleetDrone(ctx, "kilo-11");
    expect((await table()).selected).toBe("kilo-11");
    await removeFleetMember(ctx, "kilo-11");
    expect((await table()).selected).toBeNull();
  });

  it("pins a tier and hands it back", async () => {
    expect(await setFleetTier(ctx, "alpha-1", "thumb")).toMatchObject({ tier: "thumb", tier_pinned: true });
    expect(await setFleetTier(ctx, "alpha-1", null)).toMatchObject({ tier: "grid", tier_pinned: false });
  });

  it("moves no armed drone, by hand or by rebalancing", async () => {
    const flying = await memberNow("charlie-3");
    expect(flying.armed).toBe(true);
    expect(await moveFleetMember(ctx, "charlie-3", { ap_id: "b" })).toMatchObject({ moved: false });
    expect(await rebalanceFleet(ctx)).toEqual({ moved: ["echo-5", "november-14"], skipped_armed: ["charlie-3"] });
    expect((await memberNow("echo-5")).ap_id).toBe("b");
    expect((await memberNow("charlie-3")).ap_id).toBe(flying.ap_id);
  });

  it("brings a removed drone back to its slot with a join file", async () => {
    const { slot } = await memberNow("kilo-11");
    await removeFleetMember(ctx, "kilo-11");
    expect((await table()).members).toHaveLength(11);
    const file = await mintFleetInvite(ctx, "hotspot");
    expect(file.gs_addr).toBe("192.168.4.1");
    expect(file.token).toMatch(/^[0-9a-f]{64}$/);
    vi.advanceTimersByTime(7000);
    expect(await getFleetInvite(ctx)).toMatchObject({ active: true, uses: 1, joined: [{ device_id: "kilo-11", slot }] });
    expect((await memberNow("kilo-11")).slot).toBe(slot);
  });

  it("makes a join file for its router, which brings the drone back over it", async () => {
    await removeFleetMember(ctx, "kilo-11");
    expect(await mintFleetInvite(ctx, "router")).toMatchObject({ ssid: "Field", gs_addr: "192.168.50.10" });
    vi.advanceTimersByTime(7000);
    expect(await memberNow("kilo-11")).toMatchObject({ via_router: true, ap_id: null });
  });

  it("reserves the slot of a drone that does not answer its removal", async () => {
    await expect(removeFleetMember(ctx, "november-14")).rejects.toMatchObject({ status: 409 });
    expect(await removeFleetMember(ctx, "november-14", true)).toMatchObject({ removed: true, confirmed: false });
    const { reserved } = await table();
    expect(reserved.map((r) => r.device_id)).toEqual(["november-14"]);
    expect(await releaseReservedSlot(ctx, reserved[0].slot)).toEqual({ released: true });
    expect((await table()).reserved).toEqual([]);
  });
});
