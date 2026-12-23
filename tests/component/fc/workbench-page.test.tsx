/**
 * A page made of a spec: what it shows for the connected vehicle, what an
 * edit looks like, and what reaches the vehicle on Save.
 *
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { bfFailsafePage } from "@/components/fc/pages/bf-failsafe";
import { inavFailsafePage } from "@/components/fc/pages/inav-failsafe";
import { outputsPage } from "@/components/fc/pages/outputs";
import { powerPage } from "@/components/fc/pages/power";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavMockProtocol } from "@/mock/inav-mock-protocol";
import { MockProtocol } from "@/mock/mock-protocol";
import type { MockFirmware } from "@/mock/mock-firmware";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import messages from "../../../locales/en.json";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useDroneStore } from "@/stores/drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { invalidateParamList } from "@/stores/param-list-cache";
import { useParamSafetyStore } from "@/stores/param-safety-store";

const DRONE = "workbench-drone";
/** No drawing: these are about the controls. */
const plain = (spec: FcPageSpec): FcPageSpec => ({ ...spec, visual: undefined });

const row = (param: string) => document.querySelector<HTMLElement>(`[data-param="${param}"]`);
const input = async (param: string) => {
  await waitFor(() => expect(row(param)?.querySelector("input")).toBeTruthy());
  return row(param)!.querySelector("input")!;
};
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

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
  useParamSafetyStore.setState(useParamSafetyStore.getInitialState(), true);
});

function connect(firmware: MockFirmware): MockProtocol {
  const protocol = new MockProtocol(firmware);
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() }, DRONE);
  return protocol;
}

describe("a spec page over parameters", () => {
  it("marks an edit with its previous value, reviews it and saves it", async () => {
    const protocol = connect("ardupilot-copter");
    const write = vi.spyOn(protocol, "setParameter");
    renderWithIntl(<FcWorkbenchPage spec={plain(powerPage)} />);
    const field = await input("BATT_LOW_VOLT");
    const before = field.value;
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    fireEvent.change(field, { target: { value: "13.2" } });
    expect(row("BATT_LOW_VOLT")).toHaveTextContent(`was ${before} V`);
    expect(screen.getByText("1 change")).toBeInTheDocument();
    await press("Review");
    expect(within(screen.getByRole("list", { name: "Review" })).getByText("13.2 V")).toBeInTheDocument();

    await press("Save");
    expect(write.mock.calls).toEqual([["BATT_LOW_VOLT", 13.2]]);
    // ArduPilot stored the value itself, so nothing is left to do.
    await waitFor(() => expect(row("BATT_LOW_VOLT")).not.toHaveTextContent("was"));
    expect(screen.queryByRole("button", { name: "Write to flash" })).toBeNull();
  });

  it("stores a Betaflight page with the save itself, in one write to flash", async () => {
    const protocol = connect("betaflight");
    const stored = vi.spyOn(protocol, "commitParamsToFlash");
    renderWithIntl(<FcWorkbenchPage spec={plain(bfFailsafePage)} />);
    fireEvent.change(await input("BF_FS_THROTTLE"), { target: { value: "1111" } });
    await press("Save");
    await waitFor(() => expect(toast).toHaveBeenCalledWith(messages.panelCommit.flashWritten, "success"));
    expect(stored).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Write to flash" })).toBeNull();
  });

  it("shows what the board made of a value when it stored the page", async () => {
    const protocol = connect("betaflight");
    const store = protocol.commitParamsToFlash.bind(protocol);
    // The board checks the whole configuration on this write and changes what does not fit.
    vi.spyOn(protocol, "commitParamsToFlash").mockImplementation(async () => {
      await protocol.setParameter("BF_FS_THROTTLE", 1000);
      return store();
    });
    renderWithIntl(<FcWorkbenchPage spec={plain(bfFailsafePage)} />);
    const field = await input("BF_FS_THROTTLE");
    fireEvent.change(field, { target: { value: "1111" } });
    await press("Save");
    await waitFor(() => expect(row("BF_FS_THROTTLE")).toHaveTextContent(/The flight controller set this to 1000/));
    expect(field.value).toBe("1000");
    expect(useDirtyPanelsStore.getState().panels.size).toBe(0);
    // The next edit is the operator's own again.
    fireEvent.change(field, { target: { value: "1200" } });
    expect(row("BF_FS_THROTTLE")).not.toHaveTextContent(/set this to/);
  });

  it("discards every edit at once", async () => {
    connect("ardupilot-copter");
    renderWithIntl(<FcWorkbenchPage spec={plain(powerPage)} />);
    const field = await input("BATT_LOW_VOLT");
    const before = field.value;
    fireEvent.change(field, { target: { value: "9" } });
    expect(useDirtyPanelsStore.getState().panels.get("power")?.count).toBe(1);
    await press("Discard");
    expect(field.value).toBe(before);
    expect(useDirtyPanelsStore.getState().panels.size).toBe(0);
  });

  it("offers to read the settings a saved switch brought", async () => {
    const protocol = connect("ardupilot-copter");
    const { getAllParameters, getParameter } = protocol;
    const held = new Map([["GRIP_ENABLE", 0], ["GRIP_GRAB", 1900]]);
    const answer = (name: string) => ({ name, value: held.get(name)!, type: 9, index: 0, count: 2 });
    // The vehicle lists the rest of the group only while the switch is on.
    protocol.getAllParameters = async () => [
      ...(await getAllParameters.call(protocol)).filter((p) => !p.name.startsWith("GRIP_")),
      ...[...held.keys()].filter((name) => name === "GRIP_ENABLE" || held.get("GRIP_ENABLE") === 1).map(answer),
    ];
    protocol.getParameter = async (name) => (held.has(name) ? answer(name) : getParameter.call(protocol, name));
    vi.spyOn(protocol, "setParameter").mockImplementation(async (name, value) => {
      held.set(name, value);
      return { success: true, resultCode: 0, message: "", value };
    });
    renderWithIntl(<FcWorkbenchPage spec={{ id: "gripper", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", match: /^GRIP_/ }] }} />);
    fireEvent.click(await screen.findByRole("switch"));
    expect(screen.queryByRole("button", { name: messages.fcWorkbench.readThem })).toBeNull();
    await press("Save");
    expect(row("GRIP_GRAB")).toBeNull();
    await press(messages.fcWorkbench.readThem);
    fireEvent.click(await screen.findByRole("button", { name: /^Advanced/ }));
    expect((await input("GRIP_GRAB")).value).toBe("1900");
    expect(screen.queryByRole("button", { name: messages.fcWorkbench.readThem })).toBeNull();
  });

  describe("a value outside the documented range", () => {
    const gripper: FcPageSpec = { id: "gripper", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", fields: [{ param: "GRIP_AUTOCLOSE" }, { param: "GRIP_CAN_ID" }] }] };
    async function edit(params: Record<string, string>) {
      const protocol = connect("ardupilot-copter");
      const { getAllParameters, getParameter } = protocol;
      const extra = [
        { name: "GRIP_AUTOCLOSE", value: 5, type: 9, index: 0, count: 2 },
        { name: "GRIP_CAN_ID", value: 1, type: 2, index: 1, count: 2 },
      ];
      const names = extra.map((p) => p.name);
      protocol.getAllParameters = async () => [...(await getAllParameters.call(protocol)).filter((p) => !names.includes(p.name)), ...extra];
      protocol.getParameter = async (name) => extra.find((p) => p.name === name) ?? getParameter.call(protocol, name);
      const write = vi.spyOn(protocol, "setParameter").mockImplementation(async (_name, value) => ({ success: true, resultCode: 0, message: "", value }));
      renderWithIntl(<FcWorkbenchPage spec={gripper} />);
      fireEvent.click(await screen.findByRole("button", { name: /^Advanced/ }));
      for (const [param, value] of Object.entries(params)) fireEvent.change(await input(param), { target: { value } });
      return write;
    }
    const RANGE = /Outside the documented range, 0\.25 s to 255 s/;

    it("says so under the field, and Save anyway writes it", async () => {
      const write = await edit({ GRIP_AUTOCLOSE: "0" });
      expect(row("GRIP_AUTOCLOSE")).toHaveTextContent(RANGE);
      expect(await input("GRIP_AUTOCLOSE")).toHaveAccessibleDescription(RANGE);
      await press("Save");
      const dialog = screen.getByRole("alertdialog");
      expect(dialog).toHaveTextContent(/: 0 s, documented range 0\.25 s to 255 s/);
      expect(write).not.toHaveBeenCalled();
      await press("Save anyway");
      expect(write.mock.calls).toEqual([["GRIP_AUTOCLOSE", 0]]);
    });

    it("is asked about by the shortcut too, and Go back keeps the edit", async () => {
      const write = await edit({ GRIP_AUTOCLOSE: "0" });
      let outcome: Promise<unknown> | undefined;
      await act(async () => { outcome = useFcPanelActionsStore.getState().saveToRam?.(); });
      await press("Go back");
      expect(await outcome).toMatchObject({ attempted: 1, ok: false });
      expect(write).not.toHaveBeenCalled();
      expect((await input("GRIP_AUTOCLOSE")).value).toBe("0");
    });

    it("is refused where the vehicle's type cannot hold it", async () => {
      const write = await edit({ GRIP_CAN_ID: "300" });
      expect(row("GRIP_CAN_ID")).toHaveTextContent("The flight controller takes -128 to 127.");
      await press("Save");
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(write).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Not saved: .*= 300: the flight controller takes -128 to 127/), "warning");
    });
  });

  it("shows and writes an older release's parameter in today's unit", async () => {
    const protocol = connect("ardupilot-copter");
    const { getAllParameters, getParameter } = protocol;
    const old = { name: "RTL_ALT", value: 1500, type: 9, index: 0, count: 1 };
    protocol.getAllParameters = async () =>
      [...(await getAllParameters.call(protocol)).filter((p) => p.name !== "RTL_ALT_M"), old];
    protocol.getParameter = async (name) => (name === "RTL_ALT" ? old : getParameter.call(protocol, name));
    const write = vi.spyOn(protocol, "setParameter").mockResolvedValue({ success: true, resultCode: 0, message: "" });
    renderWithIntl(<FcWorkbenchPage spec={{ id: "rtl", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", match: /^RTL_ALT_M$/ }] }} />);
    const field = await input("RTL_ALT_M");
    expect(field.value).toBe("15");
    fireEvent.change(field, { target: { value: "20" } });
    await press("Save");
    expect(write.mock.calls).toEqual([["RTL_ALT", 2000]]);
  });

  it("leaves out what the vehicle lacks, and says so when nothing is left", async () => {
    connect("ardupilot-copter");
    renderWithIntl(<FcWorkbenchPage spec={{ id: "none", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", match: /^SOAR_/ }] }} />);
    expect(await screen.findByText("This vehicle does not have these settings.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Parameters" })).toBeInTheDocument();
  });

  it("keeps Betaflight's stored hundredths behind volts", async () => {
    const protocol = connect("betaflight");
    const write = vi.spyOn(protocol, "setParameter");
    renderWithIntl(<FcWorkbenchPage spec={plain(powerPage)} />);
    fireEvent.change(await input("BF_BATT_WARNING_CELL"), { target: { value: "3.45" } });
    await press("Save");
    expect(write.mock.calls).toEqual([["BF_BATT_WARNING_CELL", 345]]);
  });
});

describe("numbered parameters as a table", () => {
  const outputs = { ...plain(outputsPage), tools: undefined };

  it("names a cell by its row and column, and its change the same way", async () => {
    connect("ardupilot-copter");
    renderWithIntl(<FcWorkbenchPage spec={outputs} />);
    fireEvent.change(await input("SERVO3_MIN"), { target: { value: "1050" } });
    expect(screen.getByLabelText("Output 3 Minimum")).toHaveValue(1050);
    await press("Review");
    expect(within(screen.getByRole("list", { name: "Review" })).getByText("Output 3 Minimum")).toBeInTheDocument();
  });

  it("does not save an output whose limits cross, and says which", async () => {
    const protocol = connect("ardupilot-copter");
    const write = vi.spyOn(protocol, "setParameter");
    renderWithIntl(<FcWorkbenchPage spec={outputs} />);
    fireEvent.change(await input("SERVO2_MIN"), { target: { value: "2100" } });
    // In the bar, and under the output it is about.
    expect(await screen.findAllByText(/Output 2: the minimum must be below the maximum/)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(await input("SERVO2_MIN"), { target: { value: "1000" } });
    expect(write).not.toHaveBeenCalled();
  });

  it("locks the frame while the vehicle may be armed", async () => {
    connect("ardupilot-copter");
    renderWithIntl(<FcWorkbenchPage spec={{ id: "t", title: "outputs", help: "outputsHelp", groups: [{ id: "g", title: "outputs", fields: [{ param: "FRAME_CLASS" }] }] }} />);
    const choice = () => row("FRAME_CLASS")?.querySelector("button[role=combobox]");
    await waitFor(() => expect(choice()).toBeEnabled());
    act(() => useDroneStore.setState({ connectionState: "connected", armState: "armed" }));
    expect(choice()).toBeDisabled();
  });
});

describe("a spec page over iNav settings", () => {
  async function openFailsafe(vehicleClass: "copter" | "plane" = "copter") {
    const protocol = new INavMockProtocol({ vehicleClass });
    await protocol.connect(null as never);
    selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() }, DRONE);
    const write = vi.spyOn(protocol.settings, "setSetting");
    const store = vi.spyOn(protocol, "commitParamsToFlash");
    renderWithIntl(<FcWorkbenchPage spec={plain(inavFailsafePage)} />);
    return { write, store };
  }

  it("writes only the setting that changed, in its stored unit, and stores it", async () => {
    const { write, store } = await openFailsafe();
    const field = await input("failsafe_min_distance");
    fireEvent.change(field, { target: { value: "25" } });
    expect(row("failsafe_min_distance")).toHaveTextContent("was 0 m");
    await press("Save");
    await waitFor(() => expect(store).toHaveBeenCalledTimes(1));
    expect(write.mock.calls).toEqual([["failsafe_min_distance", 2500]]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });

  it("gives a plane its landing attitude", async () => {
    await openFailsafe("plane");
    expect((await input("failsafe_fw_roll_angle")).value).toBe("-20");
  });

  it("gives a copter no plane settings, and typing a value back is no change", async () => {
    await openFailsafe();
    const field = await input("failsafe_delay");
    expect(field.value).toBe("0.5");
    expect(row("failsafe_fw_roll_angle")).toBeNull();
    fireEvent.change(field, { target: { value: "0.8" } });
    fireEvent.change(field, { target: { value: "0.5" } });
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(useDirtyPanelsStore.getState().panels.size).toBe(0);
  });
});
