/**
 * @license GPL-3.0-only
 *
 * Whatever sends a parameter: the frame is not changed under a vehicle that may
 * be armed, a batch begun on a disarmed vehicle stops when that changes, and
 * what was written is recorded for the drone it went to, as it was stored.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandResult } from "@/lib/protocol/types";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { clearTargetArmState, setTargetArmState } from "../../../../tests/helpers/target-arm-state";
import { writeParamBatch, writeParams, writeParamToFc } from "../param-write";

const setParameter = vi.fn<(name: string, value: number) => Promise<CommandResult>>();
const writer = {
  isConnected: true,
  storesParamsOnWrite: false,
  setParameter,
  commitParamsToFlash: async () => ({ success: false, resultCode: -1, message: "" }),
};
const entry = (name: string, value: number) => ({ name, value, oldValue: 0 });

beforeEach(() => {
  setParameter.mockReset().mockImplementation(async (_name, value) => ({ success: true, resultCode: 0, message: "", value }));
  useParamSafetyStore.getState().clear();
  setTargetArmState("d1", "disarmed", writer);
});
afterEach(() => {
  vi.useRealTimers();
  clearTargetArmState();
});

describe("parameter writes", () => {
  it("refuses the frame while the vehicle may be armed, and nothing else", async () => {
    setTargetArmState("d1", "unknown", writer);
    const outcome = await writeParamBatch(writer, [entry("FRAME_CLASS", 2), entry("WPNAV_SPEED", 600)], "parameters");
    expect(setParameter.mock.calls).toEqual([["WPNAV_SPEED", 600]]);
    expect([...outcome.failed].map(([name, { message }]) => [name, message])).toEqual([["FRAME_CLASS", expect.stringMatching(/may be armed/)]]);
  });

  it("stops a batch when the vehicle arms part-way, naming what was not sent", async () => {
    setParameter.mockImplementationOnce(async (_name, value) => {
      useNodeRegistryStore.getState().updateFcTelemetry("d1", { armState: "armed" });
      return { success: true, resultCode: 0, message: "", value };
    });
    const outcome = await writeParamBatch(writer, [entry("A", 1), entry("B", 2), entry("C", 3)], "calibration");
    expect(setParameter).toHaveBeenCalledTimes(1);
    expect([...outcome.written.keys()]).toEqual(["A"]);
    expect(outcome.unsent).toEqual(["B", "C"]);
    expect(outcome.stopped).toBe("armed");
  });

  it("goes on writing when the operator agreed to an armed vehicle", async () => {
    setTargetArmState("d1", "armed", writer);
    const outcome = await writeParamBatch(writer, [entry("A", 1), entry("B", 2)], "parameters");
    expect(outcome.written.size).toBe(2);
  });

  it("records the stored value for the writer's own drone", async () => {
    setParameter.mockResolvedValueOnce({ success: true, resultCode: 0, message: "", value: 4 });
    const result = await writeParamToFc({ writer, name: "X", value: 3.7, oldValue: 1, panelId: "p", rebootRequired: true });
    expect(result.value).toBe(4);
    const { pendingWrites, rebootRequired } = paramRecordsOf(useParamSafetyStore.getState(), "d1");
    expect(pendingWrites.get("X")).toMatchObject({ oldValue: 1, newValue: 4 });
    expect([...rebootRequired]).toEqual(["X"]);
  });

  it("writes 24 values in 7 round trips, the first alone and four at once after it", async () => {
    vi.useFakeTimers();
    const started: number[] = [];
    setParameter.mockImplementation(async (_name, value) => {
      started.push(Date.now());
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { success: true, resultCode: 0, message: "", value };
    });
    const begin = Date.now();
    const run = writeParamBatch(writer, Array.from({ length: 24 }, (_, i) => entry(`P${i}`, 1)), "parameters");
    await vi.runAllTimersAsync();
    expect((await run).written.size).toBe(24);
    const inRound = Array.from({ length: 7 }, (_, round) => started.filter((at) => Math.floor((at - begin) / 100) === round).length);
    expect(inRound).toEqual([1, 4, 4, 4, 4, 4, 3]);
  });

  it("hands an MSP board the whole batch at once, and tells a value it kept from one it took", async () => {
    const setParameters = vi.fn(async (values: ReadonlyMap<string, number>) => new Map([...values].map(([name, value]): [string, CommandResult] =>
      [name, name === "B" ? { success: false, resultCode: -1, message: "kept", value: 5 } : { success: true, resultCode: 0, message: "OK", value }])));
    const board = { ...writer, facets: { msp: { setParameters } } };
    setTargetArmState("d1", "disarmed", board);
    const { written, failed } = await writeParams(board, [entry("A", 1), entry("B", 9)], { panelId: "p" });
    expect(setParameters).toHaveBeenCalledTimes(1);
    expect(setParameter).not.toHaveBeenCalled();
    expect([...written]).toEqual([["A", 1]]);
    expect(failed.get("B")?.value).toBe(5);
  });
});
