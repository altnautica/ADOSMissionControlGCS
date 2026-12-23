/**
 * What a parameter page may write: a cleared field stages nothing, a value
 * outside the documented range is refused by name and range, and a saved value
 * is still there when the page is opened again. Refresh asks the vehicle, not
 * the cache, and a saved parameter that needs a reboot is tracked from its
 * metadata.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

const metadata = new Map<string, ParamMetadata>([
  ["BATT_LOW_VOLT", { name: "BATT_LOW_VOLT", humanName: "Low battery voltage", description: "", range: { min: 1, max: 60 }, units: "V" }],
  ["BATT_MONITOR", { name: "BATT_MONITOR", humanName: "Battery monitor", description: "", rebootRequired: true }],
]);
vi.mock("@/hooks/use-param-metadata", () => ({ useParamMetadataMap: () => metadata }));
vi.mock("@/lib/param-cache-idb", () => ({
  cachePanelToIDB: () => Promise.resolve(),
  getCachedPanelFromIDB: () => Promise.resolve(null),
}));

import { ParamNumberInput } from "@/components/fc/shared/ParamNumberInput";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useDroneStore } from "@/stores/drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";

const NAMES = ["BATT_LOW_VOLT", "BATT_MONITOR"];
const DRONE = "power-drone";
const vehicle = new Map<string, number>();
const setParameter = vi.fn(async (name: string, value: number) => {
  vehicle.set(name, value);
  return { success: true, resultCode: 0, message: "" };
});
const getParameter = vi.fn(async (name: string, _opts?: { fresh?: boolean }) => (
  { name, value: vehicle.get(name)!, type: 9, index: 0, count: 2 }
));

function Page() {
  const panel = usePanelParams({ paramNames: NAMES, panelId: "power" });
  return (
    <>
      {NAMES.filter((name) => panel.params.has(name)).map((name) => (
        <ParamNumberInput key={name} aria-label={name} value={panel.params.get(name)} onStage={(v) => panel.setLocalValue(name, v)} />
      ))}
      <output data-testid="dirty">{[...panel.dirtyParams].join()}</output>
      <output data-testid="refused">{panel.lastSaveError()}</output>
      <button onClick={() => void panel.saveAllToRam()}>Save</button>
      <button onClick={() => void panel.refresh()}>Refresh</button>
    </>
  );
}

const field = (name: string) => screen.findByRole<HTMLInputElement>("spinbutton", { name });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

beforeEach(() => {
  vi.clearAllMocks();
  vehicle.clear();
  vehicle.set("BATT_LOW_VOLT", 10.5).set("BATT_MONITOR", 4);
  usePanelCacheStore.getState().clear();
  useParamSafetyStore.setState(useParamSafetyStore.getInitialState(), true);
  selectTestProtocol({ isConnected: true, getFirmwareHandler: () => null, getParameter, setParameter }, {}, DRONE);
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  useNodeRegistryStore.getState().attachFc(DRONE, DRONE);
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  useNodeRegistryStore.getState().clear();
});

describe("a parameter page", () => {
  it("stages nothing when a field is cleared", async () => {
    renderWithIntl(<Page />);
    const input = await field("BATT_LOW_VOLT");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByTestId("dirty")).toHaveTextContent("");
    fireEvent.blur(input);
    expect(input.value).toBe("10.5");
    await press("Save");
    expect(setParameter).not.toHaveBeenCalled();
  });

  it("drops the half-typed value when the field ends up empty", async () => {
    renderWithIntl(<Page />);
    const input = await field("BATT_LOW_VOLT");
    fireEvent.change(input, { target: { value: "1" } });
    expect(screen.getByTestId("dirty")).toHaveTextContent("BATT_LOW_VOLT");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByTestId("dirty")).toHaveTextContent("");
  });

  it("refuses an out-of-range save, naming the parameter and its range", async () => {
    renderWithIntl(<Page />);
    fireEvent.change(await field("BATT_LOW_VOLT"), { target: { value: "120" } });
    await press("Save");
    expect(setParameter).not.toHaveBeenCalled();
    expect(screen.getByTestId("refused")).toHaveTextContent("BATT_LOW_VOLT = 120 is outside 1 to 60 V");
  });

  it("reads past the cache on Refresh", async () => {
    renderWithIntl(<Page />);
    const input = await field("BATT_LOW_VOLT");
    vehicle.set("BATT_LOW_VOLT", 11.2);
    getParameter.mockClear();
    await press("Refresh");
    await waitFor(() => expect(input.value).toBe("11.2"));
    expect(getParameter.mock.calls.every(([, opts]) => opts?.fresh === true)).toBe(true);
  });

  it("still shows a saved value after leaving and returning, before any read answers", async () => {
    const { unmount } = renderWithIntl(<Page />);
    fireEvent.change(await field("BATT_LOW_VOLT"), { target: { value: "11" } });
    await press("Save");
    expect(vehicle.get("BATT_LOW_VOLT")).toBe(11);
    unmount();

    getParameter.mockImplementation(() => Promise.withResolvers<never>().promise);
    renderWithIntl(<Page />);
    expect((await field("BATT_LOW_VOLT")).value).toBe("11");
    expect(screen.getByTestId("dirty")).toHaveTextContent("");
  });

  it("tracks a reboot from the parameter's metadata", async () => {
    getParameter.mockImplementation(async (name) => ({ name, value: vehicle.get(name)!, type: 9, index: 0, count: 2 }));
    renderWithIntl(<Page />);
    fireEvent.change(await field("BATT_LOW_VOLT"), { target: { value: "11" } });
    await press("Save");
    expect(paramRecordsOf(useParamSafetyStore.getState(), DRONE).rebootRequired.size).toBe(0);
    fireEvent.change(await field("BATT_MONITOR"), { target: { value: "3" } });
    await press("Save");
    expect([...paramRecordsOf(useParamSafetyStore.getState(), DRONE).rebootRequired]).toEqual(["BATT_MONITOR"]);
  });
});
