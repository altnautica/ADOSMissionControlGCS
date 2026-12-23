/**
 * ArduPilot watches up to sixteen batteries. The page shows one at a time, and
 * neither the picker nor the settings search drops an edit of the one on show.
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneStore } from "@/stores/drone-store";
import { invalidateParamList } from "@/stores/param-list-cache";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { AP_BATTERIES, batteryOf } from "../../pages/ap-batteries";
import { useFcNavStore } from "../../workbench/nav-store";
import { PowerPage } from "../PowerPage";

const row = (param: string) => document.querySelector<HTMLElement>(`[data-param="${param}"]`);
const picker = () => screen.getByRole("combobox", { name: "Battery" });
const pick = (name: RegExp) => {
  fireEvent.click(picker());
  fireEvent.click(screen.getByRole("option", { name }));
};

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(path.join(process.cwd(), `public${url}`))));
});
beforeEach(async () => {
  const protocol = new MockProtocol("ardupilot-copter");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  renderWithIntl(<PowerPage />);
  await waitFor(() => expect(row("BATT_LOW_VOLT")?.querySelector("input")).toBeTruthy());
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  invalidateParamList();
  usePanelCacheStore.getState().clear();
  useFcNavStore.setState({ focus: null, pendingPage: null });
});

it("shows one battery, and the next one when it is picked", async () => {
  expect(row("BATT2_LOW_VOLT")).toBeNull();
  pick(/2/);
  await waitFor(() => expect(row("BATT2_LOW_VOLT")).toBeTruthy());
  expect(row("BATT_LOW_VOLT")).toBeNull();
});

it("follows the settings search to the battery of the setting", async () => {
  act(() => useFcNavStore.getState().open("power", "BATT2_CAPACITY"));
  await waitFor(() => expect(row("BATT2_CAPACITY")).toBeTruthy());
});

it("asks about an unsaved edit before it shows another battery", async () => {
  const field = row("BATT_LOW_VOLT")!.querySelector("input")!;
  fireEvent.change(field, { target: { value: "14.2" } });
  fireEvent.blur(field);
  await waitFor(() => expect(useDirtyPanelsStore.getState().panels.size).toBe(1));
  // Another setting of the battery on show leaves nothing behind.
  act(() => useFcNavStore.getState().open("power", "BATT_CAPACITY"));
  expect(useDirtyPanelsStore.getState().pendingLeave).toBeNull();
  pick(/2/);
  expect(useDirtyPanelsStore.getState().pendingLeave).not.toBeNull();
  expect(row("BATT_LOW_VOLT")).toBeTruthy();
});

it("tells the batteries apart by the prefix the firmware uses", () => {
  expect(AP_BATTERIES).toHaveLength(16);
  expect(["BATT_CAPACITY", "BATT9_LOW_VOLT", "BATTG_MONITOR", "BATTERY_X", "MOT_BAT_IDX"].map(batteryOf))
    .toEqual(["BATT", "BATT9", "BATTG", undefined, undefined]);
});
