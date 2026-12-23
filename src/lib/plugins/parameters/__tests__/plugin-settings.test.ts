/**
 * Sections, conditions, drawings and presets out of a manifest: what is kept,
 * what is dropped, and that a fault in one part leaves the rest standing.
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";

import { checkSettings } from "../checks";
import { layoutSettings, parsePluginSettings } from "../plugin-settings";
import type { SettingsProblem } from "../problems";

function parse(contributes: unknown) {
  const problems: SettingsProblem[] = [];
  const settings = parsePluginSettings(contributes, (p) => problems.push(p));
  return { ...settings, problems, codes: problems.map((p) => p.code) };
}

const DISTANCE = { key: "distance_m", schema: { type: "number", minimum: 3, maximum: 30, default: 6 } };
const MODE = { key: "mode", schema: { type: "string", enum: ["follow", "orbit"], default: "follow" } };

describe("parsePluginSettings", () => {
  it("joins section parameters to the one list, where the flat declaration wins", () => {
    const { parameters, sections, codes } = parse({
      parameters: [DISTANCE],
      settings: [
        {
          id: "motion",
          title: "Motion",
          parameters: [{ key: "speed", schema: { type: "number" } }, { ...DISTANCE, schema: { type: "number", maximum: 5 } }],
        },
      ],
    });
    expect(parameters.map((p) => p.key)).toEqual(["distance_m", "speed"]);
    expect(parameters[0].schema.maximum).toBe(30);
    expect(parameters[1].ui?.group).toBe("motion");
    expect(sections).toEqual([{ id: "motion", title: "Motion" }]);
    expect(codes).toEqual(["duplicateKey"]);
  });

  it("reads every part of a section", () => {
    const { sections, problems } = parse({
      parameters: [DISTANCE, MODE],
      settings: [
        {
          id: "position",
          title: "settings.position.title",
          description: "settings.position.help",
          icon: "crosshair",
          order: 10,
          collapsed: true,
          visual: {
            kind: "orbit",
            bind: { mode: "mode", distance: "distance_m" },
            live: { distance: { topic: "follow.state", field: "range.metres" } },
          },
          presets: [{ id: "close", label: "Close", values: { distance_m: 4 } }],
        },
      ],
    });
    expect(problems).toEqual([]);
    expect(sections[0]).toEqual({
      id: "position",
      title: "settings.position.title",
      description: "settings.position.help",
      icon: "crosshair",
      order: 10,
      collapsed: true,
      visual: {
        kind: "orbit",
        bind: { mode: "mode", distance: "distance_m" },
        live: { distance: { topic: "follow.state", field: "range.metres" } },
      },
      presets: [{ id: "close", label: "Close", values: { distance_m: 4 } }],
    });
  });

  it("keeps the parameters when a drawing, a role or a bound key is unknown", () => {
    const { parameters, sections, problems } = parse({
      parameters: [DISTANCE],
      settings: [
        { id: "a", visual: { kind: "hologram", bind: { distance: "distance_m" } } },
        { id: "b", visual: { kind: "orbit", bind: { distance: "distance_m", colour: "distance_m", angle: "gone" } } },
      ],
    });
    expect(parameters).toHaveLength(1);
    expect(sections[0].visual).toBeUndefined();
    expect(sections[1].visual).toEqual({ kind: "orbit", bind: { distance: "distance_m" } });
    expect(problems).toEqual([
      { code: "visualKind", at: "a", detail: "hologram" },
      { code: "visualRole", at: "b", detail: "colour" },
      { code: "missingKey", at: "b", detail: "gone" },
    ]);
  });

  it("drops a condition it cannot read rather than guessing", () => {
    const { parameters, codes } = parse({
      parameters: [
        MODE,
        { ...DISTANCE, ui: { visible_if: { key: "mode", like: "orb*" }, enabled_if: { any: [{ key: "mode", in: ["follow"] }, { key: "gone", equals: 1 }] } } },
      ],
    });
    expect(parameters[1].ui).toEqual({});
    expect(codes).toEqual(["condition", "missingKey"]);
  });

  it("refuses a preset value the setting could not hold", () => {
    const { sections, problems } = parse({
      parameters: [DISTANCE],
      settings: [{ id: "a", presets: [{ id: "far", label: "Far", values: { distance_m: 900 } }] }],
    });
    expect(sections[0].presets).toBeUndefined();
    expect(problems).toEqual([{ code: "preset", at: "a", detail: "far.distance_m" }]);
  });

  it("caps a diagram at 64 shapes and copies only drawing fields", () => {
    const line = { shape: "line", x1: 0, y1: 0, x2: 9, y2: 9, tone: "url(#x)", onclick: "alert(1)", d: "<script>" };
    const { sections, codes } = parse({
      parameters: [DISTANCE],
      settings: [{ id: "a", visual: { kind: "diagram", shapes: [...Array(80).fill(line), { shape: "html" }] } }],
    });
    const visual = sections[0].visual;
    if (visual?.kind !== "diagram") throw new Error("no diagram");
    expect(visual.shapes).toHaveLength(64);
    expect(visual.shapes[0]).toEqual({ shape: "line", x1: 0, y1: 0, x2: 9, y2: 9 });
    expect(codes).toEqual(["shapeLimit"]);
  });
});

describe("layoutSettings", () => {
  it("orders sections and rows, and gives an undeclared group its own section", () => {
    const { parameters, sections } = parse({
      parameters: [
        { ...DISTANCE, ui: { group: "b", order: 20 } },
        { ...MODE, ui: { group: "b", order: 10 } },
        { key: "x", schema: { type: "boolean" }, ui: { group: "loose" } },
      ],
      settings: [{ id: "empty", order: 1 }, { id: "b", order: 5 }],
    });
    const panels = layoutSettings(parameters, sections);
    expect(panels.map((p) => p.id)).toEqual(["b", "loose"]);
    expect(panels[0].parameters.map((p) => p.key)).toEqual(["mode", "distance_m"]);
    expect(panels[1].title).toBe("loose");
  });
});

describe("checkSettings", () => {
  it("names a missing string, a loose group and a setting that cannot say what applies", () => {
    const { parameters, sections } = parse({
      parameters: [
        { ...DISTANCE, ui: { label: "settings.distance", group: "position" } },
        { key: "fov", schema: { type: "number", minimum: 30 }, ui: { label: "Field of view", group: "position" } },
        { key: "tilt", schema: { type: "number" }, ui: { group: "gone", unset: "Use what the camera reports" } },
      ],
      settings: [{ id: "position", title: "settings.position" }],
    });
    const problems: SettingsProblem[] = [];
    checkSettings({ parameters, sections }, { "settings.position": "Position" }, (p) => problems.push(p));
    expect(problems).toEqual([
      { code: "text", at: "settings.distance" },
      { code: "group", at: "gone" },
      { code: "noDefault", at: "fov" },
    ]);
  });
});
