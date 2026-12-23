/**
 * @license GPL-3.0-only
 *
 * A settings panel shows one drone's values. After a drone switch it must not
 * keep, or late-apply, values read from the previous drone: a Write would send
 * them to the new one.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import { MspErrorReply } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useArmedConfirmStore } from "@/stores/armed-confirm-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useSettingsParams } from "../use-settings-params";
import { IntlWrapper as wrapper } from "../../../tests/helpers/intl-wrapper";

interface Values {
  rate: number;
}

const INITIAL: Values = { rate: 0 };
const supported = () => true;
const write = async () => {};

function droneWith(id: string, protocol: DroneProtocol): [string, ManagedDrone] {
  return [id, { id, name: id, protocol } as Partial<ManagedDrone> as ManagedDrone];
}

function protocolFor(): DroneProtocol {
  return { isConnected: true } as Partial<DroneProtocol> as DroneProtocol;
}

afterEach(() => {
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  useNodeRegistryStore.getState().clear();
});

type Table = Record<string, number>;
const NOTHING: Table = {};
const changed = (now: Table, saved: Table) => Object.keys(now).filter((key) => now[key] !== saved[key]);
const merge = (now: Table, saved: Table, fresh: Table) =>
  ({ ...fresh, ...Object.fromEntries(changed(now, saved).map((key) => [key, now[key]])) });

/** A disarmed board that holds `board` and refuses to store `refuse`. */
async function openTable(board: Table, { refuse = "", armState = "disarmed" as "disarmed" | "unknown" } = {}) {
  const commitParamsToFlash = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
  const protocol = { isConnected: true, commitParamsToFlash } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({ drones: new Map([droneWith("A", protocol)]), selectedDroneId: "A" });
  useNodeRegistryStore.getState().attachFc("A", "A");
  useNodeRegistryStore.getState().updateFcTelemetry("A", { armState });
  const read = async () => ({ ...board });
  const store = async (_p: DroneProtocol, now: Table, saved: Table) => {
    for (const key of changed(now, saved)) {
      if (key === refuse) throw new Error(`${key} refused`);
      board[key] = key === "limited" ? Math.min(now[key], 10) : now[key];
    }
  };
  const hook = renderHook(({ readKey }) => useSettingsParams<Table>({
    panelId: "table", initial: NOTHING, read, readKey, write: store, supported, unsupportedMessage: "",
    countChanges: (now, saved) => changed(now, saved).length, changedNames: changed, merge,
  }), { wrapper, initialProps: { readKey: "" } });
  await waitFor(() => expect(hook.result.current.hasLoaded).toBe(true));
  return { ...hook, commitParamsToFlash };
}

describe("a page the board refuses to read", () => {
  it("is absent at once, while a lost answer is an error worth a retry", async () => {
    useDroneManager.setState({ drones: new Map([droneWith("A", protocolFor())]), selectedDroneId: "A" });
    const open = (read: () => Promise<Values>) => renderHook(() => useSettingsParams<Values>({
      panelId: "osd", initial: INITIAL, read, write, supported, unsupportedMessage: "", maxRetries: 2,
    }), { wrapper });
    const refused = vi.fn(async (): Promise<Values> => { throw new MspErrorReply(84); });
    const absent = open(refused);
    await waitFor(() => expect(absent.result.current.absent).toBe(true));
    expect(refused).toHaveBeenCalledTimes(1);
    absent.unmount();

    const silent = open(async () => { throw new Error("no answer"); });
    await waitFor(() => expect(silent.result.current.error).toBe("no answer"), { timeout: 5000 });
    expect(silent.result.current.absent).toBe(false);
  });
});

describe("useSettingsParams saving", () => {
  it("shows on Discard what a save that failed part-way left on the board", async () => {
    const { result } = await openTable({ a: 1, b: 1 }, { refuse: "b" });
    act(() => result.current.setValues({ a: 2, b: 2 }));
    await act(async () => { expect(await result.current.write()).toEqual({ ok: false, message: "b refused" }); });
    expect(result.current.error).toBe("b refused");
    expect(result.current.values).toEqual({ a: 2, b: 2 });
    act(() => result.current.discard());
    expect(result.current.values).toEqual({ a: 2, b: 1 });
  });

  it("stores once and then shows what the board kept", async () => {
    const { result, commitParamsToFlash } = await openTable({ limited: 1 });
    act(() => result.current.setValues({ limited: 50 }));
    await act(async () => { expect(await result.current.write()).toEqual({ ok: true }); });
    expect(commitParamsToFlash).toHaveBeenCalledTimes(1);
    expect(result.current.values).toEqual({ limited: 10 });
    expect(result.current.dirty).toBe(false);
  });

  it("asks by name before writing to a vehicle whose arm state is unknown", async () => {
    const board = { a: 1, b: 1 };
    const { result } = await openTable(board, { armState: "unknown" });
    act(() => result.current.setValues({ a: 2, b: 1 }));
    let saved!: Promise<{ ok: boolean }>;
    await act(async () => { saved = result.current.write(); });
    expect(useArmedConfirmStore.getState().context).toMatchObject({ paramNames: ["a"], armStateUnknown: true });
    await act(async () => useArmedConfirmStore.getState().cancel());
    expect((await saved).ok).toBe(false);
    expect(board.a).toBe(1);
  });

  it("keeps an edit when the page asks for more, and takes the rest from the board", async () => {
    const board: Table = { a: 1 };
    const { result, rerender } = await openTable(board);
    act(() => result.current.setValues({ a: 5 }));
    board.late = 3;
    rerender({ readKey: "late" });
    await waitFor(() => expect(result.current.values).toEqual({ a: 5, late: 3 }));
    expect(result.current.saved).toEqual({ a: 1, late: 3 });
  });
});

describe("useSettingsParams across a drone switch", () => {
  it("drops a read that settles after the switch and reads the new drone", async () => {
    const a = protocolFor();
    const b = protocolFor();
    useDroneManager.setState({
      drones: new Map([droneWith("A", a), droneWith("B", b)]),
      selectedDroneId: "A",
    });
    const { promise, resolve } = Promise.withResolvers<Values>();
    const read = (p: DroneProtocol) => (p === a ? promise : Promise.resolve({ rate: 2 }));

    const { result } = renderHook(() =>
      useSettingsParams<Values>({
        panelId: "rates",
        initial: INITIAL,
        read,
        write,
        supported,
        unsupportedMessage: "unsupported",
      }),
      { wrapper });

    // The page reads A when it opens; the operator switches before it answers.
    act(() => useDroneManager.setState({ selectedDroneId: "B" }));
    await act(async () => {
      resolve({ rate: 7 });
    });

    await waitFor(() => expect(result.current.hasLoaded).toBe(true));
    expect(result.current.values).toEqual({ rate: 2 });
    expect(result.current.dirty).toBe(false);
  });

  it("forgets unsaved edits made for the previous drone", () => {
    useDroneManager.setState({
      drones: new Map([droneWith("A", protocolFor()), droneWith("B", protocolFor())]),
      selectedDroneId: "A",
    });
    const { result } = renderHook(() =>
      useSettingsParams<Values>({
        panelId: "rates",
        initial: INITIAL,
        read: async () => ({ rate: 1 }),
        write,
        supported,
        unsupportedMessage: "unsupported",
      }),
      { wrapper });

    act(() => result.current.setValues({ rate: 9 }));
    expect(result.current.dirty).toBe(true);
    act(() => useDroneManager.setState({ selectedDroneId: "B" }));

    expect(result.current.values).toEqual(INITIAL);
    expect(result.current.dirty).toBe(false);
  });
});
