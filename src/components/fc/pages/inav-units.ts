/**
 * @module fc/pages/inav-units
 * @description How iNav stores what its pages show: speeds and lengths in
 * centimetres, angles in tenths of a degree.
 * @license GPL-3.0-only
 */

import type { FcFieldSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";

export const COPTERS: VehicleClass[] = ["copter"];
export const PLANES: VehicleClass[] = ["plane", "vtol"];

export const metres = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.01, step: 1, unit: "m" });
export const speed = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.01, step: 0.1, unit: "m/s" });
export const degrees = (param: string, label: string): FcFieldSpec => ({ param, label, step: 1, unit: "°" });
export const tenthDegrees = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.1, step: 1, unit: "°" });
export const percent = (param: string, label: string): FcFieldSpec => ({ param, label, step: 1, unit: "%" });
export const hertz = (param: string, label: string): FcFieldSpec => ({ param, label, step: 1, unit: "Hz" });
export const millis = (param: string, label: string): FcFieldSpec => ({ param, label, step: 50, unit: "ms" });
export const pulse = (param: string, label: string): FcFieldSpec => ({ param, label, step: 10, unit: "µs" });
