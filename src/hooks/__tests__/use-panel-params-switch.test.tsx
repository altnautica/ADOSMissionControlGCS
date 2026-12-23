/**
 * @license GPL-3.0-only
 *
 * A parameter panel that outlives a drone switch reloads for the new drone.
 * The previous drone's load, still waiting on its flight controller, must not
 * land afterwards: its values would show (and save) as the new drone's.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IntlWrapper } from "../../../tests/helpers/intl-wrapper";

vi.mock("@/lib/param-cache-idb", () => ({
  cachePanelToIDB: () => Promise.resolve(),
  getCachedPanelFromIDB: () => Promise.resolve(null),
}));

import type { CommandResult, DroneProtocol, ParameterValue } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { usePanelParams } from "../use-panel-params";

const NAMES = ["ATC_RAT_RLL_P"];

function protocolAnswering(read: () => Promise<number>): DroneProtocol {
  return {
    isConnected: true,
    getParameter: async (name: string) =>
      ({ name, value: await read(), type: 9, index: 0, count: 1 }) as ParameterValue,
  } as Partial<DroneProtocol> as DroneProtocol;
}

function drone(id: string, protocol: DroneProtocol): [string, ManagedDrone] {
  return [id, { id, name: id, protocol } as Partial<ManagedDrone> as ManagedDrone];
}

afterEach(() => {
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  usePanelCacheStore.getState().clear();
  useNodeRegistryStore.getState().clear();
});

/** A disarmed drone whose writes wait for `answer`. */
function writable(id: string, answer: Promise<CommandResult>) {
  const setParameter = vi.fn((_name: string, _value: number) => answer);
  const protocol = { ...protocolAnswering(async () => 0.1), storesParamsOnWrite: true, setParameter } as DroneProtocol;
  useNodeRegistryStore.getState().attachFc(id, id);
  useNodeRegistryStore.getState().updateFcTelemetry(id, { armState: "disarmed" });
  return { entry: drone(id, protocol), setParameter };
}
const OK: CommandResult = { success: true, resultCode: 0, message: "" };
const PAIR = ["ATC_RAT_RLL_P", "ATC_RAT_PIT_P"];

describe("a save the selection moves away from", () => {
  async function saveTwoOnA() {
    const answer = Promise.withResolvers<CommandResult>();
    const a = writable("A", answer.promise);
    const b = writable("B", Promise.resolve(OK));
    useDroneManager.setState({ drones: new Map([a.entry, b.entry]), selectedDroneId: "A" });
    const { result } = renderHook(() => usePanelParams({ paramNames: PAIR, panelId: "pid-switch" }), { wrapper: IntlWrapper });
    await act(async () => {});
    act(() => {
      result.current.setLocalValue("ATC_RAT_RLL_P", 0.7);
      result.current.setLocalValue("ATC_RAT_PIT_P", 0.8);
    });
    let saved!: Promise<boolean>;
    await act(async () => { saved = result.current.saveAllToRam(); });
    return { a, b, answer, result, saved };
  }

  it("writes nothing to the new drone, says so, and leaves its page alone", async () => {
    const { a, b, answer, result, saved } = await saveTwoOnA();
    expect(a.setParameter).toHaveBeenCalledTimes(1);
    await act(async () => { useDroneManager.setState({ selectedDroneId: "B" }); });
    await act(async () => { answer.resolve(OK); });

    expect(await saved).toBe(false);
    expect(a.setParameter).toHaveBeenCalledTimes(1);
    expect(b.setParameter).not.toHaveBeenCalled();
    expect(result.current.lastSaveError()).toBe("Stopped: another drone was selected. 1 of 2 values were written.");
    expect(result.current.error).toBeNull();
    expect(result.current.params.get("ATC_RAT_RLL_P")).toBe(0.1);
    expect(result.current.dirtyParams.size).toBe(0);
  });

  it("stops at a new connection to the same drone, and names that", async () => {
    const { a, answer, result, saved } = await saveTwoOnA();
    const again = writable("A", Promise.resolve(OK));
    await act(async () => { useDroneManager.setState({ drones: new Map([again.entry]) }); });
    await act(async () => { answer.resolve(OK); });

    expect(await saved).toBe(false);
    expect(a.setParameter).toHaveBeenCalledTimes(1);
    expect(again.setParameter).not.toHaveBeenCalled();
    expect(result.current.error).toBe("Stopped: the connection changed. 1 of 2 values were written.");
  });

  it("stops when the vehicle arms part-way", async () => {
    const { a, answer, result, saved } = await saveTwoOnA();
    act(() => useNodeRegistryStore.getState().updateFcTelemetry("A", { armState: "armed" }));
    await act(async () => { answer.resolve(OK); });

    expect(await saved).toBe(false);
    expect(a.setParameter).toHaveBeenCalledTimes(1);
    expect([...result.current.dirtyParams]).toEqual(["ATC_RAT_PIT_P"]);
  });
});

describe("usePanelParams across a drone switch", () => {
  it("keeps the new drone's values when the previous drone's load lands late", async () => {
    const slowA = Promise.withResolvers<number>();
    useDroneManager.setState({
      drones: new Map([
        drone("A", protocolAnswering(() => slowA.promise)),
        drone("B", protocolAnswering(async () => 0.2)),
      ]),
      selectedDroneId: "A",
    });

    const { result } = renderHook(() =>
      usePanelParams({ paramNames: NAMES, panelId: "pid-switch" }), { wrapper: IntlWrapper });

    await act(async () => {
      useDroneManager.setState({ selectedDroneId: "B" });
    });
    expect(result.current.params.get("ATC_RAT_RLL_P")).toBe(0.2);

    await act(async () => {
      slowA.resolve(0.9);
    });

    expect(result.current.params.get("ATC_RAT_RLL_P")).toBe(0.2);
    expect(usePanelCacheStore.getState().getCachedPanel("pid-switch")?.params.get("ATC_RAT_RLL_P")).toBe(0.2);
  });

  it("does not carry an unsaved edit to the next drone", async () => {
    useDroneManager.setState({
      drones: new Map([drone("A", protocolAnswering(async () => 0.1)), drone("B", protocolAnswering(async () => 0.2))]),
      selectedDroneId: "A",
    });
    const { result } = renderHook(() => usePanelParams({ paramNames: NAMES, panelId: "pid-switch" }), { wrapper: IntlWrapper });
    await act(async () => {});
    act(() => result.current.setLocalValue("ATC_RAT_RLL_P", 0.7));
    expect(result.current.dirtyParams.size).toBe(1);

    await act(async () => { useDroneManager.setState({ selectedDroneId: "B" }); });

    expect(result.current.params.get("ATC_RAT_RLL_P")).toBe(0.2);
    expect(result.current.dirtyParams.size).toBe(0);
  });
});
