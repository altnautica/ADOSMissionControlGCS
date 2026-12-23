/**
 * @module fc/workbench/vehicle-gate
 * @description Which vehicles a configuration page is for. Every condition a
 * gate names must hold; a gate that names none shows everywhere. Two registry
 * entries may share an id when their gates exclude each other, which is how
 * one page has a different editor per firmware.
 * @license GPL-3.0-only
 */

import type { FirmwareType, ProtocolCapabilities, ProtocolFacets, VehicleClass } from "@/lib/protocol/types";

/** `other` is a vehicle that identified itself as none of the known ones. */
export type FirmwareFamily = "ardupilot" | "px4" | "betaflight" | "inav" | "other";

/** How each firmware writes its own name. */
export const FIRMWARE_NAMES: Record<Exclude<FirmwareFamily, "other">, string> = {
  ardupilot: "ArduPilot",
  px4: "PX4",
  betaflight: "Betaflight",
  inav: "iNav",
};

export function firmwareFamily(firmware: FirmwareType): FirmwareFamily {
  if (firmware.startsWith("ardupilot-")) return "ardupilot";
  return firmware === "px4" || firmware === "betaflight" || firmware === "inav" ? firmware : "other";
}

/** The connected vehicle, as far as page gates need it. */
export interface GateVehicle {
  supports: (capability: keyof ProtocolCapabilities) => boolean;
  hasFacet: (facet: keyof ProtocolFacets) => boolean;
  /** Null until the vehicle identified itself, and again while disconnected. */
  firmwareType: FirmwareType | null;
  vehicleClass: VehicleClass | null | undefined;
  /** Raw MAV_TYPE. */
  vehicleType: number | null | undefined;
  /** Left out until the vehicle's parameter list is known; the pages that
   *  depend on it show meanwhile. */
  hasParam?: (name: string) => boolean;
}

export interface VehicleGate {
  capability?: keyof ProtocolCapabilities;
  /** The link carries this facet (iNav's own surfaces are `inav`). */
  facet?: keyof ProtocolFacets;
  /** An unidentified vehicle passes no firmware list. */
  firmware?: readonly FirmwareFamily[];
  vehicleClasses?: readonly VehicleClass[];
  /** Raw MAV_TYPE, where the class is too coarse: a helicopter is a "copter". */
  vehicleType?: number;
  /** The page needs one of these. An ArduPilot VTOL reports itself as a plane,
   *  so only its parameters tell it from one. */
  anyParam?: readonly string[];
  /** Classes of one firmware that lack the page. */
  except?: Partial<Record<FirmwareFamily, readonly VehicleClass[]>>;
}

export function gateOpen(gate: VehicleGate, v: GateVehicle): boolean {
  if (gate.capability && !v.supports(gate.capability)) return false;
  if (gate.facet && !v.hasFacet(gate.facet)) return false;
  if (gate.vehicleClasses && (v.vehicleClass == null || !gate.vehicleClasses.includes(v.vehicleClass))) return false;
  if (gate.vehicleType !== undefined && v.vehicleType !== gate.vehicleType) return false;
  if (gate.anyParam && v.hasParam && !gate.anyParam.some(v.hasParam)) return false;
  const family = v.firmwareType && firmwareFamily(v.firmwareType);
  if (gate.firmware && (family === null || !gate.firmware.includes(family))) return false;
  return !(family && v.vehicleClass != null && gate.except?.[family]?.includes(v.vehicleClass));
}
