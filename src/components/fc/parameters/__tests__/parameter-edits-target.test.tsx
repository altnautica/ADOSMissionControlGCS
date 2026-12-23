/**
 * @license GPL-3.0-only
 *
 * A write the grid started belongs to the drone it began on: what lands after a
 * switch neither shows in the new drone's grid nor asks to reboot it. And
 * leaving a decimal value as it is stages nothing.
 */

import { act, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IntlWrapper as wrapper } from "../../../../../tests/helpers/intl-wrapper";
import type { CommandResult, DroneProtocol, ParameterValue } from "@/lib/protocol/types";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { invalidateParamList } from "@/stores/param-list-cache";
import { useParamSafetyStore } from "@/stores/param-safety-store";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/protocol/param-metadata", () => ({
  loadParamMetadata: async () => new Map<string, ParamMetadata>([
    ["SERIAL1_BAUD", { name: "SERIAL1_BAUD", humanName: "", description: "", rebootRequired: true }],
  ]),
}));

import { useFcKeyboardShortcuts } from "@/hooks/use-fc-keyboard-shortcuts";
import { useParameterEdits } from "../use-parameter-edits";

function connected(id: string, value: number, setParameter: DroneProtocol["setParameter"]): [string, ManagedDrone] {
  const list: ParameterValue[] = [{ name: "SERIAL1_BAUD", value, type: 9, index: 0, count: 1 }];
  const protocol = {
    isConnected: true, storesParamsOnWrite: true, setParameter,
    onParameter: () => () => {},
    getAllParameters: async () => list,
  } as Partial<DroneProtocol> as DroneProtocol;
  useNodeRegistryStore.getState().attachFc(id, id);
  useNodeRegistryStore.getState().updateFcTelemetry(id, { armState: "disarmed" });
  const vehicleInfo = { firmwareType: "ardupilot-copter", vehicleClass: "copter", firmwareVersionString: "" };
  return [id, { id, name: id, protocol, vehicleInfo } as Partial<ManagedDrone> as ManagedDrone];
}

beforeEach(() => toast.mockClear());
afterEach(() => {
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  useNodeRegistryStore.getState().clear();
  useParamSafetyStore.getState().clear();
  useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
  invalidateParamList();
});

const ok = async (): Promise<CommandResult> => ({ success: true, resultCode: 0, message: "" });

describe("the parameter grid's edits", () => {
  it("lands a held write on its own drone only", async () => {
    const answer = Promise.withResolvers<CommandResult>();
    useDroneManager.setState({
      drones: new Map([connected("a", 57, () => answer.promise), connected("b", 115, ok)]),
      selectedDroneId: "a",
    });
    const { result } = renderHook(() => useParameterEdits(), { wrapper });
    await waitFor(() => expect(result.current.metadata.size).toBe(1));
    act(() => result.current.stage("SERIAL1_BAUD", 921));
    let done!: Promise<unknown>;
    await act(async () => { done = result.current.writeStaged(); });
    await act(async () => { useDroneManager.setState({ selectedDroneId: "b" }); });
    await waitFor(() => expect(result.current.fcParamMap.get("SERIAL1_BAUD")).toBe(115));
    await act(async () => {
      answer.resolve({ success: true, resultCode: 0, message: "", value: 921 });
      await done;
    });

    expect(result.current.fcParamMap.get("SERIAL1_BAUD")).toBe(115);
    expect(result.current.showRebootPrompt).toBe(false);
    expect([...useParamSafetyStore.getState().records.keys()]).toEqual(["a"]);
  });

  it("does not stage the value a decimal parameter already has", async () => {
    useDroneManager.setState({ drones: new Map([connected("a", Math.fround(0.15), ok)]), selectedDroneId: "a" });
    const { result } = renderHook(() => useParameterEdits(), { wrapper });
    await waitFor(() => expect(result.current.parameters).toHaveLength(1));
    act(() => result.current.stage("SERIAL1_BAUD", 0.15));
    expect(result.current.modified.size).toBe(0);
    act(() => result.current.stage("SERIAL1_BAUD", 0.16));
    expect(result.current.modified.size).toBe(1);
  });
});

describe("the refresh shortcut", () => {
  it("waits for the answer about unsaved edits", async () => {
    const refresh = vi.fn(async () => {});
    renderHook(() => useFcKeyboardShortcuts(undefined, refresh), { wrapper });
    act(() => useDirtyPanelsStore.getState().register("power", 1, { save: async () => ({ ok: true }), discard: () => {} }));
    fireEvent.keyDown(document, { key: "r", ctrlKey: true });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => useDirtyPanelsStore.getState().discardAndLeave());
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
