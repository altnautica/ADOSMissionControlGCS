/**
 * The fence uploaded from the Geofence page passes the same check as one sent
 * from the planner: a fence the open mission crosses stays off the vehicle.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";
import messages from "../../../locales/en.json";

const h = vi.hoisted(() => ({ toast: vi.fn(), crossesFence: false }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/lib/planner/fence-upload-guard", () => ({
  currentFenceUploadPlan: () => ({}),
  checkFenceUpload: () => ({ missionErrorCount: 0, crossesFence: h.crossesFence, rallyOutsideFence: false }),
}));

import { FenceTools } from "@/components/fc/safety/FenceTools";
import { MockProtocol } from "@/mock/mock-protocol";
import { useGeofenceStore } from "@/stores/geofence-store";
import { usePanelCacheStore } from "@/stores/panel-cache-store";

const uploadFence = vi.fn(async () => ({ success: true, message: "uploaded" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  useGeofenceStore.setState({ uploadFence } as never);
  const protocol = new MockProtocol("ardupilot-copter");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  usePanelCacheStore.getState().clear();
});

async function upload() {
  renderWithIntl(<FenceTools values={{ get: () => undefined, has: () => false }} dirty={new Set()} set={() => {}} />);
  const button = await screen.findByRole("button", { name: messages.geofence.panel.uploadPoints });
  await act(async () => { fireEvent.click(button); });
}

describe("fence upload from the Geofence page", () => {
  it("refuses a fence the mission crosses, with the planner's reason", async () => {
    h.crossesFence = true;
    await upload();
    expect(uploadFence).not.toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith(messages.planner.send.fenceCrossed, "error");
  });

  it("uploads a fence the mission stays inside", async () => {
    h.crossesFence = false;
    await upload();
    expect(uploadFence).toHaveBeenCalledTimes(1);
  });
});
