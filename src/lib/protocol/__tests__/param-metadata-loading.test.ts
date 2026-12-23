/**
 * @license GPL-3.0-only
 *
 * The documentation of a firmware is a large file that many parts of a page ask
 * for at once: it is fetched and parsed once, copied once per release, and a
 * load that failed is tried again instead of leaving every check off.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { metadataForRelease } from "@/lib/fc/option-versions";
import type { ParamMetadata } from "../param-metadata";

const file = async (url: string) => new Response(readFileSync(path.join(process.cwd(), "public", url)));
const fetched = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  vi.resetModules();
  fetched.mockReset().mockImplementation(file);
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => vi.unstubAllGlobals());

describe("loadParamMetadata", () => {
  it("fetches and parses once for nine that ask together, and gives them one map", async () => {
    const { loadParamMetadata } = await import("../param-metadata");
    const maps = await Promise.all(Array.from({ length: 9 }, () => loadParamMetadata({ firmwareType: "px4" })));
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(new Set(maps).size).toBe(1);
    expect(maps[0].size).toBeGreaterThan(1000);
  });

  it("tries again after a load that failed", async () => {
    const { loadParamMetadata } = await import("../param-metadata");
    fetched.mockRejectedValueOnce(new Error("offline"));
    expect((await loadParamMetadata({ firmwareType: "inav" })).size).toBe(0);
    expect((await loadParamMetadata({ firmwareType: "inav" })).size).toBeGreaterThan(300);
  });
});

describe("metadataForRelease", () => {
  const all = new Map<string, ParamMetadata>([
    ["COM_PARACHUTE", { name: "COM_PARACHUTE", humanName: "", description: "", values: new Map([[0, "Disabled"], [1, "Warning"], [2, "Error"]]) }],
    ["COM_LOW_BAT_ACT", { name: "COM_LOW_BAT_ACT", humanName: "", description: "", values: new Map([[3, "Distance-aware return"], [5, "New"]]) }],
    ["COM_FLTMODE1", { name: "COM_FLTMODE1", humanName: "", description: "", values: new Map([[2, "Position"], [16, "Altitude Cruise"]]) }],
  ]);
  const on = (versionString: string) => metadataForRelease(all, { firmwareType: "px4", versionString });

  it("copies the map once per release, however many ask", () => {
    expect(on("1.16.2")).toBe(on("PX4 v1.16.0"));
    expect(on("1.18.0")).not.toBe(on("1.16.2"));
  });

  it("names an option by what the vehicle's own release does with it", () => {
    expect([...on("1.17.0").get("COM_PARACHUTE")!.values!]).toEqual([[0, "Disabled"], [1, "Required before arming"]]);
    expect(on("1.18.0").get("COM_PARACHUTE")!.values!.get(1)).toBe("Warning");
    expect([...on("1.16.2").get("COM_LOW_BAT_ACT")!.values!]).toEqual([[3, "Return at critical level, land at emergency level"]]);
    expect(on("1.18.1").get("COM_LOW_BAT_ACT")!.values!.get(3)).toBe("Distance-aware return");
  });

  it("offers the altitude cruise slot from the release that has it", () => {
    expect(on("1.16.2").get("COM_FLTMODE1")!.values!.has(16)).toBe(false);
    expect(on("1.17.0").get("COM_FLTMODE1")!.values!.has(16)).toBe(true);
  });
});
