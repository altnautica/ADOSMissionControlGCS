/**
 * New plan and Download from drone replace the whole workspace, so unsaved
 * work is offered a save first; a plan without a path is kept like any other;
 * and a recovered autosave never overwrites what is already there.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  autoSave: vi.fn(),
  flushAutoSave: vi.fn(async () => {}),
  getAutoSave: vi.fn(async (): Promise<unknown> => null),
}));
vi.mock("@/lib/mission-io", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/mission-io")>()),
  ...io,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { useMissionStore } from "@/stores/mission-store";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { useRallyStore } from "@/stores/rally-store";
import { usePlanPoiStore } from "@/stores/plan-poi-store";
import { useDroneManager } from "@/stores/drone-manager";
import { clearPlanWorkspace } from "@/lib/plan-workspace";
import { IntlWrapper } from "../../../../tests/helpers/intl-wrapper";
import { usePlanner } from "../use-planner";

const WP = { id: "w1", lat: 12.9, lon: 77.6, alt: 30 };
const RALLY = { id: "r1", lat: 12.91, lon: 77.61, alt: 40 };

const planner = () => renderHook(() => usePlanner(), { wrapper: IntlWrapper });
const planCount = () => usePlanLibraryStore.getState().plans.length;

beforeEach(() => {
  clearPlanWorkspace();
  usePlanLibraryStore.setState({ plans: [], activePlanId: null, isDirty: false, savedSnapshot: "" });
  io.autoSave.mockClear();
  io.getAutoSave.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("replacing the workspace", () => {
  it("holds a new plan until the operator answers, and cancel keeps the work", () => {
    useMissionStore.getState().setWaypoints([WP]);
    const { result } = planner();
    act(() => result.current.handleNewPlan());
    expect(result.current.pendingReplace).toBe("new");
    act(() => result.current.setPendingReplace(null));
    expect(useMissionStore.getState().waypoints).toHaveLength(1);
    expect(planCount()).toBe(0);
  });

  it("saves the open work before starting the new plan when asked to", () => {
    useMissionStore.getState().setWaypoints([WP]);
    const { result } = planner();
    act(() => result.current.handleNewPlan());
    act(() => result.current.resolveReplace(true));
    expect(useMissionStore.getState().waypoints).toHaveLength(0);
    expect(usePlanLibraryStore.getState().plans.map((p) => p.waypoints.length).sort()).toEqual([0, 1]);
    expect(result.current.pendingReplace).toBeNull();
  });

  it("asks before a download when the only unsaved work is a rally point and no plan is open", () => {
    const download = vi.fn(async () => []);
    useMissionStore.setState({ downloadMission: download });
    useDroneManager.setState({ selectedDroneId: "d1" });
    useRallyStore.setState({ points: [RALLY] });
    const { result } = planner();
    act(() => result.current.handleDownloadFromDrone());
    expect(result.current.pendingReplace).toBe("download");
    expect(download).not.toHaveBeenCalled();
    act(() => result.current.resolveReplace(false));
    expect(download).toHaveBeenCalledTimes(1);
    useDroneManager.setState({ selectedDroneId: null });
  });
});

describe("a plan without a path", () => {
  it("is autosaved, to the recovery copy and to its library plan", () => {
    vi.useFakeTimers();
    const id = usePlanLibraryStore.getState().createPlan("Rally only");
    const { result } = planner();
    // Braces: the persisted store's setter returns a promise `act` must not await.
    act(() => { useRallyStore.setState({ points: [RALLY] }); });
    expect(io.autoSave).toHaveBeenLastCalledWith([], expect.anything(), expect.objectContaining({ rally: [RALLY] }));
    act(() => { vi.advanceTimersByTime(3500); });
    expect(usePlanLibraryStore.getState().plans.find((p) => p.id === id)?.rally).toEqual([RALLY]);
    expect(result.current.pendingReplace).toBeNull();
  });

  it("is cleared, points of interest included, only after the confirmation", () => {
    usePlanPoiStore.setState({ points: [{ id: "p1", label: "Tower", lat: 12.9, lon: 77.6 }] });
    const { result } = planner();
    act(() => result.current.handleClearAll());
    expect(result.current.showClearConfirm).toBe(true);
    act(() => result.current.confirmClear());
    expect(usePlanPoiStore.getState().points).toHaveLength(0);
    act(() => result.current.undo());
    expect(usePlanPoiStore.getState().points).toHaveLength(1);
  });
});

describe("autosave recovery", () => {
  it("brings the path back but keeps rally points already placed", async () => {
    io.getAutoSave.mockResolvedValue({
      metadata: { name: "Recovered" },
      waypoints: [WP],
      rally: [{ ...RALLY, id: "old" }],
    });
    useRallyStore.setState({ points: [RALLY] });
    planner();
    await waitFor(() => expect(useMissionStore.getState().waypoints).toHaveLength(1));
    expect(useRallyStore.getState().points.map((p) => p.id)).toEqual(["r1"]);
  });
});
