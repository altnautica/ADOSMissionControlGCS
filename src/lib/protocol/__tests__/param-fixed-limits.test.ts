/**
 * @license GPL-3.0-only
 *
 * FLOW_ORIENT_YAW keeps its fixed limits on every MC write path: the shared
 * write call, the Parameters grid and write confirmation, and file import,
 * with or without the vehicle's metadata.
 */

import { describe, it, expect, vi } from "vitest";
import { writeParamToFc } from "@/lib/fc/param-write";
import { paramRangeWarning, paramRefusal, storedBits } from "../param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

const documented = { range: { min: -17999, max: 18000 } } as Partial<ParamMetadata> as ParamMetadata;

describe("FLOW_ORIENT_YAW fixed limits", () => {
  it.each([1, 4, 7, 4505, -17999, 18010, 36000, 90.5])("refuses %d", (v) => {
    for (const meta of [documented, undefined]) {
      expect(paramRefusal("FLOW_ORIENT_YAW", v, { meta })).toEqual({ kind: "invalid" });
    }
  });

  it.each([0, 10, 9000, -9000, 18000, -17990])("accepts %d", (v) => {
    expect(paramRefusal("FLOW_ORIENT_YAW", v, { meta: documented })).toBeNull();
    expect(paramRangeWarning("FLOW_ORIENT_YAW", v, { meta: documented })).toBeNull();
  });

  it("leaves other parameters to their documented range", () => {
    expect(paramRefusal("FLOW_FXSCALER", 4)).toBeNull();
  });

  it("the shared write call never sends a refused value", async () => {
    const setParameter = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
    const result = await writeParamToFc({ writer: { setParameter, storesParamsOnWrite: true }, name: "FLOW_ORIENT_YAW", value: 4, oldValue: 0, panelId: "parameters" });
    expect(result.success).toBe(false);
    expect(setParameter).not.toHaveBeenCalled();
  });
});

describe("what a vehicle can hold", () => {
  const INT8 = 2, INT16 = 4, UINT32 = 5, INT32 = 6, REAL32 = 9;

  it.each([
    [300, INT8, "bounds"], [-129, INT8, "bounds"], [3.7, INT8, "whole"], [40000, INT16, "bounds"],
    [-1, UINT32, "bounds"], [4294967296, UINT32, "bounds"], [2147483648, INT32, "bounds"], [NaN, REAL32, "invalid"],
  ])("refuses %d for type %i", (value, type, kind) => {
    expect(paramRefusal("X", value, { type })?.kind).toBe(kind);
  });

  it.each([[127, INT8], [-128, INT8], [4294967295, UINT32], [3.7, REAL32], [1e9, REAL32]])("takes %d for type %i", (value, type) => {
    expect(paramRefusal("X", value, { type })).toBeNull();
  });

  it("goes by the documented type while the vehicle's is not known", () => {
    const meta = { valueType: "int32" } as Partial<ParamMetadata> as ParamMetadata;
    expect(paramRefusal("X", 1.5, { meta })?.kind).toBe("whole");
    expect(paramRefusal("X", 1.5, { meta, type: REAL32 })).toBeNull();
  });

  it("stores the top bit of a signed type as the negative number it is", () => {
    expect(storedBits(0x80000001, { type: INT32 })).toBe(-2147483647);
    expect(storedBits(0x8000, { type: INT16 })).toBe(-32768);
    expect(storedBits(0x80000001, { type: UINT32 })).toBe(0x80000001);
    expect(storedBits(5, { type: INT32 })).toBe(5);
  });
});

describe("the documented range", () => {
  const meta = { range: { min: 0.25, max: 255 }, values: new Map([[0, "Disabled"]]) } as Partial<ParamMetadata> as ParamMetadata;

  it("is a warning on a vehicle that takes the value, and a refusal on a board that checks it", () => {
    expect(paramRangeWarning("X", 300, { meta })).toEqual({ min: 0.25, max: 255 });
    expect(paramRefusal("X", 300, { meta })).toBeNull();
    for (const firmware of ["betaflight", "inav"] as const) {
      expect(paramRangeWarning("X", 300, { meta, firmware })).toBeNull();
      expect(paramRefusal("X", 300, { meta, firmware })).toEqual({ kind: "bounds", min: 0.25, max: 255 });
    }
  });

  it("holds a documented option outside it, and the limit itself as a float32", () => {
    expect(paramRangeWarning("X", 0, { meta })).toBeNull();
    const tenth = { range: { min: 0, max: 0.1 } } as Partial<ParamMetadata> as ParamMetadata;
    expect(paramRangeWarning("X", Math.fround(0.1), { meta: tenth })).toBeNull();
  });
});
