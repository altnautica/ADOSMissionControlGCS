/**
 * @module fc/pages/bf-api
 * @description Which Betaflight a page talks to, by the MSP API version it
 * reported: the firmware changes what a field means between releases.
 * @license GPL-3.0-only
 */

import type { FcVehicle } from "@/components/fc/workbench/page-spec";

/** Betaflight's MSP API versions, all 1.x. A board that did not say counts as current. */
export const apiAtLeast = (vehicle: FcVehicle, minor: number): boolean => (vehicle?.mspApiVersion?.minor ?? Infinity) >= minor;

/** Betaflight 4.2. */
export const API_4_2 = 43;
/** Betaflight 4.4. */
export const API_4_4 = 45;
/** Betaflight 4.5. */
export const API_4_5 = 46;
/** Betaflight 2025.12. */
export const API_2025_12 = 47;
/** Betaflight 2026.6. */
export const API_2026_6 = 48;
