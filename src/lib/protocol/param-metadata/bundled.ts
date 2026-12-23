/**
 * Bundled parameter metadata — the instant, offline floor.
 *
 * Snapshots ship as same-origin static assets under `public/param-metadata/`
 * and are fetched lazily per connected firmware. Because they are local, the
 * bitmask/enum editor works with no network at all (the primary fix). A
 * missing/unparsable file degrades to an empty Map — never throws.
 *
 * @module protocol/param-metadata/bundled
 * @license GPL-3.0-only
 */

import { ungzip } from "pako";
import type { FirmwareType } from "../types";
import type { ParamMetadata, ParamSnapshot } from "./types";
import { deserializeMetaMap } from "./types";

const BASE_PATH = "/param-metadata";

/** Per-firmware bundled file basename. ArduPilot splits per vehicle. */
export function bundledKeyFor(ft: FirmwareType): string | null {
  switch (ft) {
    case "ardupilot-copter": return "ardupilot-copter";
    case "ardupilot-plane":  return "ardupilot-plane";
    case "ardupilot-rover":  return "ardupilot-rover";
    case "ardupilot-sub":    return "ardupilot-sub";
    case "px4":              return "px4";
    case "inav":             return "inav";
    case "betaflight":       return "betaflight";
    default:                 return null;
  }
}

/** One load per file, shared by everything that asks while it runs and after. A load that failed is tried again by the next. */
const loads = new Map<string, Promise<Map<string, ParamMetadata>>>();
const EMPTY = new Map<string, ParamMetadata>();

async function fetchSnapshot(file: string): Promise<Map<string, ParamMetadata>> {
  const res = await fetch(`${BASE_PATH}/${file}.json.gz`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const snap = JSON.parse(ungzip(buf, { to: "string" })) as ParamSnapshot;
  return deserializeMetaMap(snap.params ?? []);
}

/** Load a snapshot by its file name. Always resolves (empty on failure). */
export function loadSnapshot(file: string): Promise<Map<string, ParamMetadata>> {
  let load = loads.get(file);
  if (!load) {
    load = fetchSnapshot(file).catch(() => {
      loads.delete(file);
      return EMPTY;
    });
    loads.set(file, load);
  }
  return load;
}

/** Load the bundled snapshot for a firmware. Always resolves (empty on miss). */
export function loadBundled(ft: FirmwareType): Promise<Map<string, ParamMetadata>> {
  const key = bundledKeyFor(ft);
  return key ? loadSnapshot(key) : Promise.resolve(EMPTY);
}
