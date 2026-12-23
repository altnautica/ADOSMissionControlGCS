/**
 * Generate the bundled ArduPilot parameter metadata snapshots.
 *
 * Produces `public/param-metadata/ardupilot-{copter,plane,rover,sub}.json` from
 * the public ArduPilot parameter definitions. Run on demand to refresh the
 * floor:  `node scripts/param-metadata/ardupilot.mjs`
 *
 * @license GPL-3.0-only
 */

import { join } from "node:path";
import {
  PUBLIC_DIR, httpsGetBuffer, httpsGetJson, trimDescription, codeLabelEntries, compact, writeSnapshot,
} from "./_shared.mjs";
import { parsePdefXml } from "./_pdef-xml.mjs";

const BASE = "https://autotest.ardupilot.org/Parameters";
const VEHICLES = [
  { vehicle: "ArduCopter", stable: "Copter", file: "ardupilot-copter", min: 800 },
  { vehicle: "ArduPlane",  stable: "Plane",  file: "ardupilot-plane",  min: 800 },
  { vehicle: "Rover",      stable: "Rover",  file: "ardupilot-rover",  min: 600 },
  { vehicle: "ArduSub",    stable: "Sub",    file: "ardupilot-sub",    min: 600 },
];
/** The release most aircraft are on. What the newest definitions dropped since is kept from it. */
const STABLE = "stable-4.7.1";
/** Read only at start-up, though their documentation does not say so (Copter's FRAME_CLASS and FRAME_TYPE do). */
const NEEDS_RESTART = new Set(["Q_FRAME_CLASS", "Q_FRAME_TYPE"]);
/** Written by the vehicle only and refused from a ground station, though their documentation does not say so. */
const VEHICLE_WRITES = /^MNT\d_DEVID$/;

function toMeta(name, p) {
  const range = p.Range && p.Range.low !== undefined
    ? { min: parseFloat(p.Range.low), max: parseFloat(p.Range.high) }
    : undefined;
  const increment = p.Increment !== undefined ? parseFloat(p.Increment) : undefined;
  return compact({
    name,
    humanName: p.DisplayName ?? "",
    description: trimDescription(p.Description ?? ""),
    range: range && !Number.isNaN(range.min) && !Number.isNaN(range.max) ? range : undefined,
    units: p.Units || undefined,
    values: codeLabelEntries(p.Values),
    bitmask: codeLabelEntries(p.Bitmask, true),
    increment: increment !== undefined && !Number.isNaN(increment) ? increment : undefined,
    rebootRequired: p.RebootRequired === "True" || NEEDS_RESTART.has(name) ? true : undefined,
    readOnly: p.ReadOnly === "True" || VEHICLE_WRITES.test(name) ? true : undefined,
    volatile: p.Volatile === "True" ? true : undefined,
    calibration: p.Calibration === "True" ? true : undefined,
    advanced: p.User === "Advanced" ? true : (p.User === "Standard" ? false : undefined),
  });
}

/** The codes of `now`, and those only the stable release still names. */
function withDropped(now, stable) {
  const missing = now && stable?.filter(([code]) => !now.some(([known]) => known === code));
  return missing?.length ? [...now, ...missing].sort(([a], [b]) => a - b) : now;
}

/** Adds what an aircraft on the stable release has and the newest definitions no longer describe. */
function keepStable(byName, stable) {
  for (const old of stable) {
    const now = byName.get(old.name);
    if (!now) {
      byName.set(old.name, old);
      continue;
    }
    if (now.values) now.values = withDropped(now.values, old.values);
    if (now.bitmask) now.bitmask = withDropped(now.bitmask, old.bitmask);
    // Up to 4.7 a system id is one byte: a larger one wraps to another vehicle's.
    if (/SYSID/.test(old.name) && old.range) now.range = old.range;
  }
}

async function generate({ vehicle, stable, file, min }) {
  const url = `${BASE}/${vehicle}/apm.pdef.json`;
  const j = await httpsGetJson(url);
  const byName = new Map();
  for (const group of Object.keys(j)) {
    const grp = j[group];
    if (!grp || typeof grp !== "object") continue;
    for (const name of Object.keys(grp)) {
      const p = grp[name];
      if (!p || typeof p !== "object" || (!p.Description && !p.DisplayName)) continue;
      // Dedup by name; prefer the entry that carries enum/bitmask labels.
      const prev = byName.get(name);
      const meta = toMeta(name, p);
      if (!prev || (!prev.values && !prev.bitmask && (meta.values || meta.bitmask))) {
        byName.set(name, meta);
      }
    }
  }
  keepStable(byName, parsePdefXml((await httpsGetBuffer(`${BASE}/versioned/${stable}/${STABLE}/apm.pdef.xml`)).toString("utf8")));
  const params = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  const count = await writeSnapshot(
    join(PUBLIC_DIR, `${file}.json.gz`),
    { firmware: file, version: `latest + ${STABLE.replace("stable-", "")}`, sourceUrl: url, generatedAt: new Date().toISOString() },
    params,
    min,
  );
  console.log(`${file}: ${count} params`);
}

for (const v of VEHICLES) {
  await generate(v);
}
