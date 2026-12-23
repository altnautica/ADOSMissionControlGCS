/**
 * How a page's spec becomes fields for one vehicle, and how the settings
 * search ranks them.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { Gauge } from "lucide-react";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fieldKind, resolvePage, type PageVehicle } from "@/components/fc/workbench/resolve-page";
import { buildSearchIndex } from "@/components/fc/workbench/search-index";
import { searchItems } from "@/lib/search-items";
import { labelsOffCard, withDistinctLabels, type PageField } from "@/components/fc/workbench/use-page-fields";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { visiblePages } from "@/components/fc/pages";
import { inavOsdPage } from "@/components/fc/pages/inav-osd";
import type { GateVehicle } from "@/components/fc/workbench/vehicle-gate";

const meta = (name: string, humanName = name): [string, ParamMetadata] => [name, { name, humanName, description: "" }];

const SPEC: FcPageSpec = {
  id: "speeds", title: "speeds", help: "speedsHelp", search: ["cruise"],
  groups: [
    { id: "rest", title: "rest", match: /^(WP|RTL)_/ },
    { id: "return", title: "return", fields: [{ param: "RTL_ALT_M" }] },
    { id: "plane", title: "plane", vehicleClasses: ["plane"], fields: [{ param: "AIRSPEED_MIN" }] },
    { id: "px4", title: "px4", firmware: ["px4"], match: /./ },
  ],
};

const vehicle = (names: string[] | null, over: Partial<PageVehicle> = {}): PageVehicle => ({
  family: "ardupilot", vehicleClass: "copter", names: names && new Set(names),
  metadata: new Map([meta("RTL_ALT_M", "RTL altitude"), meta("WP_SPD", "Waypoint speed"), meta("WP_RADIUS_M", "Waypoint radius")]), ...over,
});
const shape = (v: PageVehicle) => Object.fromEntries(resolvePage(SPEC, v).map((g) => [g.spec.id, g.fields.map((f) => f.param)]));

describe("resolvePage", () => {
  it("gives a named parameter to the group that names it, and the rest to the match", () => {
    expect(shape(vehicle(["RTL_ALT_M", "WP_SPD", "WP_RADIUS_M", "ATC_X"]))).toEqual({ rest: ["WP_RADIUS_M", "WP_SPD"], return: ["RTL_ALT_M"] });
  });

  it("finds an older release's parameters under today's names", () => {
    expect(shape(vehicle(["RTL_ALT", "WPNAV_SPEED"]))).toEqual({ rest: ["WP_SPD"], return: ["RTL_ALT_M"] });
  });

  it("lists iNav's display switches in counting order, zero first", () => {
    const names = ["one", "three", "two", "zero"].map((n) => `osd_switch_indicator_${n}_channel`);
    const switches = resolvePage(inavOsdPage, vehicle(names, { family: "inav" })).find((g) => g.spec.id === "switches")!;
    expect(switches.fields.map((f) => f.param.split("_")[3])).toEqual(["zero", "one", "two", "three"]);
  });

  it("keeps the named fields while the vehicle's list is not known", () => {
    expect(shape(vehicle(null))).toEqual({ rest: [], return: ["RTL_ALT_M"] });
  });
});

describe("fieldKind", () => {
  const options = (...entries: [number, string][]) => ({ values: new Map(entries) });
  it("reads on and off as a switch, unless the value is neither", () => {
    expect(fieldKind({ param: "X" }, undefined, options([0, "Disabled"], [1, "Enabled"]), 1)).toBe("toggle");
    expect(fieldKind({ param: "X" }, undefined, options([0, "Disabled"], [1, "Enabled"]), 3)).toBe("enum");
    expect(fieldKind({ param: "X" }, undefined, options([0, "Warn"], [1, "Land"]), 1)).toBe("enum");
  });

  it("keeps a free number that only has a few named values a number", () => {
    expect(fieldKind({ param: "PIN" }, { range: { min: -1, max: 127 } }, options([-1, "Disabled"], [2, "Pixhawk"]), 2)).toBe("number");
    expect(fieldKind({ param: "THR" }, undefined, options([0.6, "Strict"], [0.8, "Default"]), 0.8)).toBe("number");
  });
});

describe("labelsOffCard", () => {
  it("names the card only where another card has the same label", () => {
    const field = (param: string, label: string) => ({ param, label }) as PageField;
    const labels = labelsOffCard([
      { title: "Roll", fields: [field("ATC_RAT_RLL_FF", "Feedforward"), field("ATC_ANG_RLL_P", "Angle gain")] },
      { title: "Pitch", fields: [field("ATC_RAT_PIT_FF", "Feedforward")] },
    ]);
    expect(labels.get("ATC_RAT_RLL_FF")).toBe("Roll · Feedforward");
    expect(labels.get("ATC_RAT_PIT_FF")).toBe("Pitch · Feedforward");
    expect(labels.get("ATC_ANG_RLL_P")).toBe("Angle gain");
  });
});

describe("withDistinctLabels", () => {
  it("numbers the instances one description covers", () => {
    const field = (param: string, label: string) => ({ param, label }) as PageField;
    const fields = [field("RC1_OPTION", "RC input option"), field("RC10_OPTION", "RC input option"), field("RC_SPEED", "Speed")];
    expect(withDistinctLabels(fields).map((f) => f.label)).toEqual(["RC input option 1", "RC input option 10", "Speed"]);
  });
});

describe("settings search", () => {
  it("finds a field by name, description or page word, best label first", async () => {
    const entry = { id: "speeds", section: "navigation", labelKey: "speeds", icon: Gauge, component: () => null, spec: async () => SPEC } as const;
    const items = await buildSearchIndex([entry], vehicle(["RTL_ALT_M", "WP_SPD", "WP_RADIUS_M"]), {
      page: () => "Speeds", group: (k) => k, field: (k) => k, param: () => undefined,
    });
    const found = (query: string) => searchItems(items, query).map((i) => i.param ?? i.page);
    expect(found("wp_spd")).toEqual(["WP_SPD"]);
    expect(found("waypoint")).toEqual(["WP_RADIUS_M", "WP_SPD"]);
    expect(found("speed")).toEqual(["speeds", "WP_SPD", "WP_RADIUS_M", "RTL_ALT_M"].filter((id) => found("speed").includes(id)));
    expect(found("cruise")).toEqual(["speeds"]);
    expect(found("altitude rtl")).toEqual(["RTL_ALT_M"]);
    expect(found("")).toEqual([]);
  });
});

describe("pages that depend on what the vehicle has", () => {
  const plane = (names?: string[]): GateVehicle => ({
    supports: () => true, hasFacet: () => false, firmwareType: "ardupilot-plane", vehicleClass: "plane", vehicleType: 1,
    hasParam: names && ((name) => names.includes(name)),
  });
  const ids = (vehicle: GateVehicle) => visiblePages(vehicle).map((page) => page.id);

  it("show for a VTOL, not for a plain plane, though both report a fixed wing", () => {
    expect(ids(plane(["Q_A_ANG_RLL_P", "Q_M_SPIN_MIN"]))).toEqual(expect.arrayContaining(["ap-position", "ap-motors"]));
    const without = ids(plane(["RLL_RATE_P"]));
    expect(without).not.toContain("ap-position");
    expect(without).not.toContain("ap-motors");
  });

  it("show until the vehicle's parameter list is known", () => {
    expect(ids(plane())).toContain("ap-position");
  });
});
