import type { ParamMetadata } from "@/lib/protocol/param-metadata";

/**
 * Names treated as read-only when the metadata does not say. ArduPilot marks
 * its STAT_* counters ReadOnly in the parameter docs; the pattern covers a
 * grid opened before metadata loaded.
 */
const READ_ONLY_PATTERNS = [/^STAT_/, /^INS_\w+_ID$/, /^GND_\w+_ID$/];

/**
 * Parameters the docs mark ReadOnly that still accept a write. STAT_RESET
 * resets the flight statistics when set to 0 (AP_Stats), so the grid must
 * let the operator write it.
 */
const WRITABLE_DESPITE_READONLY: Record<string, true> = { STAT_RESET: true };

export function isReadOnly(name: string, meta: ParamMetadata | undefined): boolean {
  if (Object.hasOwn(WRITABLE_DESPITE_READONLY, name)) return false;
  if (meta?.readOnly) return true;
  return READ_ONLY_PATTERNS.some((p) => p.test(name));
}

/** A sensor's hardware identity, written by the vehicle itself when it is calibrated. */
export function isIdentityParam(name: string, meta: ParamMetadata | undefined): boolean {
  return /^(INS|COMPASS|GND|BARO|ARSPD)\d?_\w*(DEVID|DEV_ID|_ID)\w*$/.test(name)
    || /^CAL_(ACC|GYRO|MAG|BARO)\d_ID$/.test(name)
    || (meta?.calibration === true && /ID\d*$/.test(name));
}

/** Values worth a question before they are staged, whatever their range says. */
const RISKY_VALUES: { test: (name: string) => boolean; check: (value: number) => boolean; key: RiskyValueKey }[] = [
  { test: (n) => n === "BATT_CAPACITY", check: (v) => v < 0, key: "batteryCapacity" },
  { test: (n) => n === "MOT_SPIN_ARM", check: (v) => v === 0, key: "spinArmZero" },
  { test: (n) => n.startsWith("FS_") && n.endsWith("_TIMEOUT"), check: (v) => v < 0, key: "failsafeTimeout" },
  { test: (n) => n === "FENCE_ALT_MAX", check: (v) => v < 0, key: "fenceAltitude" },
  { test: (n) => n === "FENCE_RADIUS", check: (v) => v < 0, key: "fenceRadius" },
  { test: (n) => n === "BATT_LOW_VOLT", check: (v) => v < 0, key: "lowVoltage" },
  { test: (n) => n === "BATT_CRT_VOLT", check: (v) => v < 0, key: "criticalVoltage" },
];

/** `parameters.risky.*` key of what to ask about a value. */
export type RiskyValueKey =
  | "batteryCapacity" | "spinArmZero" | "failsafeTimeout" | "fenceAltitude" | "fenceRadius" | "lowVoltage" | "criticalVoltage";

export function riskyValue(name: string, value: number): RiskyValueKey | null {
  return RISKY_VALUES.find((rule) => rule.test(name) && rule.check(value))?.key ?? null;
}

/**
 * Filter the grid's rows by the words typed, all of which a param's haystack
 * from {@link buildSearchHaystack} (or its bare name when it has no metadata)
 * must hold, in any order and case.
 */
export function filterBySearch<P extends { name: string }>(
  params: P[],
  haystack: Map<string, string>,
  term: string,
): P[] {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  return params.filter((p) => {
    const text = haystack.get(p.name) ?? p.name.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Build a per-param lowercased search haystack (name + humanName + description
 * + all enum/bitmask labels), so the grid filter is a single `.includes` per
 * keystroke instead of re-walking every param's option Maps.
 */
export function buildSearchHaystack(
  meta: Map<string, ParamMetadata> | undefined,
  names: string[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of names) {
    const m = meta?.get(name);
    const parts = [name];
    if (m) {
      if (m.humanName) parts.push(m.humanName);
      if (m.description) parts.push(m.description);
      if (m.values) for (const l of m.values.values()) parts.push(l);
      if (m.bitmask) for (const l of m.bitmask.values()) parts.push(l);
    }
    out.set(name, parts.join(" ").toLowerCase());
  }
  return out;
}
