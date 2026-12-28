/**
 * @license GPL-3.0-only
 *
 * The bridge reads the status rows it writes, so a write of what is already
 * there would run it again without end and redial every drone's video.
 */

import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("@/lib/agent/relayed-status-client", () => ({ fetchRelayedStatus: async () => ({ peers: [] }) }));
vi.mock("@/lib/agent/fleet-slots-client", () => ({ fetchFleetSlots: async () => null }));

import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../tests/helpers/fleet-member";
import { RelayedDroneBridge } from "../RelayedDroneBridge";

afterEach(() => {
  cleanup();
  useFleetMembersStore.setState({ byGround: {} });
  useCommandFleetStore.setState({ nodeStatuses: {} });
  useLocalNodesStore.setState({ nodes: [] });
});

it("writes a hotspot drone's row once per change, and never for the same figures", () => {
  useLocalNodesStore.setState({
    nodes: [
      { deviceId: "gs-1", name: "Ground", hostname: "http://192.168.1.50:8080", apiKey: "k", profile: "ground-station", pairedAt: 0 },
    ],
  });
  const drone = fleetMember(1, { battery_pct: 71 });
  const show = (member: typeof drone) =>
    act(() => useFleetMembersStore.getState().setGround("gs-1", fleetTable({ ...member, video: { ...member.video } })));
  const row = () => useCommandFleetStore.getState().nodeStatuses[drone.device_id];

  show(drone);
  render(<RelayedDroneBridge />);
  const first = row();
  expect(first.telemetry?.battery?.remaining).toBe(71);

  let writes = 0;
  const stop = useCommandFleetStore.subscribe(() => writes++);
  show(drone);
  expect(writes).toBeLessThanOrEqual(1); // Only the time it was heard may move.
  expect(row().telemetry).toEqual(first.telemetry);

  writes = 0;
  show({ ...drone, battery_pct: 70 });
  expect(writes).toBe(1);
  expect(row().telemetry?.battery?.remaining).toBe(70);
  stop();
});
