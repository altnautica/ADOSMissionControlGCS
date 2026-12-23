/**
 * @license GPL-3.0-only
 *
 * ArduPilot 4.7 replaced the list of checks to make with a list of checks to
 * skip. A vehicle on an older release shows its own list, with named checks and
 * its own explanation, never the newer one's.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { resolveParamBitmask } from "@/components/fc/shared/param-enum-fallbacks";
import { resolvePage } from "@/components/fc/workbench/resolve-page";
import { OLDER_RELEASE_PARAMS } from "@/lib/fc/older-release-params";
import type { ParamSnapshot } from "@/lib/protocol/param-metadata";
import { deserializeMetaMap } from "@/lib/protocol/param-metadata/types";
import { apArmingPage } from "../arming";

const metadata = (vehicle: string) => deserializeMetaMap((JSON.parse(
  gunzipSync(readFileSync(path.join(process.cwd(), `public/param-metadata/ardupilot-${vehicle}.json.gz`))).toString("utf8"),
) as ParamSnapshot).params);

/** The groups a copter with these parameters gets, with their help and fields. */
const shown = (...names: string[]) =>
  resolvePage(apArmingPage, { family: "ardupilot", vehicleClass: "copter", names: new Set(names), metadata: metadata("copter") })
    .filter((g) => g.fields.length > 0)
    .map((g) => [g.spec.help, ...g.fields.map((f) => f.param)]);

describe("arming checks", () => {
  it("shows the list the vehicle has, with that list's own explanation", () => {
    expect(shown("ARMING_CHECK")).toEqual([["armingCheckHelp", "ARMING_CHECK"]]);
    expect(shown("ARMING_SKIPCHK")).toEqual([["armingSkipHelp", "ARMING_SKIPCHK"]]);
  });

  it.each([["copter", "ardupilot-copter"], ["plane", "ardupilot-plane"]] as const)("names the bits of an older %s as the newer list does", (vehicle, firmware) => {
    const known = metadata(vehicle);
    const older = resolveParamBitmask("ARMING_CHECK", known, firmware);
    expect(older.get(0)).toBe("All");
    expect(older.has(9)).toBe(vehicle === "plane");
    for (const [bit, label] of known.get("ARMING_SKIPCHK")!.bitmask!) expect(older.get(bit)).toBe(label);
  });

  it("lists as older only what the current release no longer has", () => {
    for (const vehicle of ["copter", "plane", "rover", "sub"]) {
      const known = metadata(vehicle);
      expect(Object.keys(OLDER_RELEASE_PARAMS).filter((name) => known.has(name))).toEqual([]);
    }
  });
});
