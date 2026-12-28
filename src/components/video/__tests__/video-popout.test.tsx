/**
 * @license GPL-3.0-only
 *
 * A drone's video window works from what this browser has stored, and names the
 * missing step when it has no picture.
 */

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ focusFleetMember: vi.fn(), releaseFleetFocus: vi.fn() }));
vi.mock("@/lib/api/ground-station/fleet-members", () => api);
vi.mock("../FleetMemberVideo", () => ({
  FleetMemberVideo: ({ focused }: { focused: boolean }) => <div data-testid="video" data-focused={focused} />,
}));

import { fleetMember, fleetTable } from "../../../../tests/helpers/fleet-member";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { STATION_ANSWER_MS, VideoPopout } from "../VideoPopout";

const STATION = "ground-0001";
const drone = fleetMember(3);

const popoutState = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-popout-state]")?.dataset.popoutState;

beforeEach(() => {
  vi.useFakeTimers();
  api.focusFleetMember.mockResolvedValue({
    device_id: drone.device_id,
    granted: true,
    tier: "main",
    reason: null,
    released: [],
  });
  api.releaseFleetFocus.mockResolvedValue({ released: true });
  useLocalNodesStore.setState({
    nodes: [
      {
        deviceId: STATION,
        name: "Ground",
        hostname: "http://192.168.4.1:8080",
        apiKey: "k",
        profile: "ground-station",
        pairedAt: 1,
      },
    ],
  });
  useFleetMembersStore.setState({ byGround: {} });
});
afterEach(async () => {
  cleanup();
  await vi.advanceTimersByTimeAsync(0);
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("plays the drone under its own focus lease, with its name, link and quality", async () => {
  useFleetMembersStore.getState().setGround(STATION, fleetTable(drone));
  const { unmount } = renderWithIntl(<VideoPopout deviceId={drone.device_id} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(api.focusFleetMember).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("video").dataset.focused).toBe("true");
  expect(screen.getByRole("banner").textContent).toContain("Drone 3");
  expect(screen.getByRole("banner").textContent).toContain("Wi-Fi");
  expect(screen.getByRole("banner").textContent).toContain("Standard quality");
  expect(document.title).toBe("Drone 3");
  unmount();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.releaseFleetFocus).toHaveBeenCalledTimes(1);
});

it("shows the always-on stream and the reason when focus is refused", async () => {
  api.focusFleetMember.mockResolvedValue({
    device_id: drone.device_id,
    granted: false,
    tier: "grid",
    reason: "Another drone was focused.",
    released: [],
  });
  useFleetMembersStore.getState().setGround(STATION, fleetTable(drone));
  renderWithIntl(<VideoPopout deviceId={drone.device_id} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByTestId("video").dataset.focused).toBe("false");
  expect(screen.getByRole("banner").textContent).toContain("High quality unavailable: Another drone was focused.");
});

it("says the drone has no link, and holds no focus for it", () => {
  useFleetMembersStore.getState().setGround(STATION, fleetTable(fleetMember(3, { bearer: "none" })));
  const { container } = renderWithIntl(<VideoPopout deviceId={drone.device_id} />);
  expect(popoutState(container)).toBe("droneNoLink");
  expect(api.focusFleetMember).not.toHaveBeenCalled();
});

it.each([
  ["stationSilent", () => {}],
  ["noStation", () => useLocalNodesStore.setState({ nodes: [] })],
  ["droneUnknown", () => useFleetMembersStore.getState().setGround(STATION, fleetTable(fleetMember(5)))],
])("looks for the drone first, then says %s", (expected, arrange) => {
  arrange();
  const { container } = renderWithIntl(<VideoPopout deviceId={drone.device_id} />);
  expect(popoutState(container)).toBe("looking");
  act(() => void vi.advanceTimersByTime(STATION_ANSWER_MS));
  expect(popoutState(container)).toBe(expected);
});
