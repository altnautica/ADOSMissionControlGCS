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
import { writeParamBatch, writeParamToFc } from "../param-write";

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
afterEach(clearTargetArmState);

describe("parameter writes", () => {
  it("refuses the frame while the vehicle may be armed, and nothing else", async () => {
    setTargetArmState("d1", "unknown", writer);
    const outcome = await writeParamBatch(writer, [entry("FRAME_CLASS", 2), entry("WPNAV_SPEED", 600)], "parameters");
    expect(setParameter.mock.calls).toEqual([["WPNAV_SPEED", 600]]);
    expect(outcome.failures).toEqual([expect.stringMatching(/^FRAME_CLASS: .*may be armed/)]);
  });

  it("stops a batch when the vehicle arms part-way, naming what was not sent", async () => {
    setParameter.mockImplementationOnce(async (_name, value) => {
      useNodeRegistryStore.getState().updateFcTelemetry("d1", { armState: "armed" });
      return { success: true, resultCode: 0, message: "", value };
    });
    const outcome = await writeParamBatch(writer, [entry("A", 1), entry("B", 2), entry("C", 3)], "calibration");
    expect(setParameter).toHaveBeenCalledTimes(1);
    expect([...outcome.written.keys()]).toEqual(["A"]);
    expect(outcome.failures.map((f) => f.split(":")[0])).toEqual(["B", "C"]);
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
});
