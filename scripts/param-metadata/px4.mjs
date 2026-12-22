/**
 * Generate the bundled PX4 parameter metadata snapshot.
 *
 * Produces `public/param-metadata/px4.json.gz` from the PX4 parameter
 * definitions (parameters.json). Run on demand to refresh the floor:
 *   node scripts/param-metadata/px4.mjs
 *
 * @license GPL-3.0-only
 */

import { join } from "node:path";
import { PUBLIC_DIR, httpsGetJson, trimDescription, compact, writeSnapshot } from "./_shared.mjs";

// Pinned to stable PX4 releases that publish the board-agnostic definitions.
// The newest one describes a parameter; the older ones add what it dropped, so
// aircraft still on them keep their ranges and names.
const TAGS = ["v1.18.0", "v1.16.2"];
const urlOf = (tag) => `https://px4-travis.s3.amazonaws.com/Firmware/${tag}/_general/parameters.json`;

const TYPE_MAP = {
  int8: "int8", uint8: "uint8", int16: "int16", uint16: "uint16",
  int32: "int32", uint32: "uint32", float: "float",
};

function toMeta(p) {
  const range = p.min !== undefined && p.max !== undefined ? { min: p.min, max: p.max } : undefined;
  const values = Array.isArray(p.values)
    ? p.values.filter((v) => v.value !== undefined).map((v) => [v.value, String(v.description ?? "")])
    : undefined;
  const bitmask = Array.isArray(p.bitmask)
    ? p.bitmask.filter((b) => b.index !== undefined).map((b) => [b.index, String(b.description ?? "")])
    : undefined;
  return compact({
    name: p.name,
    humanName: p.shortDesc ?? "",
    description: trimDescription(p.longDesc ?? p.shortDesc ?? ""),
    range,
    units: p.units || undefined,
    values: values && values.length ? values : undefined,
    bitmask: bitmask && bitmask.length ? bitmask : undefined,
    increment: p.increment !== undefined ? p.increment : undefined,
    defaultValue: p.default !== undefined ? p.default : undefined,
    rebootRequired: p.rebootRequired === true ? true : undefined,
    volatile: p.volatile === true ? true : undefined,
    decimalPlaces: p.decimalPlaces !== undefined ? p.decimalPlaces : undefined,
    valueType: p.type ? TYPE_MAP[String(p.type).toLowerCase()] : undefined,
    category: p.category || undefined,
    group: p.group || undefined,
  });
}

const byName = new Map();
for (const tag of TAGS) {
  const { parameters = [] } = await httpsGetJson(urlOf(tag));
  for (const p of parameters) if (p?.name && !byName.has(p.name)) byName.set(p.name, toMeta(p));
}
const params = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));

const count = await writeSnapshot(
  join(PUBLIC_DIR, "px4.json.gz"),
  { firmware: "px4", version: TAGS.map((tag) => tag.replace(/^v/, "")).join(" + "), sourceUrl: urlOf(TAGS[0]), generatedAt: new Date().toISOString() },
  params,
  1000,
);
console.log(`px4: ${count} params`);
