/**
 * @module fc/pages/px4-control-allocation
 * @description How PX4 turns a wanted motion into motor, surface and tilt commands:
 * where every rotor sits and what every surface does.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcTableSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered } from "./fields";

const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });

const MAX_ROTORS = 12;
const MAX_SURFACES = 8;
const MAX_TILTS = 4;
/** CA_AIRFRAME values that are helicopters. */
const HELICOPTERS = [10, 11, 12];

/** PX4 counts from 0 in its names and from 1 everywhere an operator looks. */
const table = (parse: RegExp, row: string, count: string, columns: [col: string, label: string][]): FcTableSpec => ({
  parse, row, offset: 1, columns: columns.map(([col, label]) => ({ col, label })), rows: (v) => v.get(count),
});

export const controlAllocationPage: FcPageSpec = {
  id: "px4-control-allocation",
  title: "controlAllocation",
  help: "controlAllocationHelp",
  visual: AirframeVisual,
  search: ["geometry", "rotor position", "control surface", "tilt servo", "mixer"],
  groups: [
    { id: "airframe", title: "frameLayout", fields: fields("CA_AIRFRAME", "CA_METHOD", "CA_R_REV", "CA_FAILURE_MODE") },
    { id: "counts", title: "actuatorCounts", fields: fields("CA_ROTOR_COUNT", "CA_SV_CS_COUNT", "CA_SV_TL_COUNT") },
    {
      id: "helicopter", title: "helicopter", match: /^CA_(HELI|SP0|MAX_SVO)_/,
      showWhen: (v) => HELICOPTERS.includes(v.get("CA_AIRFRAME") ?? 0),
    },
    {
      id: "rotors", title: "rotorPositions", help: "rotorPositionsHelp",
      fields: numbered(0, MAX_ROTORS - 1, (n) => ["PX", "PY", "PZ", "KM", "CT"].map((c) => `CA_ROTOR${n}_${c}`)),
      table: table(/^CA_ROTOR(?<row>\d+)_(?<col>P[XYZ]|KM|CT)$/, "motorN", "CA_ROTOR_COUNT", [
        ["PX", "forward"], ["PY", "right"], ["PZ", "down"], ["KM", "momentRatio"], ["CT", "thrustCoefficient"],
      ]),
    },
    {
      id: "axes", title: "rotorAxes", help: "rotorAxesHelp",
      fields: numbered(0, MAX_ROTORS - 1, (n) => [`CA_ROTOR${n}_AX`, `CA_ROTOR${n}_AY`, `CA_ROTOR${n}_AZ`, `CA_ROTOR${n}_TILT`, `CA_R${n}_SLEW`]),
      table: table(/^CA_R(?:OTOR)?(?<row>\d+)_(?<col>A[XYZ]|TILT|SLEW)$/, "motorN", "CA_ROTOR_COUNT", [
        ["AX", "forward"], ["AY", "right"], ["AZ", "down"], ["TILT", "tiltServo"], ["SLEW", "slewTime"],
      ]),
    },
    {
      id: "surfaces", title: "controlSurfaces", help: "controlSurfacesHelp",
      fields: numbered(0, MAX_SURFACES - 1, (n) => ["TYPE", "TRQ_R", "TRQ_P", "TRQ_Y", "TRIM", "FLAP", "SPOIL"].map((c) => `CA_SV_CS${n}_${c}`)),
      table: table(/^CA_SV_CS(?<row>\d+)_(?<col>\w+)$/, "surfaceN", "CA_SV_CS_COUNT", [
        ["TYPE", "surfaceType"], ["TRQ_R", "rollEffect"], ["TRQ_P", "pitchEffect"], ["TRQ_Y", "yawEffect"],
        ["TRIM", "trim"], ["FLAP", "asFlap"], ["SPOIL", "asSpoiler"],
      ]),
    },
    {
      id: "tilts", title: "tiltServos",
      fields: numbered(0, MAX_TILTS - 1, (n) => ["CT", "MINA", "MAXA", "TD"].map((c) => `CA_SV_TL${n}_${c}`)),
      table: table(/^CA_SV_TL(?<row>\d+)_(?<col>\w+)$/, "tiltN", "CA_SV_TL_COUNT", [
        ["CT", "usedFor"], ["MINA", "minimum"], ["MAXA", "maximum"], ["TD", "tiltDirection"],
      ]),
    },
  ],
};
