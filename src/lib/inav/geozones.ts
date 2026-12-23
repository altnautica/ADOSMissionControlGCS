/**
 * @module lib/inav/geozones
 * @description iNav's geozones as the page edits them: each zone with its own
 * corners, or its centre and radius. The flight controller keeps the vertices
 * in one table, tied to their zone by number. The firmware works its detours
 * out from borders that run counter-clockwise and never cross, and checks
 * neither, so both are seen to here.
 * @license GPL-3.0-only
 */

import { INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import type { INavGeozone, INavGeozoneVertex } from "@/lib/protocol/types/inav";

export const GEOZONE_MAX = INAV_LIMITS.GEOZONES;
/** Vertex slots all zones share. */
export const GEOZONE_VERTICES_MAX = INAV_LIMITS.GEOZONE_VERTICES;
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

/** A corner in the wire's own units, east and north of the zone's first one. */
interface Point {
  x: number;
  y: number;
}

/** Relative to the first corner, so a zone across the 180th meridian stays in one piece. */
function outline(corners: readonly ZoneCorner[]): Point[] {
  const [first] = corners;
  return corners.map(({ lat, lon }) => {
    const east = ((lon - first.lon + 540) % 360) - 180;
    return { x: Math.round(east * 1e7), y: Math.round((lat - first.lat) * 1e7) };
  });
}

/** Twice the area of the triangle a, b, c: above 0 when it turns left, 0 on one line. */
function turn(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** For three points on one line: whether p lies between a and b. */
function between(a: Point, b: Point, p: Point): boolean {
  return Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
}

/** Whether the lines a-b and c-d share a point. */
function meet(a: Point, b: Point, c: Point, d: Point): boolean {
  const [cOff, dOff, aOff, bOff] = [turn(a, b, c), turn(a, b, d), turn(c, d, a), turn(c, d, b)];
  if (((cOff > 0 && dOff < 0) || (cOff < 0 && dOff > 0)) && ((aOff > 0 && bOff < 0) || (aOff < 0 && bOff > 0))) return true;
  return (cOff === 0 && between(a, b, c)) || (dOff === 0 && between(a, b, d)) || (aOff === 0 && between(c, d, a)) || (bOff === 0 && between(c, d, b));
}

/** Whether a polygon's border touches or crosses itself, or runs back over itself. */
function crossesItself(corners: readonly ZoneCorner[]): boolean {
  const at = outline(corners);
  const n = at.length;
  for (let i = 0; i < n; i++) {
    const [a, b, next] = [at[i], at[(i + 1) % n], at[(i + 2) % n]];
    // Neighbours always share a corner; they overlap only when one folds back over the other.
    if (turn(a, b, next) === 0 && (b.x - a.x) * (next.x - b.x) + (b.y - a.y) * (next.y - b.y) <= 0) return true;
    for (let j = i + 2; j < n; j++) {
      if ((j + 1) % n !== i && meet(a, b, at[j], at[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** The zone with its corners counter-clockwise as seen on the map. */
function counterClockwise(zone: EditedZone): EditedZone {
  if (zone.shape !== GEOZONE_SHAPE.POLYGON || zone.corners.length === 0) return zone;
  const at = outline(zone.corners);
  const area = at.reduce((sum, p, i) => sum + turn(at[0], p, at[(i + 1) % at.length]), 0);
  return area < 0 ? { ...zone, corners: zone.corners.toReversed() } : zone;
}

function vertexSlots({ shape, corners }: EditedZone): number {
  return shape === GEOZONE_SHAPE.CIRCULAR ? CIRCLE_SLOTS : corners.length;
}

/** Vertex slots the zones take together. */
export function verticesUsed(zones: readonly EditedZone[]): number {
  return zones.reduce((sum, zone) => sum + vertexSlots(zone), 0);
}

/**
 * What to write so the vehicle, holding `saved`, holds `draft`: the zones that
 * differ, and an empty one for each slot whose zone is gone. A border the
 * vehicle already holds clockwise is written again the right way round.
 */
export function zoneChanges(draft: readonly EditedZone[], saved: readonly EditedZone[]): { zones: INavGeozone[]; vertices: INavGeozoneVertex[] } {
  const before = new Map(saved.map((zone) => [zone.number, JSON.stringify(zone)]));
  const kept = new Set(draft.map((zone) => zone.number));
  const changed = draft.map(counterClockwise).filter((zone) => before.get(zone.number) !== JSON.stringify(zone));
  const { zones, vertices } = zonesToFc(changed);
  const cleared = saved.filter((zone) => !kept.has(zone.number)).map((zone): INavGeozone => ({
    number: zone.number, type: 0, shape: 0, minAlt: 0, maxAlt: 0, isSeaLevelRef: false, fenceAction: 0, vertexCount: 0,
  }));
  return { zones: [...cleared, ...zones], vertices };
}

export function zonesToFc(edited: readonly EditedZone[]): { zones: INavGeozone[]; vertices: INavGeozoneVertex[] } {
  return {
    zones: edited.map((zone) => {
      const { corners: _corners, radius: _radius, ...rest } = zone;
      return { ...rest, vertexCount: vertexSlots(zone) };
    }),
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
export function zoneProblem(zone: EditedZone): "corners" | "crossing" | "circle" | "height" | null {
  if (zone.shape === GEOZONE_SHAPE.POLYGON) {
    if (zone.corners.length < 3) return "corners";
    if (crossesItself(zone.corners)) return "crossing";
  }
  if (zone.shape === GEOZONE_SHAPE.CIRCULAR && (zone.corners.length !== 1 || zone.radius <= 0)) return "circle";
  // A top of 0 has no ceiling.
  return zone.maxAlt !== 0 && zone.maxAlt <= zone.minAlt ? "height" : null;
}
