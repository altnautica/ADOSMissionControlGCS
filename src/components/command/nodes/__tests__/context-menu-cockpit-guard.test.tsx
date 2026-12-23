/**
 * @license GPL-3.0-only
 *
 * "Open in cockpit" in the node menu leaves the page on screen, so it waits for
 * the operator's answer about unsaved edits like every other way out.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";
import { NodeContextMenu } from "../NodeContextMenu";

afterEach(() => {
  cleanup();
  useUiStore.setState({ pendingDetailTab: null });
  useDroneManager.setState({ selectedDroneId: null });
});

describe("NodeContextMenu · Open in cockpit", () => {
  it("changes nothing until the operator answers", () => {
    const node = {
      _id: "node-b", deviceId: "b", name: "Bravo", profile: "drone", fcConnected: true, transportOpen: true,
    } as unknown as FleetNodeEntry;
    useDirtyPanelsStore.getState().register("page", 2, { save: async () => ({ ok: true }), discard: () => {} });
    renderWithIntl(
      <ToastProvider>
        <NodeContextMenu node={node} x={0} y={0} onClose={vi.fn()} onOpen={vi.fn()} onForget={vi.fn()} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in cockpit" }));
    expect(useDroneManager.getState().selectedDroneId).toBeNull();
    expect(useUiStore.getState().pendingDetailTab).toBeNull();

    useDirtyPanelsStore.getState().discardAndLeave();
    expect(useDroneManager.getState().selectedDroneId).toBe("node-b");
    expect(useUiStore.getState().pendingDetailTab).toBe("cockpit");
  });
});
