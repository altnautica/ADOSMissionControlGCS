/**
 * @module fc/inav/inav-features
 * @description The bits of iNav's feature mask an operator can switch, in the
 * groups the page shows. Their names are `fcTables.inavFeature.*` by number.
 * @license GPL-3.0-only
 */

import type { FcVehicle } from "@/components/fc/workbench/page-spec";

export const INAV_FEATURE = { GEOZONE: 4, LED_STRIP: 16, OUTPUTS: 28, OSD: 29 } as const;

/** `features_e`; bits left out are unused, or on in every build. */
export const INAV_FEATURE_GROUPS = [
  { id: "power", bits: [1, 11, 0, 3] },
  { id: "devices", bits: [7, 10, 6, 15, INAV_FEATURE.LED_STRIP, INAV_FEATURE.OSD, 19, 24, 17, 21] },
  { id: "flight", bits: [INAV_FEATURE.OUTPUTS, 22, 12, 30, 31, 2, INAV_FEATURE.GEOZONE] },
] as const;

export type InavFeatureBit = (typeof INAV_FEATURE_GROUPS)[number]["bits"][number];

/** The first release with geozones; the bit stopped the motors before. */
const GEOZONES_SINCE = 8;

/** iNav's major release, from "INAV 9.1.0 (…)"; undefined when it did not say. */
function inavMajor(vehicle: FcVehicle): number | undefined {
  const found = /^INAV (\d+)\./.exec(vehicle?.firmwareVersionString ?? "");
  return found ? Number(found[1]) : undefined;
}

export const hasFeature = (vehicle: FcVehicle, bit: InavFeatureBit): boolean =>
  bit !== INAV_FEATURE.GEOZONE || (inavMajor(vehicle) ?? GEOZONES_SINCE) >= GEOZONES_SINCE;

export const isOn = (mask: number, bit: number) => ((mask >>> bit) & 1) === 1;
