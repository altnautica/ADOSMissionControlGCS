/**
 * @module fc/documented-param
 * @description The documentation of a parameter by the name one vehicle uses.
 * The bundled metadata describes the newest release; a parameter an older one
 * reports under its previous name has the same meaning, often in another unit,
 * so its range and step are given in the unit that vehicle stores.
 * @license GPL-3.0-only
 */

import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { currentParam } from "./param-renames";

/** What a hundredth of a unit is called; for any other step between releases no unit is claimed. */
const CENTI: Readonly<Record<string, string>> = {
  m: "cm", "m/s": "cm/s", "m/s/s": "cm/s/s", "m/s/s/s": "cm/s/s/s", deg: "cdeg", "deg/s": "cdeg/s", "deg/s/s": "cdeg/s/s",
};

const previousNames = new WeakMap<ReadonlyMap<string, ParamMetadata>, Map<string, ParamMetadata>>();

/** The metadata of `name`, also when it is a parameter's name on an older release. */
export function documentedParam(metadata: ReadonlyMap<string, ParamMetadata>, name: string): ParamMetadata | undefined {
  const own = metadata.get(name);
  if (own) return own;
  const { name: current, perCurrent } = currentParam(name);
  const meta = current === name ? undefined : metadata.get(current);
  if (!meta) return undefined;
  const made = previousNames.get(metadata) ?? new Map<string, ParamMetadata>();
  previousNames.set(metadata, made);
  let previous = made.get(name);
  if (!previous) {
    const scaled = (value: number) => Number((value * perCurrent).toPrecision(9));
    previous = perCurrent === 1 ? { ...meta, name } : {
      ...meta,
      name,
      units: perCurrent === 100 && meta.units ? CENTI[meta.units] : undefined,
      range: meta.range && { min: scaled(meta.range.min), max: scaled(meta.range.max) },
      increment: meta.increment && scaled(meta.increment),
      defaultValue: meta.defaultValue === undefined ? undefined : scaled(meta.defaultValue),
      values: meta.values && new Map([...meta.values].map(([code, label]) => [scaled(code), label])),
    };
    made.set(name, previous);
  }
  return previous;
}

/** `metadata` with an entry for every listed name an older release uses; the same map when there is none. */
export function metadataWithNames(metadata: Map<string, ParamMetadata>, names: Iterable<string>): Map<string, ParamMetadata> {
  const found: [string, ParamMetadata][] = [];
  for (const name of names) {
    const meta = metadata.has(name) ? undefined : documentedParam(metadata, name);
    if (meta) found.push([name, meta]);
  }
  return found.length > 0 ? new Map([...metadata, ...found]) : metadata;
}
