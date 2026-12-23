/**
 * What a page's spec may say beyond its fields: a problem between parameters, a
 * question before saving, names and numbers of its own, and wording that
 * depends on the vehicle. And what happens to staged edits when the page is
 * read again.
 *
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import messages from "../../../locales/en.json";
import { UnsavedChangesDialog } from "@/components/fc/shared/UnsavedChangesDialog";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import { INavBatteryProfile, INavMixerProfile } from "@/components/fc/workbench/ProfilePicker";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavMockProtocol } from "@/mock/inav-mock-protocol";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { invalidateParamList } from "@/stores/param-list-cache";
import { useParamSafetyStore } from "@/stores/param-safety-store";

const DRONE = "format-drone";
const PROBLEM = messages.fcPages.outputLimits.replace("{n}", "7");
const QUESTION = messages.fcPages.powerHelp;

const page = (over: Partial<FcPageSpec>, params = ["BATT_LOW_VOLT", "BATT_CRT_VOLT", "BATT_CAPACITY"]): FcPageSpec => ({
  id: "format", title: "power", help: "powerHelp",
  groups: [{ id: "g", title: "battery", fields: params.map((param) => ({ param })) }],
  ...over,
});
const row = (param: string) => document.querySelector<HTMLElement>(`[data-param="${param}"]`);
const input = async (param: string) => {
  await waitFor(() => expect(row(param)?.querySelector("input")).toBeTruthy());
  return row(param)!.querySelector("input")!;
};
const type = async (param: string, value: string) => fireEvent.change(await input(param), { target: { value } });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) =>
    new Response(readFileSync(path.resolve(__dirname, `../../../public${url}`))));
});
beforeEach(() => {
  vi.clearAllMocks();
  useNodeRegistryStore.getState().attachFc(DRONE, DRONE);
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  invalidateParamList();
  usePanelCacheStore.getState().clear();
  useNodeRegistryStore.getState().clear();
  useParamSafetyStore.getState().clear();
  useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
  useFcNavStore.setState(useFcNavStore.getInitialState(), true);
});

function connect(firmware: "ardupilot-copter" | "px4" = "ardupilot-copter") {
  const protocol = new MockProtocol(firmware);
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() }, DRONE);
  return { protocol, write: vi.spyOn(protocol, "setParameter") };
}

describe("a problem between parameters", () => {
  const spec = page({ problem: () => [{ key: "outputLimits", values: { n: 7 }, params: ["BATT_LOW_VOLT", "BATT_CRT_VOLT"] }] });

  it("is said in both rows, and does not refuse an edit of another parameter", async () => {
    const { write } = connect();
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    await type("BATT_CAPACITY", "4000");
    expect(row("BATT_LOW_VOLT")).toHaveTextContent(PROBLEM);
    expect(row("BATT_CRT_VOLT")).toHaveTextContent(PROBLEM);
    expect(row("BATT_LOW_VOLT")!.querySelector("input")).toHaveAccessibleDescription(PROBLEM);
    expect(row("BATT_CAPACITY")).not.toHaveTextContent(PROBLEM);
    await press("Save");
    expect(write.mock.calls).toEqual([["BATT_CAPACITY", 4000]]);
  });

  it("refuses the save of either, by the button and by the shortcut", async () => {
    const { write } = connect();
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    await type("BATT_CRT_VOLT", "11");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    let outcome: unknown;
    await act(async () => { outcome = await useFcPanelActionsStore.getState().saveToRam?.(); });
    expect(outcome).toEqual({ attempted: 1, ok: false, message: PROBLEM });
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses every save when it names no parameter", async () => {
    connect();
    renderWithIntl(<FcWorkbenchPage spec={page({ problem: () => ({ key: "outputLimits", values: { n: 7 } }) })} />);
    await type("BATT_CAPACITY", "4000");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("a question before saving", () => {
  it("holds the save until it is answered, and names what was edited", async () => {
    const { write } = connect();
    const confirm = vi.fn((_v: unknown, changed: ReadonlySet<string>) => (changed.has("BATT_CAPACITY") ? { key: "powerHelp" } : null));
    renderWithIntl(<FcWorkbenchPage spec={page({ confirm })} />);
    await type("BATT_CAPACITY", "4000");
    await press("Save");
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent(QUESTION);
    expect(write).not.toHaveBeenCalled();
    await press("Cancel");
    expect(write).not.toHaveBeenCalled();
    expect(row("BATT_CAPACITY")).toHaveTextContent("was");

    await press("Save");
    await act(async () => { fireEvent.click([...screen.getByRole("alertdialog").querySelectorAll("button")].at(-1)!); });
    expect(write.mock.calls).toEqual([["BATT_CAPACITY", 4000]]);
  });
});

describe("a field with its own names and numbers", () => {
  it("writes a switch's own number, and is on at that number only", async () => {
    const { protocol, write } = connect("px4");
    const breaker = { name: "CBRK_BUZZER", value: 1, type: 6, index: 0, count: 1 };
    protocol.getAllParameters = async () => [breaker];
    protocol.getParameter = async () => breaker;
    const spec = page({ groups: [{ id: "g", title: "battery", fields: [{ param: "CBRK_BUZZER", kind: "toggle", onValue: 782097 }] }] });
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    const toggle = await screen.findByRole("switch");
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    await press("Review");
    expect(screen.getByRole("list", { name: "Review" })).toHaveTextContent("On");
    await press("Save");
    expect(write.mock.calls).toEqual([["CBRK_BUZZER", 782097]]);
  });

  it("offers named values where the vehicle's metadata has none", async () => {
    connect();
    const spec = page({ groups: [{ id: "g", title: "battery", fields: [{ param: "BATT_CAPACITY", valueLabels: { 0: "minimum", 1: "maximum" } }] }] });
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    const choice = await screen.findByRole("combobox");
    fireEvent.click(choice);
    expect(await screen.findByRole("option", { name: messages.fcFields.minimum })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: messages.fcFields.maximum })).toBeInTheDocument();
  });

  it("reads and shows by what the vehicle says it is", async () => {
    const { protocol } = connect();
    const { firmwareVersionString } = protocol.getVehicleInfo();
    const spec = page({ groups: [{ id: "g", title: "battery", fields: [
      { param: "BATT_CAPACITY", reads: (_v, vehicle) => ({ label: vehicle?.firmwareVersionString === firmwareVersionString ? "minimum" : "maximum" }) },
      { param: "BATT_LOW_VOLT", showWhen: (_v, vehicle) => vehicle === null },
    ] }] });
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    await input("BATT_CAPACITY");
    expect(row("BATT_CAPACITY")).toHaveTextContent(messages.fcFields.minimum);
    expect(row("BATT_LOW_VOLT")).toBeNull();
  });
});

describe("reading the page again", () => {
  const dialog = messages.panelCommit.unsavedDialog;

  async function editThenRefresh() {
    const { protocol, write } = connect();
    const read = vi.spyOn(protocol, "getParameter");
    renderWithIntl(<><FcWorkbenchPage spec={page({})} /><UnsavedChangesDialog /></>);
    await type("BATT_CAPACITY", "4000");
    read.mockClear();
    await press("Refresh");
    expect(screen.getByRole("alertdialog", { name: dialog.title })).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    return { read, write };
  }

  it("asks about staged edits first, and Stay keeps them", async () => {
    const { read } = await editThenRefresh();
    await press(dialog.stay);
    expect(row("BATT_CAPACITY")!.querySelector("input")).toHaveValue(4000);
    expect(read).not.toHaveBeenCalled();
  });

  it("goes on after Save", async () => {
    const { read, write } = await editThenRefresh();
    await act(async () => { fireEvent.click([...screen.getByRole("alertdialog").querySelectorAll("button")].at(-1)!); });
    expect(write.mock.calls).toEqual([["BATT_CAPACITY", 4000]]);
    await waitFor(() => expect(read).toHaveBeenCalled());
  });
});

describe("an iNav page whose list arrives late", () => {
  it("keeps an edit made meanwhile and adds what the list brought", async () => {
    const protocol = new INavMockProtocol({ vehicleClass: "copter" });
    await protocol.connect(null as never);
    const list = await protocol.getAllParameters();
    const later = Promise.withResolvers<typeof list>();
    vi.spyOn(protocol, "getAllParameters").mockReturnValue(later.promise);
    selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() }, DRONE);
    renderWithIntl(<FcWorkbenchPage spec={{
      id: "late", title: "power", help: "powerHelp",
      groups: [{ id: "g", title: "battery", fields: [{ param: "failsafe_delay" }] }, { id: "m", title: "outputs", match: /^failsafe_off_/ }],
    }} />);
    const before = (await input("failsafe_delay")).value;
    await type("failsafe_delay", String(Number(before) + 3));
    await act(async () => later.resolve(list));
    await waitFor(() => expect(row("failsafe_off_delay")?.querySelector("input")).toBeTruthy());
    expect(row("failsafe_delay")!.querySelector("input")!.value).toBe(String(Number(before) + 3));
    expect(useDirtyPanelsStore.getState().panels.get("late")?.count).toBe(1);
    await protocol.disconnect();
  });
});

describe("an iNav vehicle", () => {
  async function connectVtol() {
    const protocol = new INavMockProtocol({ vehicleClass: "plane" });
    await protocol.connect(null as never);
    selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() }, DRONE);
    return protocol;
  }

  it("becomes the aircraft its other mixer profile describes", async () => {
    const protocol = await connectVtol();
    const held = () => useDroneManager.getState().drones.get(DRONE)!.vehicleInfo;
    vi.spyOn(protocol, "selectMixerProfile").mockImplementation(async () => {
      vi.spyOn(protocol, "getVehicleInfo").mockReturnValue({ ...held(), vehicleClass: "copter", vehicleType: 2 });
      return { success: true, resultCode: 0, message: "" };
    });
    renderWithIntl(<INavMixerProfile reload={() => {}} />);
    fireEvent.click(await screen.findByRole("combobox"));
    await act(async () => { fireEvent.click(await screen.findByRole("option", { name: "2" })); });
    await waitFor(() => expect(held()).toMatchObject({ vehicleClass: "copter", vehicleType: 2 }));
    await protocol.disconnect();
  });

  it("reads its list again after a profile switch", async () => {
    const protocol = await connectVtol();
    const list = vi.spyOn(protocol, "getAllParameters");
    const spec = page({ actions: INavBatteryProfile, groups: [{ id: "m", title: "outputs", match: /^failsafe_off_/ }] });
    renderWithIntl(<FcWorkbenchPage spec={spec} />);
    await input("failsafe_off_delay");
    expect(list).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole("combobox", { name: messages.fcWorkbench.batteryProfile }));
    await act(async () => { fireEvent.click(await screen.findByRole("option", { name: "2" })); });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await input("failsafe_off_delay");
    await protocol.disconnect();
  });

  it("names options as the vehicle numbers them", async () => {
    const protocol = await connectVtol();
    const read = protocol.settings.getSettingInfo;
    vi.spyOn(protocol.settings, "getSettingInfo").mockImplementation(async (name) =>
      ({ ...(await read(name)), min: 0, max: 1, value: 1, enumValues: ["FIRST", "SECOND"] }));
    renderWithIntl(<FcWorkbenchPage spec={page({}, ["failsafe_procedure"])} />);
    expect(await screen.findByRole("combobox")).toHaveTextContent("SECOND");
    await protocol.disconnect();
  });

  it("reports a setting that did not answer instead of leaving it out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
    const protocol = await connectVtol();
    const read = protocol.settings.getSettingInfo;
    vi.spyOn(protocol.settings, "getSettingInfo").mockImplementation(async (name) => {
      if (name === "failsafe_off_delay") throw new Error("MSP request timed out");
      return read(name);
    });
    renderWithIntl(<FcWorkbenchPage spec={page({}, ["failsafe_delay", "failsafe_off_delay"])} />);
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent("MSP request timed out");
    vi.useRealTimers();
    await protocol.disconnect();
  });
});

describe("a field the settings search opened", () => {
  it("scrolls the page itself and nothing around it", async () => {
    connect();
    const around = vi.fn();
    vi.stubGlobal("CSS", { escape: (s: string) => s });
    Element.prototype.scrollIntoView = around;
    Element.prototype.animate = vi.fn() as never;
    renderWithIntl(<FcWorkbenchPage spec={page({})} />);
    await input("BATT_CAPACITY");
    const scroller = document.querySelector<HTMLElement>("[data-fc-page]")!;
    vi.spyOn(row("BATT_CAPACITY")!, "getBoundingClientRect").mockReturnValue({ top: 900, height: 36 } as DOMRect);
    act(() => useFcNavStore.getState().open("format", "BATT_CAPACITY"));
    await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(0));
    expect(around).not.toHaveBeenCalled();
  });
});
