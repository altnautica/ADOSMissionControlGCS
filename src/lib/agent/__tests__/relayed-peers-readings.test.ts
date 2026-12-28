/**
 * @license GPL-3.0-only
 *
 * What a relayed drone's row reads in the transitive-enrollment planner: the
 * status its ground node relays, and the station's fleet table for the drones
 * on its hotspot. A reading nobody sent stays absent.
 */

import { beforeEach, describe, it, expect } from "vitest";

import { carriedDrones, planRelayedEnrollment, type RelayGroundNode } from "../relayed-peers";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import type { RelayedPeerStatus } from "../relayed-status-client";
import type { GroundFleet } from "@/stores/ground-station/fleet-members-store";
import { fleetMember, fleetTable } from "../../../../tests/helpers/fleet-member";
import { ground, gsStatus, NOW, storeGroundStation } from "../../../../tests/helpers/relay-ground";

beforeEach(storeGroundStation);

describe("planRelayedEnrollment relayed-status funnel", () => {
  function freshPeerStatus(
    over: Partial<NonNullable<RelayedPeerStatus["status"]>> = {},
  ): RelayedPeerStatus {
    return {
      deviceId: "drone-a",
      statusFresh: true,
      status: {
        fcConnected: true,
        mavlinkAlive: true,
        fcVariant: "ardupilot",
        fcFirmware: "ardupilot",
        cpuPercent: 42,
        memoryPercent: 55,
        diskPercent: 30,
        temperature: 47.5,
        boardName: "Radxa Cubie A7S",
        boardSoc: "Allwinner A733",
        boardTier: 3,
        uptimeSeconds: 600,
        agentVersion: "0.99.244",
        cameraState: "ready",
        ...over,
      },
    };
  }

  it("populates the drone's FC, board and resource fields from a fresh relayed status", () => {
    const [e] = planRelayedEnrollment({
      groundNodes: [
        ground({
          status: gsStatus({ linkedPeers: [{ deviceId: "drone-a" }] }),
          relayedStatusByPeer: new Map([["drone-a", freshPeerStatus()]]),
        }),
      ],
      directlyPairedDeviceIds: new Set(),
    });
    expect(e.funneledStatus?.fcConnected).toBe(true);
    expect(e.funneledStatus?.mavlinkAlive).toBe(true);
    expect(e.funneledStatus?.fcVariant).toBe("ardupilot");
    expect(e.funneledStatus?.cpuPercent).toBe(42);
    expect(e.funneledStatus?.memoryPercent).toBe(55);
    expect(e.funneledStatus?.diskPercent).toBe(30);
    expect(e.funneledStatus?.temperature).toBe(47.5);
    expect(e.funneledStatus?.boardName).toBe("Radxa Cubie A7S");
    expect(e.funneledStatus?.boardTier).toBe(3);
    expect(e.funneledStatus?.version).toBe("0.99.244");
    expect(e.funneledStatus?.cameraState).toBe("ready");
  });

  it("leaves every relayed-status field absent before the first poll lands", () => {
    // No relayedStatusByPeer at all — must read absent, never a fabricated
    // false/zero (no fabricated reading). This is the state every drone starts in.
    const [e] = planRelayedEnrollment({
      groundNodes: [ground({ status: gsStatus({ linkedPeers: [{ deviceId: "drone-a" }] }) })],
      directlyPairedDeviceIds: new Set(),
    });
    expect(e.funneledStatus?.fcConnected).toBeUndefined();
    expect(e.funneledStatus?.cpuPercent).toBeUndefined();
    expect(e.funneledStatus?.boardName).toBeUndefined();
  });

  it("leaves the status fields absent when the ground station reports the peer's status as stale", () => {
    // The agent route itself drops an aged-out status block rather than
    // serving it; the client must not resurrect one from a non-fresh entry.
    const stale: RelayedPeerStatus = {
      deviceId: "drone-a",
      statusFresh: false,
      statusAgeS: 45,
    };
    const [e] = planRelayedEnrollment({
      groundNodes: [
        ground({
          status: gsStatus({ linkedPeers: [{ deviceId: "drone-a" }] }),
          relayedStatusByPeer: new Map([["drone-a", stale]]),
        }),
      ],
      directlyPairedDeviceIds: new Set(),
    });
    expect(e.funneledStatus?.fcConnected).toBeUndefined();
    expect(e.funneledStatus?.cpuPercent).toBeUndefined();
  });

  it("keys the relayed status by device id, so one ground node's second peer does not borrow the first peer's readings", () => {
    const [a, b] = planRelayedEnrollment({
      groundNodes: [
        ground({
          status: gsStatus({
            linkedPeers: [
              { deviceId: "drone-a", rssiDbm: -50 },
              { deviceId: "drone-b", rssiDbm: -60 },
            ],
          }),
          relayedStatusByPeer: new Map([
            ["drone-a", freshPeerStatus({ cpuPercent: 10 })],
            ["drone-b", freshPeerStatus({ cpuPercent: 90 })],
          ]),
        }),
      ],
      directlyPairedDeviceIds: new Set(),
    });
    expect(a.deviceId).toBe("drone-a");
    expect(a.funneledStatus?.cpuPercent).toBe(10);
    expect(b.deviceId).toBe("drone-b");
    expect(b.funneledStatus?.cpuPercent).toBe(90);
  });

  it("still withholds the whole funneled status for a drone that is also paired directly", () => {
    // A direct pair's own bridge owns the status row; the relayed-status
    // funnel must not clobber it even when fresh data is available.
    const [e] = planRelayedEnrollment({
      groundNodes: [
        ground({
          status: gsStatus({ linkedPeers: [{ deviceId: "drone-a" }] }),
          relayedStatusByPeer: new Map([["drone-a", freshPeerStatus()]]),
        }),
      ],
      directlyPairedDeviceIds: new Set(["drone-a"]),
    });
    expect(e.funneledStatus).toBeUndefined();
  });
});

describe("planRelayedEnrollment fleet members", () => {
  const fleet = (members: FleetMember[], over: Partial<GroundFleet> = {}): GroundFleet => ({
    doc: fleetTable(...members),
    fetchedAt: NOW,
    stale: false,
    ...over,
  });
  const plan = (...groundNodes: RelayGroundNode[]) =>
    planRelayedEnrollment({ groundNodes, directlyPairedDeviceIds: new Set() });

  it("reads a hotspot drone's flight controller and battery from the fleet table", () => {
    const [known] = plan(ground({ fleet: fleet([fleetMember(1, { armed: false, battery_pct: 71 })]) }));
    expect(known.funneledStatus?.fcConnected).toBe(true);
    expect(known.funneledStatus?.telemetry).toEqual({ armed: false, battery: { remaining: 71 } });

    // A system id outlives the flight controller, so it proves nothing.
    const [silent] = plan(ground({ fleet: fleet([fleetMember(1, { armed: null, battery_pct: null })]) }));
    expect(silent.funneledStatus?.fcConnected).toBeUndefined();
    expect(silent.funneledStatus?.telemetry).toBeUndefined();
  });

  it("enrolls a hotspot drone no radio peer list names, with its own stream", () => {
    // The station's radio is down: a hotspot drone does not depend on it.
    const [e] = plan(ground({ radioUp: false, fleet: fleet([fleetMember(3, { name: "Alpha", system_id: 9 })]) }));
    expect(e).toMatchObject({
      nodeId: "node:drone-0003",
      reachedVia: "node:gs-1",
      realName: "Alpha",
      agentIdentityKnown: true,
      lastHeartbeat: NOW,
      linked: true,
      flies: true,
    });
    expect(e.funneledStatus?.videoWhepUrl).toBe("http://192.168.1.50:8080/whep?camera=d03-grid");
  });

  it("dates a drone with no link by when it was heard, never past the answer", () => {
    const at = (last_seen_ms: number | null) =>
      plan(ground({ fleet: fleet([fleetMember(1, { bearer: "none", ap_id: null, last_seen_ms })]) }))[0];
    expect(at(NOW - 60_000).lastHeartbeat).toBe(NOW - 60_000);
    // The station's clock runs ahead of this one.
    expect(at(NOW + 3_600_000).lastHeartbeat).toBe(NOW);
    expect(at(null).lastHeartbeat).toBe(0);
    expect(at(NOW).funneledStatus?.videoWhepUrl).toBeUndefined();
  });

  it("does not re-date a drone from a table that went stale", () => {
    const [e] = plan(ground({ fleet: fleet([fleetMember(1)], { fetchedAt: NOW - 30_000, stale: true }) }));
    expect(e.lastHeartbeat).toBe(NOW - 30_000);
    expect(e.linked).toBe(false);
  });

  it("reaches a drone two stations list through the one that has its link", () => {
    const second = { deviceId: "gs-2", nodeId: "node:gs-2", status: gsStatus({ deviceId: "gs-2" }) };
    const out = plan(
      ground({ fleet: fleet([fleetMember(1, { bearer: "none" })]) }),
      ground({ ...second, fleet: fleet([fleetMember(1)]) }),
    );
    expect(out.map((e) => e.reachedVia)).toEqual(["node:gs-2"]);
  });

  it("carries radio peers and hotspot drones once each", () => {
    const status = gsStatus({ linkedPeers: [{ deviceId: "drone-0001", rssiDbm: -70, seenAtUnix: 5 }] });
    expect(carriedDrones(status, fleet([fleetMember(1, { signal_dbm: null }), fleetMember(2)]))).toEqual([
      { deviceId: "drone-0001", signalDbm: -70, seenAt: NOW },
      { deviceId: "drone-0002", signalDbm: -58, seenAt: NOW },
    ]);
  });
});
