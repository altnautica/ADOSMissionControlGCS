/**
 * @license GPL-3.0-only
 * The inspector's own upload buttons refuse what the upload dialog refuses: a
 * fence the mission crosses, and rally points the fence forbids.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import messages from "../../../../locales/en.json";
import { GeofenceEditor } from "@/components/planner/GeofenceEditor";
import { RallyPointEditor } from "@/components/planner/RallyPointEditor";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useGeofenceStore } from "@/stores/geofence-store";
import { useMissionStore } from "@/stores/mission-store";
import { useRallyStore } from "@/stores/rally-store";
import type { DroneProtocol } from "@/lib/protocol/types";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";

const uploadFence = vi.fn(async () => ({ success: true, message: "ok" }));
const uploadRallyPoints = vi.fn(async () => ({ success: true, message: "ok" }));

beforeEach(() => {
  toast.mockClear();
  uploadFence.mockClear();
  uploadRallyPoints.mockClear();
  const protocol = {
    getVehicleInfo: () => null,
    uploadRallyPoints: async () => ({ success: true, resultCode: 0, message: "ok" }),
  } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "Alpha", protocol } as ManagedDrone]]),
    selectedDroneId: "d1",
  });
  const fence = useGeofenceStore.getState();
  fence.clearFence();
  fence.setEnabled(true);
  fence.setFenceType("polygon");
  fence.setPolygonPoints([[47.0, 8.0], [47.0, 8.01], [47.01, 8.01], [47.01, 8.0]]);
  fence.setMaxAltitude(100);
  useGeofenceStore.setState({ uploadFence });
  useRallyStore.setState({ points: [], uploadRallyPoints });
  useMissionStore.setState({ waypoints: [] });
});
afterEach(cleanup);

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("geofence inspector upload", () => {
  it("refuses a fence the mission crosses and says why", async () => {
    useMissionStore.setState({
      waypoints: [
        { id: "a", lat: 47.005, lon: 8.005, alt: 30 },
        { id: "b", lat: 47.005, lon: 8.02, alt: 30 },
      ],
    });
    renderWithIntl(<GeofenceEditor />);
    await press(messages.geofence.uploadFence);
    expect(uploadFence).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(messages.planner.send.fenceCrossed, "error");
  });

  it("uploads a fence the mission keeps to", async () => {
    useMissionStore.setState({
      waypoints: [
        { id: "a", lat: 47.004, lon: 8.004, alt: 30 },
        { id: "b", lat: 47.006, lon: 8.006, alt: 30 },
      ],
    });
    renderWithIntl(<GeofenceEditor />);
    await press(messages.geofence.uploadFence);
    expect(uploadFence).toHaveBeenCalledTimes(1);
  });
});

describe("rally inspector upload", () => {
  it("refuses a rally point outside the fence, and uploads it once moved inside", async () => {
    useRallyStore.setState({ points: [{ id: "r1", lat: 47.02, lon: 8.02, alt: 40 }] });
    renderWithIntl(<RallyPointEditor />);
    await press(messages.rally.uploadRally);
    expect(uploadRallyPoints).not.toHaveBeenCalled();
    expect(screen.getByText(messages.planner.send.rallyOutsideFence)).toBeInTheDocument();

    act(() => useRallyStore.setState({ points: [{ id: "r1", lat: 47.005, lon: 8.005, alt: 40 }] }));
    await press(messages.rally.uploadRally);
    expect(uploadRallyPoints).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(messages.planner.send.rallyOutsideFence)).toBeNull();
  });
});
