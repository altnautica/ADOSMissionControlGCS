/**
 * @module fc/older-release-params
 * @description Parameters only older releases have, and that no current one
 * replaces with the same meaning. A page names them for the vehicles still on
 * such a release. The bundled metadata describes the newest release, so their
 * options are listed here.
 * @license GPL-3.0-only
 */

import type { FirmwareType } from "@/lib/protocol/types";

interface OlderReleaseParam {
  /** Last release that has it. */
  until: string;
  /** Bit names every vehicle of the family has. */
  bitmask?: ReadonlyMap<number, string>;
  /** Bits only one vehicle has. */
  vehicleBits?: Partial<Record<FirmwareType, ReadonlyMap<number, string>>>;
}

/**
 * `ARMING_CHECK` lists the checks to make, `ARMING_SKIPCHK` of the next release
 * the checks to skip, so one cannot be shown as the other.
 */
export const OLDER_RELEASE_PARAMS: Readonly<Record<string, OlderReleaseParam>> = {
  ARMING_CHECK: {
    until: "ArduPilot 4.6",
    bitmask: new Map([
      [0, "All"], [1, "Barometer"], [2, "Compass"], [3, "GPS lock"], [4, "INS"], [5, "Parameters"],
      [6, "RC Channels"], [7, "Board voltage"], [8, "Battery Level"], [10, "Logging Available"],
      [11, "Hardware safety switch"], [12, "GPS Configuration"], [13, "System"], [14, "Mission"],
      [15, "Rangefinder"], [16, "Camera"], [17, "AuxAuth"], [18, "VisualOdometry"], [19, "FFT"],
    ]),
    vehicleBits: { "ardupilot-plane": new Map([[9, "Airspeed"]]) },
  },
};

const merged = new Map<string, ReadonlyMap<number, string>>();

/** Bit names of a parameter only older releases have; undefined for any other. */
export function olderReleaseBitmask(name: string, firmwareType: FirmwareType | null | undefined): ReadonlyMap<number, string> | undefined {
  const param = firmwareType?.startsWith("ardupilot-") && Object.hasOwn(OLDER_RELEASE_PARAMS, name) ? OLDER_RELEASE_PARAMS[name] : undefined;
  const own = firmwareType && param?.vehicleBits?.[firmwareType];
  if (!param?.bitmask || !own) return param?.bitmask;
  const key = `${firmwareType}/${name}`;
  let bits = merged.get(key);
  if (!bits) {
    bits = new Map([...param.bitmask, ...own].sort(([a], [b]) => a - b));
    merged.set(key, bits);
  }
  return bits;
}
