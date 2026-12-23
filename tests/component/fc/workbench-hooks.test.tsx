/**
 * What a configuration page works out, and how often: labels in one style, a
 * list read again when a setting brought more parameters, a save's outcome,
 * and work that is not repeated while nothing it is made from changed.
 *
 * @license GPL-3.0-only
 */

import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntlWrapper, renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../helpers/selected-drone";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/protocol/param-metadata", async (original) => ({ ...(await original<object>()), loadParamMetadata: async () => new Map() }));

import { readPanelParams } from "@/hooks/read-panel-params";

import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import { BfPidProfile } from "@/components/fc/workbench/ProfilePicker";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { resolvePage } from "@/components/fc/workbench/resolve-page";
import { useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { sentenceCase } from "@/components/fc/workbench/use-page-fields";
import { useSetupReadiness } from "@/components/fc/workbench/use-setup-readiness";
import { usePanelParams } from "@/hooks/use-panel-params";
import type { DroneProtocol, ParameterValue } from "@/lib/protocol/types";
import { useClockStore } from "@/stores/clock-store";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { invalidateParamList, refreshParamList, subscribeParamLists } from "@/stores/param-list-cache";
import { useParamSafetyStore } from "@/stores/param-safety-store";

const DRONE = "hooks-drone";
const info = { firmwareType: "ardupilot-copter", vehicleClass: "copter", vehicleType: 2, firmwareVersionString: "" } as const;
const OK = { success: true, resultCode: 0, message: "OK" };

/** A vehicle that holds `held`, and answers a write to FENCE_ENABLE by having more. */
function vehicle(held: Record<string, number>, over: Partial<DroneProtocol> = {}) {
  const list = (): ParameterValue[] => Object.entries(held).map(([name, value], index, all) => ({ name, value, type: 9, index, count: all.length }));
  const protocol = {
    isConnected: true, storesParamsOnWrite: true, facets: {},
    getVehicleInfo: () => info,
    getCapabilities: () => ({}),
    getFirmwareHandler: () => null,
    onParameter: () => () => {},
    getAllParameters: vi.fn(async () => list()),
    getParameter: vi.fn(async (name: string) => {
      const found = list().find((p) => p.name === name);
      if (!found) throw new Error("absent");
      return found;
    }),
    setParameter: vi.fn(async (name: string, value: number) => {
      held[name] = value;
      if (name === "FENCE_ENABLE" && value) held.FENCE_ALT_MAX ??= 100;
      return { ...OK, value };
    }),
    ...over,
  } as Partial<DroneProtocol> as DroneProtocol;
  selectTestProtocol(protocol, { vehicleInfo: info as never }, DRONE);
  return protocol;
}

beforeEach(() => {
  vi.clearAllMocks();
  useNodeRegistryStore.getState().attachFc(DRONE, DRONE);
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
});
afterEach(() => {
  selectTestProtocol(null);
  invalidateParamList();
  usePanelCacheStore.getState().clear();
  useNodeRegistryStore.getState().clear();
  useParamSafetyStore.setState(useParamSafetyStore.getInitialState(), true);
});

describe("sentenceCase", () => {
  it.each([
    ["Throttle Failsafe Enable", "Throttle failsafe enable"],
    ["RC Failsafe timeout", "RC failsafe timeout"],
    ["PX4 Motor Failure DShot", "PX4 motor failure DShot"],
    ["Rate Roll I Gain", "Rate roll I gain"],
    ["Position Kalman Filter Frequency (Hz)", "Position Kalman filter frequency (Hz)"],
    ["failsafe_off", "Failsafe_off"],
  ])("%s", (name, label) => expect(sentenceCase(name)).toBe(label));
});

describe("Refresh", () => {
  const page: FcPageSpec = { id: "fence", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", match: /^FENCE_/ }] };
  const refresh = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh" })); });
  const shown = (param: string) => document.querySelector(`[data-param="${param}"]`);

  it("downloads the list again after a switch that brings parameters, and only then", async () => {
    const protocol = vehicle({ FENCE_ENABLE: 0, FENCE_MARGIN: 2 });
    renderWithIntl(<FcWorkbenchPage spec={page} />);
    await waitFor(() => expect(shown("FENCE_ENABLE")).not.toBeNull());
    expect(shown("FENCE_ALT_MAX")).toBeNull();
    const downloads = () => vi.mocked(protocol.getAllParameters).mock.calls.length;
    const before = downloads();
    expect(before).toBe(1);

    await refresh();
    expect(downloads()).toBe(before);

    act(() => {
      const control = shown("FENCE_ENABLE")!.querySelector("[role=switch], input")!;
      if (control instanceof HTMLInputElement) fireEvent.change(control, { target: { value: "1" } });
      else fireEvent.click(control);
    });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    await waitFor(() => expect(useDirtyPanelsStore.getState().panels.size).toBe(0));
    await refresh();
    await waitFor(() => expect(shown("FENCE_ALT_MAX")).not.toBeNull());
    expect(downloads()).toBe(before + 1);
  });
});

describe("a page over a vehicle whose list is not known", () => {
  it("asks each name once, and an older name only for one that stayed silent", async () => {
    const asked: string[] = [];
    const held: Record<string, number> = { WP_SPD: 5, RTL_ALT: 1500 };
    const protocol = vehicle({}, {
      getParameter: async (name) => {
        asked.push(name);
        if (!(name in held)) throw new Error("no answer");
        return { name, value: held[name], type: 9, index: 0, count: 2 };
      },
    });
    const read = await readPanelParams(protocol, ["WP_SPD", "RTL_ALT_M", "FENCE_ALT_MAX"], {
      fresh: false, isStale: () => false, onBatch: () => {},
      olderNames: (name) => ({ WP_SPD: ["WPNAV_SPEED"], RTL_ALT_M: ["RTL_ALT"] })[name] ?? [],
    });
    expect(asked).toEqual(["WP_SPD", "RTL_ALT_M", "FENCE_ALT_MAX", "RTL_ALT"]);
    expect([...read!.loaded]).toEqual([["WP_SPD", 5], ["RTL_ALT", 1500]]);
    expect(read!.failed).toEqual(["FENCE_ALT_MAX"]);
  });
});

describe("a page whose documentation did not load", () => {
  it("says that nothing is checked against it", async () => {
    vehicle({ FENCE_MARGIN: 2 });
    renderWithIntl(<FcWorkbenchPage spec={{ id: "fence", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", fields: [{ param: "FENCE_MARGIN" }] }] }} />);
    expect(await screen.findByText(/nothing here is checked against them/)).toBeInTheDocument();
  });
});

describe("a field its page calls advanced", () => {
  it("is folded away until asked for, without metadata that says so", async () => {
    vehicle({ FENCE_MARGIN: 2, FENCE_RADIUS: 30 });
    const fields = [{ param: "FENCE_RADIUS" }, { param: "FENCE_MARGIN", advanced: true }];
    renderWithIntl(<FcWorkbenchPage spec={{ id: "fence", title: "power", help: "powerHelp", groups: [{ id: "g", title: "battery", fields }] }} />);
    const unfold = await screen.findByRole("button", { name: "Advanced (1)" });
    expect(document.querySelector('[data-param="FENCE_RADIUS"]')).not.toBeNull();
    expect(document.querySelector('[data-param="FENCE_MARGIN"]')).toBeNull();
    fireEvent.click(unfold);
    expect(document.querySelector('[data-param="FENCE_MARGIN"]')).not.toBeNull();
  });
});

describe("saving 20 values", () => {
  it("tells what is built on the list once, not once per value", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `SERVO${i + 1}_MIN`);
    await refreshParamList(DRONE, vehicle(Object.fromEntries(names.map((name) => [name, 1000]))));
    const { result } = renderHook(() => usePanelParams({ paramNames: names, panelId: "outputs" }), { wrapper: IntlWrapper });
    await waitFor(() => expect(result.current.hasLoaded).toBe(true));
    act(() => { for (const name of names) result.current.setLocalValue(name, 1100); });
    const rebuilt = vi.fn();
    const stop = subscribeParamLists(rebuilt);
    await act(async () => { await result.current.saveAllToRam(); });
    stop();
    expect(result.current.params.get("SERVO20_MIN")).toBe(1100);
    expect(rebuilt).toHaveBeenCalledTimes(1);
  });
});

describe("a page's parameters", () => {
  it("are sorted once per list, however many pages ask", () => {
    const names = new Set(Array.from({ length: 1400 }, (_, i) => `P${i}`));
    const metadata = new Map();
    const walks = vi.spyOn(names, "keys");
    const groups = [{ id: "g", title: "battery", match: /^P1/ }];
    for (let page = 0; page < 60; page++) {
      resolvePage({ id: String(page), title: "power", help: "powerHelp", groups } as FcPageSpec, { family: "ardupilot", vehicleClass: "copter", names, metadata } as never);
    }
    expect(walks).toHaveBeenCalledTimes(1);
  });
});

describe("useSetupReadiness", () => {
  it("draws nothing again in a second that changed nothing", () => {
    vehicle({ FRAME_CLASS: 1 });
    const params = new Map([["FRAME_CLASS", 1]]);
    const { result } = renderHook(() => useSetupReadiness(params), { wrapper: IntlWrapper });
    const first = result.current;
    expect(first.length).toBeGreaterThan(0);
    act(() => useClockStore.setState((s) => ({ now: s.now + 1000 })));
    expect(result.current).toBe(first);
  });
});

describe("a table page", () => {
  it("saves and refreshes by the shortcuts too", async () => {
    vehicle({}, { commitParamsToFlash: vi.fn(async () => OK) });
    const write = vi.fn(async () => {});
    const read = vi.fn(async () => 1);
    const count = (now: number, saved: number) => Number(now !== saved);
    const { result } = renderHook(() => useDraftPage({ id: "table", initial: 0, read, write, count }), { wrapper: IntlWrapper });
    await waitFor(() => expect(result.current.hasLoaded).toBe(true));
    act(() => result.current.setDraft(2));
    let outcome: unknown;
    await act(async () => { outcome = await useFcPanelActionsStore.getState().saveToRam?.(); });
    expect(outcome).toMatchObject({ attempted: 1, ok: true });
    expect(write).toHaveBeenCalledWith(expect.anything(), 2, 1);
  });
});

describe("the profile picker", () => {
  it("asks which profile is in use again after a save that was refused", async () => {
    let active = 0;
    vehicle({}, { facets: { msp: { getProfiles: async () => ({ pid: active, pidCount: 3, rate: 0, rateCount: 6 }) } } as never });
    renderWithIntl(<BfPidProfile reload={vi.fn()} />);
    expect(await screen.findByRole("combobox")).toHaveTextContent("1");
    active = 1;
    act(() => useParamSafetyStore.getState().noteSaveRefused());
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("2"));
  });
});
