/**
 * Fly asks about unsaved edits before it selects a drone or opens the Cockpit
 * tab, on another drone and on the selected one.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { openFlightScreen } from "@/components/cockpit/flight/open-flight-screen";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";

const discard = vi.fn();
const answer = () => useDirtyPanelsStore.getState();

beforeEach(() => {
  vi.clearAllMocks();
  useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
  useDroneManager.setState({ selectedDroneId: "alpha" });
  useUiStore.setState({ pendingDetailTab: null });
  answer().register("power", 1, { save: async () => ({ ok: true }), discard });
});

describe("Fly with unsaved edits", () => {
  it.each(["alpha", "bravo"])("changes nothing until the operator answers (%s)", (target) => {
    const onOpened = vi.fn();
    openFlightScreen(target, onOpened);
    expect(answer().pendingLeave).not.toBeNull();
    expect(useDroneManager.getState().selectedDroneId).toBe("alpha");
    expect(useUiStore.getState().pendingDetailTab).toBeNull();
    expect(onOpened).not.toHaveBeenCalled();

    answer().discardAndLeave();
    expect(discard).toHaveBeenCalledTimes(1);
    expect(useDroneManager.getState().selectedDroneId).toBe(target);
    expect(useUiStore.getState().pendingDetailTab).toBe("cockpit");
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("Stay keeps the drone and the page", () => {
    openFlightScreen("bravo");
    answer().stay();
    expect(useDroneManager.getState().selectedDroneId).toBe("alpha");
    expect(useUiStore.getState().pendingDetailTab).toBeNull();
    expect(answer().panels.size).toBe(1);
  });
});
