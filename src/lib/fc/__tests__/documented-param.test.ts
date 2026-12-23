/**
 * @license GPL-3.0-only
 *
 * An older release's parameter keeps its documentation, in the unit that
 * release stores, so its range check and restart notice hold there too.
 */

import { describe, expect, it } from "vitest";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { documentedParam, metadataWithNames } from "../documented-param";

const metadata = new Map<string, ParamMetadata>([
  ["RTL_ALT_M", { name: "RTL_ALT_M", humanName: "RTL altitude", description: "", units: "m", range: { min: 0.3, max: 3000 }, increment: 0.01 }],
  ["GPS1_TYPE", { name: "GPS1_TYPE", humanName: "GPS type", description: "", rebootRequired: true }],
]);

describe("documentation of an older name", () => {
  it("is in the older unit", () => {
    expect(documentedParam(metadata, "RTL_ALT")).toMatchObject({ name: "RTL_ALT", units: "cm", range: { min: 30, max: 300000 }, increment: 1 });
  });
  it("keeps the restart notice", () => {
    expect(documentedParam(metadata, "GPS_TYPE")?.rebootRequired).toBe(true);
  });
  it("is added for listed names only, and copies nothing when none is old", () => {
    expect(metadataWithNames(metadata, ["RTL_ALT_M", "UNKNOWN"])).toBe(metadata);
    expect([...metadataWithNames(metadata, ["GPS_TYPE"]).keys()]).toEqual(["RTL_ALT_M", "GPS1_TYPE", "GPS_TYPE"]);
  });
});
