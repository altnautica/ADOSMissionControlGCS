import { describe, expect, it } from "vitest";

import type { PluginParameter } from "../schema";
import { unitView, withUnit } from "../units";
import { manifestSentence, manifestWords, parameterLabel, parameterOptions, readableKey } from "../words";

describe("panel words", () => {
  it.each([
    ["settings.followMode", "Follow mode"],
    ["settings.reacquireMode", "Reacquire mode"],
    ["settings.title", "Settings"],
    ["camera_hfov_deg", "Camera hfov (°)"],
    ["orbit_radius_m", "Orbit radius (m)"],
    ["system", "System"],
  ])("reads %s as %s", (key, words) => {
    expect(readableKey(key)).toBe(words);
  });

  it("leaves the unit out of a label when the control shows one", () => {
    const param: PluginParameter = { key: "orbit_radius_m", schema: { type: "number" }, ui: { unit: "m" } };
    expect(parameterLabel(param, {})).toBe("Orbit radius");
  });

  it("prefers the plugin's words, and leaves plain text alone", () => {
    expect(manifestWords({ "a.b": "Words" }, "a.b")).toBe("Words");
    expect(manifestWords({}, "Follow distance (m)")).toBe("Follow distance (m)");
    expect(manifestWords({}, "constructor")).toBe("constructor");
  });

  it("makes no sentence out of a key", () => {
    expect(manifestSentence({}, "settings.gainHelp")).toBeNull();
    expect(manifestSentence({ "settings.gainHelp": "Finer detail." }, "settings.gainHelp")).toBe("Finer detail.");
    expect(manifestSentence({}, "Finer detail.")).toBe("Finer detail.");
  });

  it("words every choice: declared options first, then bare enum values", () => {
    const param: PluginParameter = {
      key: "mode",
      schema: { type: "string", enum: ["strict_hold", "smart", "FPV"] },
      ui: { options: [{ value: "smart", label: "mode.smart" }] },
    };
    expect(parameterOptions(param, { "mode.smart": "Search" }).map((o) => o.label)).toEqual(["Search", "Strict hold", "FPV"]);
  });
});

describe("unit views", () => {
  it("shows and reads metres in the operator's units", () => {
    const angle = unitView("rad", "metric");
    expect(withUnit(angle, angle.stored(15))).toBe("15°");
    const feet = unitView("m", "imperial");
    expect(withUnit(feet, 6)).toBe("19.7 ft");
    expect(feet.stored(32.8084)).toBeCloseTo(10, 4);
    expect(withUnit(unitView("m", "metric"), 6)).toBe("6 m");
  });

  it("leaves other units as the manifest has them", () => {
    expect(withUnit(unitView("deg", "imperial"), 180)).toBe("180°");
    expect(withUnit(unitView("s", "imperial"), 25)).toBe("25 s");
  });
});
