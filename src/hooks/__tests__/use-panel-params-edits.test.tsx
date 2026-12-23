/**
 * @license GPL-3.0-only
 *
 * What a page marks as changed is what the vehicle does not hold, whatever
 * happened in between: a save, an undo, an edit typed while a save runs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IntlWrapper } from "../../../tests/helpers/intl-wrapper";

vi.mock("@/lib/param-cache-idb", () => ({
  cachePanelToIDB: () => Promise.resolve(),
  getCachedPanelFromIDB: () => Promise.resolve(null),
}));

import { selectTestProtocol } from "../../../tests/helpers/selected-drone";
import type { CommandResult } from "@/lib/protocol/types";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { usePanelParams } from "../use-panel-params";

const DRONE = "edits-drone";
const NAMES = ["X"];
const setParameter = vi.fn<(name: string, value: number) => Promise<CommandResult>>();
/** The value every read answers. */
let held = 1;

const ok = (value?: number): CommandResult => ({ success: true, resultCode: 0, message: "", value });

beforeEach(() => {
  held = 1;
  setParameter.mockReset().mockImplementation(async (_name, value) => ok(value));
  selectTestProtocol({
    isConnected: true, storesParamsOnWrite: true, setParameter,
    getParameter: async (name: string) => ({ name, value: held, type: 9, index: 0, count: 1 }),
  }, {}, DRONE);
  useNodeRegistryStore.getState().attachFc(DRONE, DRONE);
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
});
afterEach(() => {
  selectTestProtocol(null);
  usePanelCacheStore.getState().clear();
  useNodeRegistryStore.getState().clear();
  useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
});

async function open() {
  const { result } = renderHook(() => usePanelParams({ paramNames: NAMES, panelId: "edits" }), { wrapper: IntlWrapper });
  await act(async () => {});
  return {
    page: () => result.current,
    set: (value: number) => act(() => result.current.setLocalValue("X", value)),
    save: () => act(async () => { await result.current.saveAllToRam(); }),
  };
}

describe("edits of a parameter page", () => {
  it("keeps an edit typed while the save runs", async () => {
    const answer = Promise.withResolvers<CommandResult>();
    setParameter.mockReturnValueOnce(answer.promise);
    const { page, set } = await open();
    set(5);
    act(() => { void page().saveAllToRam(); });
    set(7);
    await act(async () => answer.resolve(ok(5)));
    expect(page().params.get("X")).toBe(7);
    expect(page().dirtyParams.has("X")).toBe(true);
    expect(page().loadedValue("X")).toBe(5);
  });

  it("marks what an undo after a save puts back as unsaved", async () => {
    const { page, set, save } = await open();
    set(2);
    await save();
    act(() => page().undo());
    expect(page().params.get("X")).toBe(1);
    expect(page().dirtyParams.has("X")).toBe(true);
  });

  it("shows the value the vehicle stored, not the one typed", async () => {
    setParameter.mockResolvedValueOnce(ok(4));
    const { page, set, save } = await open();
    set(3.7);
    await save();
    expect(page().params.get("X")).toBe(4);
    expect(page().dirtyParams.size).toBe(0);
  });

  it("shows a value the vehicle uses but could not store, and says so", async () => {
    setParameter.mockResolvedValueOnce({ success: false, resultCode: -1, message: "in use, not stored", value: 3 });
    const { page, set, save } = await open();
    set(3);
    await save();
    expect(page().loadedValue("X")).toBe(3);
    expect(page().dirtyParams.size).toBe(0);
    expect(page().error).toMatch(/in use, not stored/);
  });

  it("takes the shown digits of a float32 as the same value", async () => {
    held = Math.fround(0.15);
    const { page, set } = await open();
    set(0.2);
    set(0.15);
    expect(page().dirtyParams.size).toBe(0);
  });

  it("does not put back the value a read asked for before the save", async () => {
    const { page, set, save } = await open();
    const late = Promise.withResolvers<number>();
    selectTestProtocol({
      isConnected: true, storesParamsOnWrite: true, setParameter,
      getParameter: async (name: string) => ({ name, value: await late.promise, type: 9, index: 0, count: 1 }),
    }, {}, DRONE);
    act(() => { void page().refresh(); });
    set(2);
    await save();
    await act(async () => late.resolve(1));
    expect(page().params.get("X")).toBe(2);
    expect(page().dirtyParams.size).toBe(0);
  });

  it("can neither drop nor send again what a running save writes", async () => {
    const answer = Promise.withResolvers<CommandResult>();
    setParameter.mockReturnValueOnce(answer.promise);
    const { page, set } = await open();
    set(5);
    act(() => { void page().saveAllToRam(); });
    const leave = vi.fn();
    act(() => useDirtyPanelsStore.getState().requestLeave(leave));
    act(() => useDirtyPanelsStore.getState().discardAndLeave());
    act(() => page().revertAll());
    await act(() => useDirtyPanelsStore.getState().saveAndLeave());
    expect(leave).not.toHaveBeenCalled();
    expect(page().params.get("X")).toBe(5);
    expect(setParameter).toHaveBeenCalledTimes(1);

    // The save landed, so nothing is left to ask about.
    await act(async () => answer.resolve(ok(5)));
    expect(leave).toHaveBeenCalledTimes(1);
  });
});
