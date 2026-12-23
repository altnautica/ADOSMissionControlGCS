/**
 * @module fc/workbench/resolve-page
 * @description Turns a page's spec into the groups and fields one vehicle
 * gets: groups for its firmware and class, named fields it has, and every
 * parameter a group's `match` finds on it. Names come out in their current
 * spelling, each once per page.
 * @license GPL-3.0-only
 */

import { currentParamName, resolveParamName, type ResolvedParam } from "@/lib/fc/param-renames";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { VehicleClass } from "@/lib/protocol/types";
import type { FcFieldKind, FcFieldSpec, FcGroupSpec, FcPageSpec } from "./page-spec";
import type { FirmwareFamily } from "./vehicle-gate";

export interface PageVehicle {
  family: FirmwareFamily;
  vehicleClass: VehicleClass | null;
  /** The parameters it has; null while the list is not known. */
  names: { has(name: string): boolean; keys(): Iterable<string> } | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
}

export interface PageGroup {
  spec: FcGroupSpec;
  fields: FcFieldSpec[];
}

/** The spelling this vehicle answers to, and its units per current unit. */
export function bindParam(param: string, has: { has(name: string): boolean } | null): ResolvedParam {
  return has ? resolveParamName(param, has) : { name: param, perCurrent: 1 };
}

const byNumber = new Intl.Collator("en", { numeric: true });

const sorted = new WeakMap<object, { metadata: ReadonlyMap<string, ParamMetadata>; params: readonly string[] }>();

/** Every parameter the vehicle has, by its current name and in order. Sorted once per list, not once per page. */
function presentParams(names: NonNullable<PageVehicle["names"]>, metadata: PageVehicle["metadata"]): readonly string[] {
  const known = sorted.get(names);
  if (known?.metadata === metadata) return known.params;
  // An older release's name shows under today's, when today's means the same here.
  const params = [...names.keys()].map((name) => (metadata.has(name) ? name : currentParamName(name))).sort(byNumber.compare);
  sorted.set(names, { metadata, params });
  return params;
}

export function resolvePage(spec: FcPageSpec, vehicle: PageVehicle): PageGroup[] {
  const { family, vehicleClass, names, metadata } = vehicle;
  const fits = (classes: readonly VehicleClass[] | undefined) =>
    !classes || (vehicleClass !== null && classes.includes(vehicleClass));
  const groups = spec.groups.filter((g) => (!g.firmware || g.firmware.includes(family)) && fits(g.vehicleClasses));

  const named = new Map(groups.map((g) => [g, (g.fields ?? []).filter((f) =>
    fits(f.vehicleClasses) && (!names || names.has(bindParam(f.param, names).name)))]));
  // A parameter a group names is that group's, wherever a `match` would find it.
  const taken = new Set([...named.values()].flatMap((fields) => fields.map((f) => f.param)));

  const present = names && groups.some((g) => g.match) ? presentParams(names, metadata) : [];

  return groups.map((group) => {
    const fields = named.get(group)!;
    if (!group.match) return { spec: group, fields };
    const matched: FcFieldSpec[] = [];
    for (const param of present) {
      if (taken.has(param) || param.search(group.match) < 0) continue;
      taken.add(param);
      matched.push(group.strip ? { param, short: param.replace(group.strip, "") } : { param });
    }
    return { spec: group, fields: [...fields, ...matched] };
  });
}

const OFF_LABEL = /^(disabled?|off|no|none|false)$/i;
const ON_LABEL = /^(enabled?|on|yes|true)$/i;

/** Two options, 0 and 1, that say off and on. */
function isSwitch(values: ReadonlyMap<number, string>): boolean {
  return values.size === 2 && OFF_LABEL.test(values.get(0) ?? "") && ON_LABEL.test(values.get(1) ?? "");
}

/**
 * How a field is edited. Metadata often names a few values of a free number
 * (common pins, suggested thresholds); such a parameter stays a number.
 */
export function fieldKind(
  spec: FcFieldSpec,
  meta: Pick<ParamMetadata, "range"> | undefined,
  options: { values?: ReadonlyMap<number, string>; bitmask?: ReadonlyMap<number, string> },
  value: number | undefined,
): FcFieldKind {
  const { values, bitmask } = options;
  const kind = spec.kind ?? (bitmask?.size ? "bitmask" : values?.size ? "enum" : "number");
  if (kind === "bitmask" && !bitmask?.size) return "number";
  if (kind === "slider" && !meta?.range) return "number";
  // Its own number is neither off nor any listed option, and still a switch.
  if (kind === "toggle" && spec.onValue !== undefined) return kind;
  if (kind !== "enum" && kind !== "toggle") return kind;
  if (values && isSwitch(values)) return value === undefined || value === 0 || value === 1 ? "toggle" : "enum";
  if (spec.kind) return values?.size || value === 0 || value === 1 ? spec.kind : "number";
  if (spec.valueLabels) return "enum";
  const codes = [...values!.keys()];
  if (codes.some((code) => !Number.isInteger(code))) return "number";
  const range = meta?.range;
  return range && range.max - range.min + 1 > values!.size * 2 ? "number" : "enum";
}
