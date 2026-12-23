/**
 * The settings helpers against the example cases the plugin SDK runs too, so a
 * plugin's own tests and this host agree. Beside an ADOSExtensions checkout,
 * the two copies of the helpers and of the cases must be the same text.
 * @license GPL-3.0-only
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { defaultFor, type ParameterSchema } from "../schema";
import {
  evaluateCondition,
  invertScale,
  resolveScale,
  type DiagramNumber,
  type DiagramScale,
  type SettingCondition,
  type SettingValues,
} from "../settings";
import cases from "./fixtures/settings-cases.json";

describe("the shared settings cases", () => {
  it.each(cases.evaluateCondition)("condition: $name", ({ condition, values, expected }) => {
    expect(evaluateCondition(condition as SettingCondition, values as SettingValues)).toBe(expected);
  });

  it.each(cases.defaultFor)("default: $name", ({ schema, expected }) => {
    expect(defaultFor(schema as ParameterSchema) ?? null).toBe(expected);
  });

  it.each(cases.resolveScale)("scale: $name", ({ number, values, expected }) => {
    expect(resolveScale(number as DiagramNumber, values as SettingValues) ?? null).toBe(expected);
  });

  it.each(cases.invertScale)("inverse scale: $name", ({ scale, at, expected }) => {
    expect(invertScale(scale as unknown as DiagramScale, at)).toBeCloseTo(expected, 9);
  });
});

const HERE = path.resolve(process.cwd(), "src/lib/plugins/parameters");
const SDK = path.resolve(process.cwd(), "../ADOSExtensions/packages/plugin-sdk");

describe.skipIf(!fs.existsSync(path.join(SDK, "src/settings.ts")))("the copy in the plugin SDK", () => {
  it.each([
    ["settings.ts", "src/settings.ts"],
    ["__tests__/fixtures/settings-cases.json", "schema/settings-cases.json"],
  ])("%s is the same text", (mine, theirs) => {
    expect(fs.readFileSync(path.join(HERE, mine), "utf8")).toBe(fs.readFileSync(path.join(SDK, theirs), "utf8"));
  });
});
