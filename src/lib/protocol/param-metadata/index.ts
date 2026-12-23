/**
 * Parameter metadata provider — firmware-dispatched, local-first.
 *
 * `loadParamMetadata` returns a usable metadata Map for ANY firmware, keyed on
 * the full FirmwareType (never collapsed to an ArduPilot vehicle): the bundled
 * metadata (instant, offline), with the FC-served live overlay merged over it
 * for a live PX4 connection (exact to the connected vehicle, fetched
 * best-effort once per connection). Never throws.
 *
 * @module protocol/param-metadata/index
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "../types/protocol";
import type { FirmwareType } from "../types";
import type { VehicleClass } from "../types/enums";
import type { ArduPilotVehicle, ParamMetadata } from "./types";
import { loadBundled } from "./bundled";
import { mergeMetaMaps } from "./merge";
import { fetchPx4LiveParamMetadata } from "./px4-live-overlay";

export type {
  ParamMetadata,
  ParamValueType,
  ArduPilotVehicle,
  SerializedMeta,
  ParamSnapshot,
  ParamSnapshotProvenance,
} from "./types";

// ── Query ─────────────────────────────────────────────────────

export interface ParamMetadataQuery {
  /** The real dispatch key. */
  firmwareType: FirmwareType;
  vehicleClass?: VehicleClass | null;
  /** Live connection — enables the best-effort FC-served exact overlay. */
  protocol?: DroneProtocol | null;
}

// ── Vehicle mapping (retained for back-compat) ────────────────

export function firmwareTypeToVehicle(ft: FirmwareType): ArduPilotVehicle | null {
  switch (ft) {
    case "ardupilot-copter": return "ArduCopter";
    case "ardupilot-plane":  return "ArduPlane";
    case "ardupilot-rover":  return "Rover";
    case "ardupilot-sub":    return "ArduSub";
    default: return null;
  }
}

// ── Cache ─────────────────────────────────────────────────────

/** Betaflight's bundled metadata with the adapter's own parameters over it, kept while the bundled map is the same one. */
const withVirtual = new WeakMap<Map<string, ParamMetadata>, Map<string, ParamMetadata>>();

/** Bundled metadata with the vehicle's own over it, for one connection. Every
 *  configuration page asks, and the vehicle serves the file over a slow link. */
const liveCache = new WeakMap<DroneProtocol, Promise<Map<string, ParamMetadata>>>();

async function loadCoreParamMetadata({ firmwareType }: ParamMetadataQuery): Promise<Map<string, ParamMetadata>> {
  const base = await loadBundled(firmwareType);
  if (firmwareType !== "betaflight") return base;
  // MSP has no parameter names of its own; the adapter's are described here.
  const { BF_VIRTUAL_METADATA } = await import("./bf-virtual");
  let all = withVirtual.get(base);
  if (!all) {
    all = new Map([...base, ...BF_VIRTUAL_METADATA]);
    withVirtual.set(base, all);
  }
  return all;
}

// ── Public API ────────────────────────────────────────────────

/**
 * Load parameter metadata for a vehicle. Always resolves to a usable Map
 * (bundled floor at minimum). Never throws.
 *
 * When `q.protocol` is a live PX4 connection, the FC-served live overlay
 * (COMPONENT_METADATA -> general metadata -> parameter metadata, see
 * `px4-live-overlay.ts`) is layered on top as the highest-precedence tier.
 * It is exact to the connected vehicle (a custom board or firmware fork), so
 * it is kept per connection and never shared; an empty answer is asked for
 * again next time. The vehicle serves its overlay over a link that can take
 * a while, so `onBundled` hears the bundled metadata first.
 */
export async function loadParamMetadata(
  q: ParamMetadataQuery,
  onBundled?: (metadata: Map<string, ParamMetadata>) => void,
): Promise<Map<string, ParamMetadata>> {
  const core = await loadCoreParamMetadata(q);
  if (!q.protocol || q.firmwareType !== "px4") return core;
  onBundled?.(core);
  const protocol = q.protocol;
  let pending = liveCache.get(protocol);
  if (!pending) {
    pending = fetchPx4LiveParamMetadata(protocol).then((live) => {
      if (live.size > 0) return mergeMetaMaps(core, live);
      liveCache.delete(protocol);
      return core;
    });
    liveCache.set(protocol, pending);
  }
  return pending;
}
