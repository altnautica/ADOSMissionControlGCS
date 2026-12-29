/**
 * Stop swarm: one press reaches every station and every drone, and each slot
 * reads stopped only once that drone is shown to have stopped. A node that
 * never answers is named as not confirmed, never folded into a success.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { STOP_CONFIRM_MS } from "@/lib/hud/swarm-stop";
import { SWARM_STOP_TIMEOUT_MS } from "@/lib/swarm/stop-lanes";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { useSwarmBeaconStore, type SwarmBeaconRow, type SwarmStopState } from "@/stores/swarm-beacon-store";
import { useSwarmStopStore } from "@/stores/swarm-stop-store";

const h = vi.hoisted(() => ({ nodes: [] as unknown[], toast: vi.fn() }));
vi.mock("@/hooks/use-fleet-nodes", () => ({ useFleetNodes: () => h.nodes }));
vi.mock("@/components/command/nodes-view/use-node-command-lane", () => {
  const options = { originIsHttps: false };
  return { useNodeCommandLane: () => options };
});
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));

import { SwarmStopControl } from "../SwarmStopControl";

const STATION = "station";
const host = (id: string) => `http://${id}.local:8080`;

type Body = { cmd?: string; args?: unknown[] };
type Reply = "never" | "refused" | Record<string, unknown>;
type Answer = Reply | ((body: Body) => Reply);
/** What each node answers, by device id and path. */
let answers: Record<string, Record<string, Answer>>;
let calls: string[];

function node(deviceId: string, name: string, profile: FleetNodeEntry["profile"] = "drone"): FleetNodeEntry {
  return { _id: `node:${deviceId}`, deviceId, name, apiKey: "k", pairedAt: 0, profile, isLocal: true };
}

function beacon(slot: number, over: Partial<SwarmBeaconRow> = {}): SwarmBeaconRow {
  return {
    slot,
    deviceId: `d${slot}`,
    seqMs: 0,
    lat: null,
    lon: null,
    altMslM: null,
    vxMs: null,
    vyMs: null,
    vzMs: null,
    headingDeg: null,
    armed: true,
    airborne: true,
    ghost: false,
    stopLatched: false,
    stopEpoch: 4,
    returnAltM: null,
    guided: true,
    emergency: false,
    gpsOk: true,
    modePrecedence: "hold",
    ageMs: 100,
    rssiDbm: null,
    receivedAtMs: Date.now(),
    ...over,
  };
}

function hear(rows: SwarmBeaconRow[], stop: SwarmStopState | null = { latched: false, epoch: 4 }) {
  const counters = {
    beaconsTx: 0, beaconsRx: 0, beaconsBadMagic: 0, beaconsBadTag: 0,
    beaconsStaleDropped: 0, beaconsReplayed: 0, beaconsSlotConflict: 0, neighborsNow: rows.length,
  };
  const slots = [1, 2, 3].map((slot) => ({ slot, deviceId: `d${slot}`, returnAltM: null }));
  act(() => useSwarmBeaconStore.getState().upsertBeacons(rows, 1, counters, slots, true, false, stop));
}

const PILOT_OK = { status: "ok", via: "pilot" };
const stopped = (epoch: number) => ({ ok: true, epoch, on_air: true });
const slotLine = (slot: number) => screen.getByTestId(`swarm-stop-slot-${slot}`);
const press = () => fireEvent.click(screen.getByTestId("swarm-stop"));
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  h.toast.mockReset();
  h.nodes = [node(STATION, "Ground", "ground-station"), node("d1", "Alpha"), node("d2", "Bravo"), node("d3", "Charlie")];
  useLocalNodesStore.setState({
    nodes: [STATION, "d1", "d2", "d3"].map((id) => ({ deviceId: id, hostname: host(id), apiKey: "k" }) as LocalNode),
  });
  answers = {
    [STATION]: { "/api/swarm/stop": stopped(5), "/api/swarm/resume": stopped(6) },
    d1: { "/api/swarm/stop": stopped(5), "/api/command": PILOT_OK, "/api/swarm/resume": stopped(6) },
    d2: { "/api/swarm/stop": "refused", "/api/command": PILOT_OK, "/api/swarm/resume": "refused" },
    d3: { "/api/swarm/stop": "never", "/api/command": "never", "/api/swarm/resume": "never" },
  };
  calls = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const id = url.hostname.replace(".local", "");
    const body = JSON.parse(String(init?.body ?? "{}")) as Body;
    calls.push(`${id} ${url.pathname}${body.cmd ? ` ${[body.cmd, ...(body.args ?? [])].join(" ")}` : ""}`);
    const given = answers[id]?.[url.pathname];
    const answer = typeof given === "function" ? given(body) : given;
    if (answer === "never" || answer === undefined) {
      // The request deadline, on the test's clock.
      const { promise, reject } = Promise.withResolvers<Response>();
      setTimeout(() => reject(new DOMException("timed out", "TimeoutError")), SWARM_STOP_TIMEOUT_MS);
      return promise;
    }
    if (answer === "refused") return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(new Response(JSON.stringify(answer), { status: 200 }));
  });
  hear([beacon(1), beacon(2)]);
});

afterEach(() => {
  cleanup();
  useSwarmStopStore.setState({ run: null });
  useSwarmBeaconStore.getState().clear();
  useCommandFleetStore.getState().clear();
  useLocalNodesStore.setState({ nodes: [] });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Stop swarm", () => {
  it("sends the stop and a Pause to every node on one press, the silent one included", async () => {
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    expect(screen.getByTestId("swarm-stop")).toBeEnabled();
    press();
    await later(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect([...calls].sort()).toEqual([
      "d1 /api/command pauseMission",
      "d1 /api/swarm/stop",
      "d2 /api/command pauseMission",
      "d2 /api/swarm/stop",
      "d3 /api/command pauseMission",
      "d3 /api/swarm/stop",
      `${STATION} /api/swarm/stop`,
    ]);
  });

  it.each([
    { armed: true, sent: ["d1 /api/command pauseMission", "d1 /api/command mode LOITER"] },
    // A drone that is not flying keeps the mode it has.
    { armed: false, sent: ["d1 /api/command pauseMission"] },
  ])("holds a drone whose autopilot has no pause inside a mission (armed: $armed)", async ({ armed, sent }) => {
    h.nodes = [node(STATION, "Ground", "ground-station"), { ...node("d1", "Alpha"), fcFirmware: "ardupilot", frameType: "plane" }];
    useCommandFleetStore.getState().upsertNodeStatuses([
      { deviceId: "d1", telemetry: { armed, mode: "AUTO" }, fcConnected: true, updatedAt: Date.now() },
    ]);
    const ack = (result: number) => ({ status: "ok", ack: { observed: true, accepted: result === 0, result } });
    answers.d1["/api/command"] = ({ cmd }) => ack(cmd === "pauseMission" ? 3 : 0);
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    press();
    await later(0);
    await later(0);
    expect(calls.filter((c) => c.startsWith("d1 /api/command"))).toEqual(sent);
  });

  it("confirms the drones that stopped and names the silent one as not confirmed", async () => {
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    press();
    await later(1000);
    // Bravo's own agent refused the request: the radio carried the stop to it.
    hear([beacon(1, { stopLatched: true, stopEpoch: 5 }), beacon(2, { stopLatched: true, stopEpoch: 5 })]);
    await later(1000);
    expect(slotLine(1)).toHaveAttribute("data-state", "confirmed");
    expect(slotLine(2)).toHaveAttribute("data-state", "confirmed");
    expect(slotLine(3)).toHaveAttribute("data-state", "waiting");
    expect(screen.getByRole("status")).toHaveTextContent("2 of 3 slots confirmed stopped");

    await later(STOP_CONFIRM_MS);
    hear([beacon(1, { stopLatched: true, stopEpoch: 5 }), beacon(2, { stopLatched: true, stopEpoch: 5 })]);
    expect(slotLine(1)).toHaveAttribute("data-state", "confirmed");
    expect(slotLine(2)).toHaveAttribute("data-state", "confirmed");
    expect(slotLine(3)).toHaveAttribute("data-state", "not_confirmed");
    expect(slotLine(3)).toHaveTextContent("Charlie");
    expect(slotLine(3)).toHaveTextContent("Nothing heard from this drone.");
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("does not confirm a drone whose pilot refused the Pause, and says why", async () => {
    answers.d1["/api/command"] = { status: "error", via: "pilot", message: "pilot refused pause: failsafe" };
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    press();
    await later(1000);
    expect(slotLine(1)).toHaveAttribute("data-state", "not_confirmed");
    expect(slotLine(1)).toHaveTextContent(/Pause was refused: \S+/);
  });

  it("stays reachable while the ground station is silent and no drone answers", async () => {
    for (const id of [STATION, "d1", "d2", "d3"]) for (const path of Object.keys(answers[id])) answers[id][path] = "never";
    act(() => useSwarmBeaconStore.getState().dropStale(Date.now() + 60_000, 3000));
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    press();
    await later(20_000);
    expect(calls).toHaveLength(7);
    for (const slot of [1, 2, 3]) expect(slotLine(slot)).toHaveAttribute("data-state", "not_confirmed");
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3");
    expect(screen.getByText(/No node put the stop on the swarm radio/)).toBeInTheDocument();
    expect(screen.getByTestId("swarm-stop")).toBeEnabled();
  });

  it("shows in the cockpit only for a drone that holds a slot", () => {
    renderWithIntl(<SwarmStopControl surface="cockpit" droneId="node:d2" compact />);
    expect(screen.getByTestId("swarm-stop")).toHaveAccessibleName("Stop swarm");
    cleanup();
    renderWithIntl(<SwarmStopControl surface="cockpit" droneId="node:loner" compact />);
    expect(screen.queryByTestId("swarm-stop")).toBeNull();
  });

  it("keeps the result in the cockpit when the station that lists the slots goes silent", async () => {
    renderWithIntl(<SwarmStopControl surface="cockpit" droneId="node:d2" compact />);
    press();
    await later(1000);
    act(() => useSwarmBeaconStore.getState().clear());
    await later(STOP_CONFIRM_MS);
    expect(slotLine(3)).toHaveAttribute("data-state", "not_confirmed");
    expect(screen.getByTestId("swarm-stop")).toBeEnabled();
  });
});

describe("Resume swarm", () => {
  const latched = (slot: number) => beacon(slot, { stopLatched: true, stopEpoch: 5 });

  async function confirmResume() {
    fireEvent.click(screen.getByRole("button", { name: "Resume swarm" }));
    const dialog = screen.getByRole("dialog", { name: /Resume the swarm/ });
    expect(calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Resume swarm" }));
    await later(20_000);
  }

  it("clears the latch before it hands any drone back, and names the ones that did not answer", async () => {
    hear([latched(1), latched(2)], { latched: true, epoch: 5 });
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    // A stop sent from somewhere else: its state is one press away.
    fireEvent.click(screen.getByTestId("swarm-stop-details"));
    await confirmResume();
    const firstHandBack = calls.findIndex((c) => c.endsWith("swarmResume"));
    const lastClear = calls.findLastIndex((c) => c.endsWith("/api/swarm/resume"));
    expect(calls).toContain(`${STATION} /api/swarm/resume`);
    expect(firstHandBack).toBeGreaterThan(lastClear);
    expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/2 of 3 drones handed back.*Charlie/), "warning");
  });

  it("keeps the stop and hands nobody back when no node took the resume", async () => {
    for (const id of [STATION, "d1"]) answers[id]["/api/swarm/resume"] = "refused";
    hear([latched(1), latched(2)], { latched: true, epoch: 5 });
    renderWithIntl(<SwarmStopControl surface="dashboard" />);
    fireEvent.click(screen.getByTestId("swarm-stop-details"));
    await confirmResume();
    expect(calls.some((c) => c.endsWith("swarmResume"))).toBe(false);
    expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/stop is still in force/), "error");
  });
});
