/**
 * @license GPL-3.0-only
 *
 * Fleet recall over the projected fleet: a drone on a live FC link is
 * commanded, and a drone whose FC link is lost is reported to the operator as
 * not recalled rather than skipped or waited on. A drone flown by its ADOS
 * pilot gets the pilot's return, and a drone with an agent on the LAN gets the
 * agent's `rtl`; the flight controller's own RTL goes out only when neither
 * answers.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import type * as AgentSystem from "@/lib/agent/agent-client/system";
import { describeFleetOutcome, RECALL_AGENT_TIMEOUT_MS, recallTargets, returnFleetToLaunch } from "@/lib/fleet-commands";
import { setFixtureFleet } from "../../../tests/helpers/fleet-drones";

vi.mock("@/stores/node-registry/use-fleet-drones", async (importOriginal) =>
  (await import("../../../tests/helpers/fleet-drones")).fleetDronesModuleMock(await importOriginal()),
);
const { lanAgents, runCommandMock } = vi.hoisted(() => ({
  lanAgents: {} as Record<string, { agentUrl: string; apiKey: string }>,
  runCommandMock: vi.fn(async (): Promise<{ accepted: boolean; resultCode: number; message: string }> => ({ accepted: true, resultCode: 0, message: "Accepted" })),
}));
vi.mock("@/lib/agent/resolve-agent", () => ({
  resolveLocalAgentForDrone: (deviceId: string) => lanAgents[deviceId] ?? null,
}));
vi.mock("@/lib/agent/agent-client/system", async (importOriginal) => ({
  ...(await importOriginal<typeof AgentSystem>()),
  runCommand: runCommandMock,
}));
import { readRecallReturns, recallConflicts } from "@/lib/fleet-recall-conflicts";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useSwarmBeaconStore } from "@/stores/swarm-beacon-store";
import { parsePilotState } from "@/lib/hud/cockpit-frames";
import { handlePilotServerFrame, setPilotSender } from "@/lib/input/pilot-stream";
import type { PilotOutboundFrame } from "@/lib/input/pilot-wire";
import { demoPilotWire } from "@/mock/mock-pilot";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import type { FleetDrone } from "@/lib/types";

afterEach(() => {
  setPilotSender(null);
  for (const k of Object.keys(lanAgents)) delete lanAgents[k];
  runCommandMock.mockClear();
  useNavStreamStore.getState().clear("flown");
});

function fleetDrone(over: Partial<FleetDrone> & { id: string }): FleetDrone {
  return {
    name: over.id,
    status: "online",
    connectionState: "connected",
    flightMode: "AUTO",
    armState: "unknown",
    lastHeartbeat: Date.now(),
    fcAttached: true,
    fcLinkLost: false,
    ...over,
  };
}

function managed(id: string, returnToLaunch: () => Promise<unknown>): [string, ManagedDrone] {
  return [id, { id, protocol: { isConnected: true, returnToLaunch } } as unknown as ManagedDrone];
}

beforeEach(() => {
  setFixtureFleet({ drones: [] });
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

describe("returnFleetToLaunch", () => {
  it("recalls live armed drones and reports a link-lost drone as not recalled, without sending", async () => {
    const liveRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    const lostRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    setFixtureFleet({
      drones: [
        fleetDrone({ id: "live", armState: "armed", connectionState: "armed", status: "in_mission" }),
        fleetDrone({ id: "lost", fcLinkLost: true }),
      ],
    });
    useDroneManager.setState({
      drones: new Map([managed("live", liveRtl), managed("lost", lostRtl)]),
    });

    const outcome = await returnFleetToLaunch();

    expect(liveRtl).toHaveBeenCalledTimes(1);
    expect(lostRtl).not.toHaveBeenCalled();
    expect(outcome.acknowledged).toEqual(["live"]);
    expect(outcome.attempted).toBe(2);
    expect(outcome.failures).toEqual(["lost: FC link lost, arm state unknown"]);
    expect(describeFleetOutcome(outcome, "RTH").variant).toBe("error");
  });

  it("sends to every drone at once and reports a partial failure per drone", async () => {
    // The first drone never answers until released; a sequential fan-out would
    // not reach the other two until it settled.
    const hung = Promise.withResolvers<never>();
    const slowRtl = vi.fn(() => hung.promise);
    const okRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    const deniedRtl = vi.fn(async () => ({ success: false, resultCode: 4, message: "denied" }));
    const armed = { armState: "armed", connectionState: "armed", status: "in_mission" } as const;
    setFixtureFleet({
      drones: [
        fleetDrone({ id: "a-silent", ...armed }),
        fleetDrone({ id: "b-ok", ...armed }),
        fleetDrone({ id: "c-denied", ...armed }),
        fleetDrone({ id: "d-nolink", ...armed }),
      ],
    });
    useDroneManager.setState({
      drones: new Map([
        managed("a-silent", slowRtl),
        managed("b-ok", okRtl),
        managed("c-denied", deniedRtl),
      ]),
    });

    const pending = returnFleetToLaunch();
    await Promise.resolve();
    expect(okRtl).toHaveBeenCalledTimes(1);
    expect(deniedRtl).toHaveBeenCalledTimes(1);

    hung.reject(new Error("timeout"));
    const outcome = await pending;
    expect(outcome.attempted).toBe(4);
    expect(outcome.acknowledged).toEqual(["b-ok"]);
    expect(outcome.failures).toEqual([
      "a-silent: timeout",
      "c-denied: denied",
      "d-nolink: no command link",
    ]);
    expect(describeFleetOutcome(outcome, "RTH").variant).toBe("error");
  });

  it("with nothing armed and nothing lost, reports a warning rather than success", async () => {
    setFixtureFleet({ drones: [fleetDrone({ id: "parked", armState: "disarmed" })] });
    const outcome = await returnFleetToLaunch();
    expect(outcome.attempted).toBe(0);
    expect(describeFleetOutcome(outcome, "RTH")).toEqual({
      message: "No active drones for RTH",
      variant: "warning",
    });
  });
});

describe("the fleet recall's route per drone", () => {
  const armed = { armState: "armed", connectionState: "armed", status: "in_mission" } as const;

  it("a drone flown by its ADOS pilot gets the pilot's return, not the FC's RTL", async () => {
    const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    setFixtureFleet({ drones: [fleetDrone({ id: "flown", ...armed })] });
    useDroneManager.setState({ drones: new Map([managed("flown", fcRtl)]) });
    const sent: PilotOutboundFrame[] = [];
    setPilotSender((f) => {
      sent.push(f);
      if (f.op === "action") {
        queueMicrotask(() =>
          handlePilotServerFrame("flown", { kind: "action_result", name: f.name, id: f.id, ok: true }),
        );
      }
      return true;
    }, "flown");
    const wire = demoPilotWire({ control_mode: "ados", owner: "pilot", armed: true, landed: false });
    handlePilotServerFrame("flown", { kind: "pilot", data: wire });
    useNavStreamStore.getState().setPilot("flown", parsePilotState(wire)!);

    const outcome = await returnFleetToLaunch();

    expect(fcRtl).not.toHaveBeenCalled();
    expect(sent.filter((f) => f.op === "action").map((f) => (f.op === "action" ? f.name : null))).toEqual(["rth"]);
    expect(outcome.acknowledged).toEqual(["flown"]);
  });

  it("a drone with an agent on the LAN gets the agent's rtl, not the FC's RTL", async () => {
    const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    lanAgents["agent-1"] = { agentUrl: "http://192.168.1.50:8080", apiKey: "k" };
    setFixtureFleet({ drones: [fleetDrone({ id: "node:agent-1", ...armed })] });
    useDroneManager.setState({ drones: new Map([managed("node:agent-1", fcRtl)]) });

    const outcome = await returnFleetToLaunch();

    expect(fcRtl).not.toHaveBeenCalled();
    expect(runCommandMock).toHaveBeenCalledWith(
      { baseUrl: "http://192.168.1.50:8080", apiKey: "k", relay: false },
      "rtl",
      [],
      RECALL_AGENT_TIMEOUT_MS,
    );
    expect(outcome.acknowledged).toEqual(["node:agent-1"]);
  });

  it("a drone seen only through a ground station's relay gets its agent's rtl over the relay", async () => {
    const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    lanAgents["ground-7"] = { agentUrl: "http://192.168.1.60:8080", apiKey: "gs" };
    setFixtureFleet({ drones: [fleetDrone({ id: "node:drone-9", reachedVia: "node:ground-7", ...armed })] });
    useDroneManager.setState({ drones: new Map([managed("node:drone-9", fcRtl)]) });

    const outcome = await returnFleetToLaunch();

    expect(fcRtl).not.toHaveBeenCalled();
    expect(runCommandMock).toHaveBeenCalledWith(
      { baseUrl: "http://192.168.1.60:8080/api/v1/ground-station/relay-proxy/drone-9", apiKey: "gs", relay: true },
      "rtl",
      [],
      RECALL_AGENT_TIMEOUT_MS,
    );
    expect(outcome.acknowledged).toEqual(["node:drone-9"]);
  });

  it("falls back to the flight controller's return when the drone's agent does not answer", async () => {
    const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    lanAgents["agent-1"] = { agentUrl: "http://192.168.1.50:8080", apiKey: "k" };
    setFixtureFleet({ drones: [fleetDrone({ id: "node:agent-1", ...armed })] });
    useDroneManager.setState({ drones: new Map([managed("node:agent-1", fcRtl)]) });
    runCommandMock.mockRejectedValueOnce(new Error("timeout"));

    expect((await returnFleetToLaunch()).acknowledged).toEqual(["node:agent-1"]);
    expect(fcRtl).toHaveBeenCalledTimes(1);

    runCommandMock.mockRejectedValueOnce(new Error("timeout"));
    fcRtl.mockResolvedValueOnce({ success: false, resultCode: 4, message: "denied" });
    const [failure] = (await returnFleetToLaunch()).failures;
    expect(failure).toContain("timeout");
    expect(failure).toContain("denied");
  });

  it.each([
    ["its own agent", { id: "node:agent-1" }, "agent-1"],
    ["a ground station's relay", { id: "node:drone-9", reachedVia: "node:ground-7" }, "ground-7"],
  ])("sends the flight controller's return after 3 s without an answer from %s, once", async (_via, drone, agentId) => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const deadline = new AbortController();
      setTimeout(() => deadline.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
      return deadline.signal;
    });
    // An agent that accepts the return after 5 s.
    const fetchMock = vi.fn((_url: string, init: RequestInit) => {
      const { promise, resolve, reject } = Promise.withResolvers<Response>();
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
      setTimeout(() => resolve(Response.json({ status: "ok", command: "rtl" })), 5_000);
      return promise;
    });
    vi.stubGlobal("fetch", fetchMock);
    const actual = await vi.importActual<typeof AgentSystem>("@/lib/agent/agent-client/system");
    runCommandMock.mockImplementationOnce(actual.runCommand as never);
    try {
      const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
      lanAgents[agentId] = { agentUrl: "http://192.168.1.50:8080", apiKey: "k" };
      setFixtureFleet({ drones: [fleetDrone({ ...drone, ...armed })] });
      useDroneManager.setState({
        drones: new Map([managed(drone.id, fcRtl)]),
      });

      const pending = returnFleetToLaunch();
      await vi.advanceTimersByTimeAsync(2_999);
      expect(fcRtl).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(fcRtl).toHaveBeenCalledTimes(1);
      expect((await pending).acknowledged).toEqual([drone.id]);

      // The late answer changes nothing.
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fcRtl).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][1].signal!.aborted).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("takes the agent's refusal as the answer", async () => {
    const fcRtl = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    lanAgents["agent-1"] = { agentUrl: "http://192.168.1.50:8080", apiKey: "k" };
    setFixtureFleet({ drones: [fleetDrone({ id: "node:agent-1", ...armed })] });
    useDroneManager.setState({ drones: new Map([managed("node:agent-1", fcRtl)]) });
    runCommandMock.mockResolvedValueOnce({ accepted: false, resultCode: 4, message: "not armed" });

    expect((await returnFleetToLaunch()).failures).toEqual(["node:agent-1: not armed"]);
    expect(fcRtl).not.toHaveBeenCalled();
  });
});

describe("returns that meet", () => {
  const at = (name: string, metresNorth: number, heightM: number) => ({
    name, slot: null, heightM, home: { lat: 12.97 + metresNorth / 111_195, lon: 77.59 },
  });

  it("names every pair sharing a home and a return height", () => {
    const pairs = recallConflicts([at("A", 0, 15), at("B", 3, 17), at("C", 4, 40), at("D", 200, 15)]);
    expect(pairs).toEqual([{ a: "A", b: "B", heightM: 15 }]);
  });

  it("reads each vehicle's home, return altitude and height now", async () => {
    const armed = { armState: "armed", connectionState: "armed", status: "in_mission" } as const;
    const names = ["low", "higher", "parked"];
    setFixtureFleet({
      drones: [
        fleetDrone({ id: "low", ...armed }),
        fleetDrone({ id: "higher", ...armed }),
        fleetDrone({ id: "parked", armState: "disarmed" }),
      ],
    });
    const protocol = {
      getVehicleInfo: () => ({ firmwareType: "ardupilot-copter", vehicleClass: "copter" }),
      getParameter: async () => ({ value: 15 }),
    };
    useDroneManager.setState({
      drones: new Map(names.map((id) => [id, { id, protocol } as unknown as ManagedDrone])),
    });
    const telemetry = useTelemetryStore.getState();
    const writers = names.map((id) => telemetry.addDrone(id));
    for (const writer of writers) writer.push("homePosition", { timestamp: 1, lat: 12.97, lon: 77.59, alt: 900 } as never);
    const fly = (relativeAlt: number) =>
      writers[1].push("position", { timestamp: 1, lat: 12.98, lon: 77.59, alt: 0, relativeAlt } as never);
    try {
      fly(10);
      expect(recallConflicts(await readRecallReturns(recallTargets()))).toHaveLength(1);
      fly(60); // comes home at 60 m, clear of the other's 15 m
      expect(recallConflicts(await readRecallReturns(recallTargets()))).toEqual([]);
      // In a swarm the height is the one the drone reports, layered by its slot.
      fly(10);
      useSwarmBeaconStore.setState({
        registeredBySlot: {
          1: { slot: 1, deviceId: "low", returnAltM: 30 },
          2: { slot: 2, deviceId: "higher", returnAltM: 35 },
        },
      });
      const returns = await readRecallReturns(recallTargets());
      expect(returns.map(({ name, slot, heightM }) => ({ name, slot, heightM }))).toEqual(
        returns.map(({ name }, i) => ({ name, slot: i + 1, heightM: 30 + i * 5 })),
      );
      expect(recallConflicts(returns)).toEqual([]);
    } finally {
      for (const id of names) telemetry.removeDrone(id);
      useSwarmBeaconStore.getState().clear();
    }
  });
});
