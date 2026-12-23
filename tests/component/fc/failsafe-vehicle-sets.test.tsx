/**
 * Rover and Sub have their own failsafe parameters, and the same FS_OPTIONS
 * bit means something else on a Rover than on a Copter: the labels come from
 * the connected vehicle's metadata.
 *
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";
import { failsafePage } from "@/components/fc/pages/failsafe";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import { MockProtocol } from "@/mock/mock-protocol";
import type { MockFirmware } from "@/mock/mock-firmware";
import { usePanelCacheStore } from "@/stores/panel-cache-store";

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) =>
    new Response(readFileSync(path.resolve(__dirname, `../../../public${url}`))));
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  usePanelCacheStore.getState().clear();
});

function open(firmware: MockFirmware) {
  const protocol = new MockProtocol(firmware);
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  renderWithIntl(<FcWorkbenchPage spec={failsafePage} />);
}

const row = (param: string) => document.querySelector(`[data-param="${param}"]`);

describe("failsafe page", () => {
  it("shows a rover its own action and option bits, and no altitude fence", async () => {
    open("ardupilot-rover");
    const options = await screen.findByRole("button", { name: "Failsafe options" });
    expect(row("FS_ACTION")).not.toBeNull();
    expect(row("TERRAIN_ENABLE")).toBeNull();
    expect(row("FS_PILOT_INPUT")).toBeNull();
    fireEvent.click(options);
    expect(await screen.findByRole("checkbox", { name: /Failsafe enabled in Hold mode/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Release Gripper/ })).toBeNull();
  });

  it("shows a sub its pilot-input, terrain and hull failsafes, and no FS_OPTIONS", async () => {
    open("ardupilot-sub");
    await waitFor(() => expect(row("FS_PILOT_INPUT")).not.toBeNull());
    expect(row("FS_TERRAIN_ENAB")).not.toBeNull();
    expect(row("FS_LEAK_ENABLE")).not.toBeNull();
    expect(row("FS_OPTIONS")).toBeNull();
  });

  it("names a battery action as this vehicle's firmware does", async () => {
    open("ardupilot-plane");
    const action = await screen.findByRole("combobox", { name: "Low battery failsafe action" });
    fireEvent.click(action);
    expect(screen.getByRole("option", { name: /^RTL/ })).toBeInTheDocument();
    expect(row("FS_SHORT_ACTN")).not.toBeNull();
    expect(row("FS_THR_ENABLE")).toBeNull();
  });
});
