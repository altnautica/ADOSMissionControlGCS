/**
 * @module agent/config-schema
 * @description The node's config schema (`GET /api/config/schema`) flattened to
 * one leaf per dotted key: what kind of value it takes, its bounds and choices,
 * its default, whether it is a secret, and whether a change waits for a
 * restart. The agent declares each of these once, on its config model; every
 * settings surface reads them here instead of repeating them.
 * @license GPL-3.0-only
 */

type SchemaNode = Record<string, unknown>;

/** How a leaf is edited. */
export type ConfigKind =
  | { type: "bool" }
  /** `above` is a lower bound the value may not equal. An `optional` number may
   * be left empty, which unsets it. */
  | { type: "number"; integer: boolean; optional?: boolean; min?: number; max?: number; above?: number }
  | { type: "text" }
  | { type: "choice"; values: string[] }
  /** A list or an open object: shown, never edited here. */
  | { type: "opaque" };

export interface ConfigLeaf {
  key: string;
  kind: ConfigKind;
  default: unknown;
  title?: string;
  description?: string;
  /** The config read answers `***` for it, and the value is write-only. */
  secret: boolean;
  /** Null when a change applies by itself. Otherwise the services that read
   * the value only at start; empty when no single service does, so the node
   * itself has to restart. */
  restart: readonly string[] | null;
  /** Only the installer reads it: a change applies at the next install or
   * upgrade, and no restart applies it. */
  upgrade: boolean;
}

export type ConfigSchema = ReadonlyMap<string, ConfigLeaf>;

const MAX_DEPTH = 8;

function isNode(v: unknown): v is SchemaNode {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Follow local references, single-entry `allOf` wrappers and unions with null.
 * The hints on a node that refers to another are kept: they are about this use
 * of it. */
function resolve(root: SchemaNode, node: SchemaNode): SchemaNode {
  let current = node;
  for (let i = 0; i < 16; i++) {
    let next: unknown;
    if (typeof current.$ref === "string" && current.$ref.startsWith("#/")) {
      next = current.$ref.slice(2).split("/").reduce<unknown>((at, k) => (isNode(at) ? at[k] : undefined), root);
    } else if (Array.isArray(current.allOf) && current.allOf.length === 1) {
      next = current.allOf[0];
    } else {
      const branches = [current.anyOf, current.oneOf].find(Array.isArray) as unknown[] | undefined;
      next = branches?.find((b) => isNode(b) && b.type !== "null");
    }
    if (!isNode(next)) return current;
    const own = { ...current };
    for (const wrapper of ["$ref", "allOf", "anyOf", "oneOf"]) delete own[wrapper];
    current = { ...next, ...own };
  }
  return current;
}

const bound = (v: unknown) => (typeof v === "number" ? v : undefined);

function kindOf(node: SchemaNode, declared: SchemaNode): ConfigKind {
  if (Array.isArray(node.enum)) return { type: "choice", values: node.enum.filter((v) => v !== null).map(String) };
  switch (node.type) {
    case "boolean":
      return { type: "bool" };
    case "integer":
    case "number":
      return {
        type: "number",
        integer: node.type === "integer",
        optional: Array.isArray(declared.anyOf) && declared.anyOf.some((b) => isNode(b) && b.type === "null"),
        min: bound(node.minimum),
        max: bound(node.maximum),
        above: bound(node.exclusiveMinimum),
      };
    case "string":
      return { type: "text" };
    default:
      return { type: "opaque" };
  }
}

/** The restart a node asks for itself, else what the block above it asks. */
function restartOf(node: SchemaNode, inherited: readonly string[] | null): readonly string[] | null {
  if (node["x-reboot"] === false) return null;
  const units = node["x-restart"];
  if (Array.isArray(units)) return units.filter((u): u is string => typeof u === "string");
  return inherited ?? (node["x-reboot"] === true ? [] : null);
}

function walk(
  root: SchemaNode,
  props: SchemaNode,
  prefix: string,
  inherited: readonly string[] | null,
  out: Map<string, ConfigLeaf>,
  depth: number,
): void {
  for (const [name, raw] of Object.entries(props)) {
    if (!isNode(raw)) continue;
    const key = prefix ? `${prefix}.${name}` : name;
    const node = resolve(root, raw);
    const restart = restartOf(node, inherited);
    if (isNode(node.properties) && Object.keys(node.properties).length > 0 && depth < MAX_DEPTH) {
      walk(root, node.properties, key, restart, out, depth + 1);
      continue;
    }
    const text = (k: string) => (typeof node[k] === "string" ? node[k] : undefined);
    out.set(key, {
      key,
      kind: kindOf(node, raw),
      default: node.default,
      title: text("title"),
      description: text("description"),
      secret: node["x-secret"] === true,
      restart,
      upgrade: node["x-upgrade"] === true,
    });
  }
}

/** The leaves of a schema document, in the order the agent declares them. */
export function flattenConfigSchema(schema: unknown): ConfigSchema {
  const leaves = new Map<string, ConfigLeaf>();
  if (isNode(schema) && isNode(schema.properties)) walk(schema, schema.properties, "", null, leaves, 0);
  return leaves;
}

export type NumberProblem = "notWhole" | "notNumber" | "range";

/** Why `text` is not a value a number setting takes, or null when it is. With
 * no `kind` (the schema is not read) only a whole number is asked for: the node
 * checks the range itself. */
export function numberProblem(
  text: string,
  kind: Extract<ConfigKind, { type: "number" }> | null,
): NumberProblem | null {
  if (kind?.optional && text.trim() === "") return null;
  const integer = kind?.integer ?? true;
  if (!(integer ? /^-?\d+$/ : /^-?(\d+(\.\d*)?|\.\d+)$/).test(text.trim())) return integer ? "notWhole" : "notNumber";
  const n = Number(text);
  const low = (kind?.min !== undefined && n < kind.min) || (kind?.above !== undefined && n <= kind.above);
  return low || (kind?.max !== undefined && n > kind.max) ? "range" : null;
}
