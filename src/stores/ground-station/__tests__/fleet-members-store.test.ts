/**
 * @license GPL-3.0-only
 *
 * A station that could not be read keeps its last fleet, marked stale; an
 * unchanged row keeps its identity; a drone is looked up at the station that
 * has its link, and only at a station this browser is paired with.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../tests/helpers/fleet-member";
import { memberOf, useFleetMembersStore } from "../fleet-members-store";

const store = () => useFleetMembersStore.getState();
const station = (deviceId: string) => ({
  deviceId,
  name: deviceId,
  hostname: "http://192.168.1.50:8080",
  apiKey: `key-${deviceId}`,
  profile: "ground-station" as const,
  pairedAt: 0,
});

beforeEach(() => {
  useFleetMembersStore.setState({ byGround: {}, watchers: 0 });
  useLocalNodesStore.setState({ nodes: [station("gs-1"), station("gs-2")] });
});

describe("fleet members store", () => {
  it("keeps the last table, marked stale, when a read fails", () => {
    store().setGround("gs-1", null);
    expect(store().byGround).toEqual({});

    store().setGround("gs-1", fleetTable(fleetMember(1)));
    const read = store().byGround["gs-1"];
    store().setGround("gs-1", null);
    expect(store().byGround["gs-1"]).toEqual({ ...read, stale: true });

    store().setGround("gs-1", fleetTable());
    expect(store().byGround["gs-1"]).toMatchObject({ stale: false, doc: { members: [] } });
  });

  it("reuses a row whose values did not change", () => {
    store().setGround("gs-1", fleetTable(fleetMember(1), fleetMember(2)));
    const [one, two] = store().byGround["gs-1"].doc.members;
    const video = { ...fleetMember(2).video, grid_kbps: 640 };
    store().setGround("gs-1", fleetTable(fleetMember(1), fleetMember(2, { video })));
    const [oneNext, twoNext] = store().byGround["gs-1"].doc.members;
    expect(oneNext).toBe(one);
    expect(twoNext).not.toBe(two);
    expect(twoNext.video.grid_kbps).toBe(640);
  });

  it("finds a drone at the station that has its link", () => {
    store().setGround("gs-1", fleetTable(fleetMember(1, { bearer: "none" })));
    expect(memberOf("drone-0001")?.groundDeviceId).toBe("gs-1");
    store().setGround("gs-2", fleetTable(fleetMember(1)));
    expect(memberOf("drone-0001")).toMatchObject({
      groundDeviceId: "gs-2",
      ctx: { baseUrl: "http://192.168.1.50:8080", apiKey: "key-gs-2" },
    });
    expect(memberOf("drone-0009")).toBeNull();
  });

  it("finds none at a station this browser is not paired with", () => {
    store().setGround("gs-1", fleetTable(fleetMember(1)));
    useLocalNodesStore.setState({ nodes: [] });
    expect(memberOf("drone-0001")).toBeNull();
  });

  it("counts the screens that watch, however often one lets go", () => {
    const first = store().watch();
    const second = store().watch();
    first();
    first();
    expect(store().watchers).toBe(1);
    second();
    expect(store().watchers).toBe(0);
  });
});
