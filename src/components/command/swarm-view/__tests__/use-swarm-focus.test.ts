/**
 * @license GPL-3.0-only
 *
 * Focus on the swarm board: several drones at once, and none is still held
 * after the board closes.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/ground-station/fleet-request", () => ({ fleetRequest: h.request }));

import { useFleetFocusStore } from "@/stores/fleet-focus-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../../tests/helpers/fleet-member";
import { useSwarmFocus } from "../use-swarm-focus";

const heldAtStation = () => Object.keys(useFleetFocusStore.getState().byDevice);

beforeEach(() => {
  vi.useFakeTimers();
  h.request.mockReset().mockResolvedValue({ device_id: "", granted: true, tier: "main", reason: null, released: [] });
  useLocalNodesStore.setState({
    nodes: [{ deviceId: "gs-1", name: "Ground", hostname: "http://192.168.1.50:8080", apiKey: "k", profile: "ground-station", pairedAt: 0 }],
  });
  useFleetMembersStore.getState().setGround("gs-1", fleetTable(fleetMember(1), fleetMember(2)));
});
afterEach(() => {
  useFleetMembersStore.setState({ byGround: {}, watchers: 0 });
  vi.useRealTimers();
});

it("holds several drones, lets one go, and drops the rest when the board closes", async () => {
  const { result, unmount } = renderHook(() => useSwarmFocus());
  act(() => {
    result.current.toggle("drone-0001");
    result.current.toggle("drone-0002");
    result.current.toggle("drone-unknown");
  });
  expect([...result.current.held]).toEqual(["drone-0001", "drone-0002"]);
  act(() => result.current.toggle("drone-0001"));
  expect([...result.current.held]).toEqual(["drone-0002"]);
  expect(heldAtStation()).toContain("drone-0002");

  unmount();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(heldAtStation()).toEqual([]);
});
