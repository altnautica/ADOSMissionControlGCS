/**
 * @module fc/visuals/vehicle-outlines
 * @description The outline of each kind of vehicle, from above and from the
 * front, shared by every drawing that shows one. The holder gives the colours.
 * @license GPL-3.0-only
 */

import type { Silhouette } from "./airframe-geometry";

/** Bodies around the vehicle's centre, nose up. */
export const SHAPES: Record<Silhouette, string> = {
  multirotor: "M-20 -26q20 -14 40 0l5 26l-5 28q-20 10 -40 0l-5 -28z",
  plane: "M0 -112q10 12 10 44L150 -30v22L10 6L7 78L48 96v14L0 104L-48 110v-14L-7 78L-10 6L-150 -8v-22L-10 -68q0 -32 10 -44z",
  vtol: "M0 -112q10 12 10 44L150 -30v22L10 6L7 78L48 96v14L0 104L-48 110v-14L-7 78L-10 6L-150 -8v-22L-10 -68q0 -32 10 -44z",
  tailsitter: "M0 -58q12 10 14 34L150 2v26L14 34q-14 6 -28 0L-150 28v-26L-14 -24q2 -24 14 -34z",
  heli: "M0 -74q26 10 26 48q0 30 -20 38L4 104h18v8h-44v-8h18L-6 12q-20 -8 -20 -38q0 -38 26 -48z",
  rover: "M-38 -82h76q10 0 10 12v140q0 12 -10 12h-76q-10 0 -10 -12v-140q0 -12 10 -12z",
  boat: "M0 -108q44 48 44 108v78q0 10 -10 10h-68q-10 0 -10 -10v-78q0 -60 44 -108z",
  sub: "M-44 -78q44 -22 88 0q8 78 0 156q-44 22 -88 0q-8 -78 0 -156z",
};

/** Control surfaces and wheels, with where a label for each goes. */
export const PARTS: Partial<Record<Silhouette, readonly { d: string; x: number; y: number; anchor?: "start" | "end"; key: string }[]>> = {
  plane: [
    { d: "M92 -20l52 -1v13l-52 5z", x: 118, y: 14, key: "aileron" },
    { d: "M-92 -20l-52 -1v13l52 5z", x: -118, y: 14, key: "aileron" },
    { d: "M-46 100l92 0v9l-46 -5l-46 5z", x: 56, y: 104, anchor: "start", key: "elevator" },
    { d: "M-3 104h6v18h-6z", x: 12, y: 124, anchor: "start", key: "rudder" },
  ],
  vtol: [
    { d: "M112 -20l34 -1v13l-34 4z", x: 128, y: 14, key: "aileron" },
    { d: "M-112 -20l-34 -1v13l34 4z", x: -128, y: 14, key: "aileron" },
  ],
  tailsitter: [
    { d: "M40 20l100 2v7l-100 3z", x: 90, y: 46, key: "elevon" },
    { d: "M-40 20l-100 2v7l100 3z", x: -90, y: 46, key: "elevon" },
  ],
  rover: [
    { d: "M50 -66h14v40h-14z", x: 72, y: -46, anchor: "start", key: "steering" },
    { d: "M-50 -66h-14v40h14z", x: -72, y: -46, anchor: "end", key: "steering" },
    { d: "M50 28h14v40h-14z", x: 72, y: 48, anchor: "start", key: "drive" },
    { d: "M-50 28h-14v40h14z", x: -72, y: 48, anchor: "end", key: "drive" },
  ],
  boat: [{ d: "M-4 90h8v20h-8z", x: 12, y: 104, anchor: "start", key: "rudder" }],
  heli: [{ d: "M8 98h6v24h-6z", x: 30, y: 110, anchor: "start", key: "tailRotor" }],
};

const WINGED_SHAPES: readonly Silhouette[] = ["plane", "vtol", "tailsitter"];
const ROTORS = [[-70, -70], [70, -70], [-70, 70], [70, 70]] as const;

/** The vehicle from above, nose up, about 150 units across. */
export function VehicleAbove({ shape }: { shape: Silhouette }) {
  return (
    <g transform={`scale(${WINGED_SHAPES.includes(shape) ? 0.5 : 0.75})`} strokeWidth={2} strokeLinejoin="round">
      {shape === "multirotor" && (
        <>
          <path d="M-70 -70L70 70M70 -70L-70 70" strokeWidth={8} />
          {ROTORS.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r={27} />)}
        </>
      )}
      <path d={SHAPES[shape]} />
      {PARTS[shape]?.map((part) => <path key={part.d} d={part.d} />)}
      {shape === "heli" && <circle cy={-26} r={78} className="fill-none" strokeDasharray="6 6" />}
    </g>
  );
}

const BODY = "M-32 -16h64q8 0 8 8t-8 8h-64q-8 0 -8 -8t8 -8z";
/** A wing with a fin on the body it runs through. */
const WINGED = "M-66 -10H66M0 -20v-16";

/** Rotors, blades, wing and fin, seen from the front. */
const FRONT_LINES: Partial<Record<Silhouette, string>> = {
  multirotor: "M-54 -24h28M26 -24h28M-40 -24v10M40 -24v10",
  heli: "M0 -16v-12M-62 -28h124",
  plane: WINGED,
  vtol: WINGED,
  tailsitter: WINGED,
};

/** The vehicle from the front, standing on the origin. */
export function VehicleFront({ shape }: { shape: Silhouette }) {
  return (
    <>
      {FRONT_LINES[shape] && <path d={FRONT_LINES[shape]} strokeWidth={4} strokeLinecap="round" />}
      {WINGED_SHAPES.includes(shape) ? <circle cy={-11} r={11} /> : <path d={BODY} />}
    </>
  );
}
