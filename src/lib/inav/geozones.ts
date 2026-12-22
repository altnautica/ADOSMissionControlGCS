/**
 * @module lib/inav/geozones
 * @description iNav's geozones as the page edits them: each zone with its own
 * corners, or its centre and radius. The flight controller keeps the vertices
 * in one table, tied to their zone by number.
 * @license GPL-3.0-only
 */

import { INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import type { INavGeozone, INavGeozoneVertex } from "@/lib/protocol/types/inav";

export const GEOZONE_MAX = INAV_LIMITS.GEOZONES;
export const GEOZONE_TYPE = { EXCLUSIVE: 0, INCLUSIVE: 1 } as const;
export const GEOZONE_SHAPE = { CIRCULAR: 0, POLYGON: 1 } as const;
/** `fenceAction_e`. */
export const FENCE_ACTION = { NONE: 0, AVOID: 1, POS_HOLD: 2, RTH: 3 } as const;
/** A circle takes two vertex slots: its centre and its radius. */
const CIRCLE_SLOTS = 2;

export interface ZoneCorner {
  lat: number;
  lon: number;
}

export interface EditedZone extends Omit<INavGeozone, "vertexCount"> {
  /** Corners in order; a circle has its centre here. */
  corners: ZoneCorner[];
  /** Centimetres; circles only. */
  radius: number;
}

export function zonesFromFc(zones: readonly INavGeozone[], vertices: readonly INavGeozoneVertex[]): EditedZone[] {
  return zones.map(({ vertexCount: _count, ...zone }) => {
    const own = vertices.filter((v) => v.geozoneId === zone.number).sort((a, b) => a.vertexIdx - b.vertexIdx);
    return { ...zone, corners: own.map(({ lat, lon }) => ({ lat, lon })), radius: own[0]?.radius ?? 0 };
  });
}

export function zonesToFc(edited: readonly EditedZone[]): { zones: INavGeozone[]; vertices: INavGeozoneVertex[] } {
  return {
    zones: edited.map(({ corners, radius: _radius, ...zone }) => ({
      ...zone,
      vertexCount: zone.shape === GEOZONE_SHAPE.CIRCULAR ? CIRCLE_SLOTS : corners.length,
    })),
    vertices: edited.flatMap((zone) =>
      zone.corners.map(({ lat, lon }, vertexIdx) => ({
        geozoneId: zone.number, vertexIdx, lat, lon, ...(zone.shape === GEOZONE_SHAPE.CIRCULAR && { radius: zone.radius }),
      })),
    ),
  };
}

/** A zone in the lowest free slot, so its number stays inside the table. */
export function newZone(zones: readonly EditedZone[]): EditedZone {
  let number = 0;
  while (zones.some((z) => z.number === number)) number += 1;
  return {
    number, type: GEOZONE_TYPE.EXCLUSIVE, shape: GEOZONE_SHAPE.POLYGON, minAlt: 0, maxAlt: 12_000,
    isSeaLevelRef: false, fenceAction: FENCE_ACTION.AVOID, corners: [], radius: 0,
  };
}

/** What stops a zone from being a shape the firmware can use. */
export function zoneProblem(zone: EditedZone): "corners" | "circle" | "height" | null {
  if (zone.shape === GEOZONE_SHAPE.POLYGON && zone.corners.length < 3) return "corners";
  if (zone.shape === GEOZONE_SHAPE.CIRCULAR && (zone.corners.length !== 1 || zone.radius <= 0)) return "circle";
  // A top of 0 has no ceiling.
  return zone.maxAlt !== 0 && zone.maxAlt <= zone.minAlt ? "height" : null;
}
