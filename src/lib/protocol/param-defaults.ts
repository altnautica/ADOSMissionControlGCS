/**
 * Default values of the connected vehicle's parameters.
 *
 * ArduPilot's published metadata carries no defaults, because they depend on
 * the board and frame, so they are read from the vehicle: `@PARAM/param.pck`
 * is a virtual file that packs every parameter, and `withdefaults=1` adds the
 * default beside each value that differs from it. Other firmwares publish
 * defaults in their metadata.
 *
 * Packed layout, little endian. Header: u16 magic, u16 parameters in this
 * file, u16 parameters on the vehicle. Then per parameter: u8 with the type in
 * the low nibble and flags in the high one, u8 with the length shared with the
 * previous name in the low nibble and the rest's length minus one in the high
 * one, the rest of the name, the value, and with flag bit 0 the default. Zero
 * bytes between parameters are padding.
 *
 * @module protocol/param-defaults
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "./types/protocol";
import type { FirmwareType } from "./types";
import type { ParamMetadata } from "./param-metadata";

export const PARAM_PACK_DEFAULTS_PATH = "@PARAM/param.pck?withdefaults=1";

export const PARAM_PACK_MAGIC = 0x671b;
export const PARAM_PACK_MAGIC_DEFAULTS = 0x671c;

const HEADER_BYTES = 6;
const FLAG_DEFAULT = 1;

/** AP_Param type code to its size and reader. */
const VALUE_TYPES: Record<number, { size: number; read: (dv: DataView, at: number) => number }> = {
  1: { size: 1, read: (dv, at) => dv.getInt8(at) },
  2: { size: 2, read: (dv, at) => dv.getInt16(at, true) },
  3: { size: 4, read: (dv, at) => dv.getInt32(at, true) },
  4: { size: 4, read: (dv, at) => dv.getFloat32(at, true) },
};

export interface PackedParam {
  value: number;
  defaultValue: number;
}

/**
 * Decode a packed parameter file that carries defaults. Null when the bytes
 * are not such a file, or do not hold every parameter it announces: a partial
 * set must not pass as the vehicle's defaults.
 */
export function parsePackedParams(bytes: Uint8Array): Map<string, PackedParam> | null {
  if (bytes.length < HEADER_BYTES) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint16(0, true) !== PARAM_PACK_MAGIC_DEFAULTS) return null;
  const total = dv.getUint16(4, true);

  const out = new Map<string, PackedParam>();
  let previous = "";
  let at = HEADER_BYTES;
  while (at < bytes.length) {
    if (bytes[at] === 0) {
      at += 1;
      continue;
    }
    if (at + 2 > bytes.length) return null;
    const type = VALUE_TYPES[bytes[at] & 0x0f];
    const hasDefault = ((bytes[at] >> 4) & FLAG_DEFAULT) !== 0;
    const shared = bytes[at + 1] & 0x0f;
    const rest = ((bytes[at + 1] >> 4) & 0x0f) + 1;
    const valueAt = at + 2 + rest;
    if (!type || shared > previous.length) return null;
    const next = valueAt + type.size * (hasDefault ? 2 : 1);
    if (next > bytes.length) return null;

    const name = previous.slice(0, shared) + String.fromCharCode(...bytes.subarray(at + 2, valueAt));
    const value = type.read(dv, valueAt);
    out.set(name, { value, defaultValue: hasDefault ? type.read(dv, valueAt + type.size) : value });
    previous = name;
    at = next;
  }
  return out.size === total ? out : null;
}

/** One read per connection: the defaults do not change while it is up. */
const vehicleDefaults = new WeakMap<DroneProtocol, ReadonlyMap<string, number>>();

async function readFromVehicle(protocol: DroneProtocol): Promise<ReadonlyMap<string, number> | null> {
  const known = vehicleDefaults.get(protocol);
  if (known) return known;
  if (!protocol.facets.ftp) return null;
  try {
    const packed = parsePackedParams(await protocol.facets.ftp.downloadFileViaFtp(PARAM_PACK_DEFAULTS_PATH));
    if (!packed) return null;
    const defaults = new Map([...packed].map(([name, p]) => [name, p.defaultValue]));
    vehicleDefaults.set(protocol, defaults);
    return defaults;
  } catch {
    // An older firmware or a link without FTP; the caller says so.
    return null;
  }
}

/**
 * The defaults for this vehicle by parameter name, or null when they are
 * unknown. Unknown is never reported as "at default".
 */
export async function loadParamDefaults(
  protocol: DroneProtocol,
  firmwareType: FirmwareType,
  metadata: ReadonlyMap<string, ParamMetadata>,
): Promise<ReadonlyMap<string, number> | null> {
  if (firmwareType.startsWith("ardupilot-")) return readFromVehicle(protocol);
  const defaults = new Map<string, number>();
  for (const [name, meta] of metadata) {
    if (meta.defaultValue !== undefined) defaults.set(name, meta.defaultValue);
  }
  return defaults.size > 0 ? defaults : null;
}

/** Whether a value differs from its default as the vehicle stores it, a 32-bit float. */
export function differsFromDefault(value: number, defaultValue: number): boolean {
  return Math.fround(value) !== Math.fround(defaultValue);
}
