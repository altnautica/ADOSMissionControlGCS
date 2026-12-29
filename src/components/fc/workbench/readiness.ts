/**
 * @module fc/workbench/readiness
 * @description Whether each part of a vehicle's setup is ready, from what the
 * vehicle itself sent and nothing else. What it did not report is "unknown",
 * never "ready".
 * @license GPL-3.0-only
 */

import type { VehicleInfo } from "@/lib/protocol/types";
import type { DecodeArmingFlagsResult } from "@/lib/protocol/msp/inav-arming-flags";
import { findArduPilotBoard } from "@/lib/boards/ardupilot-boards";
import { isSensor, sensorCounts, type SensorInfo } from "@/lib/sensor-health";
import type { BatteryData, GpsData, RcData } from "@/lib/types";
import { knownRemainingPct } from "@/lib/battery";
import { px4AirframeName } from "../frame/px4-airframes";
import { firmwareFamily } from "./vehicle-gate";

export type ReadinessId = "airframe" | "sensors" | "radio" | "modes" | "power" | "safety" | "outputs" | "firmware";
export type ReadinessState = "ready" | "attention" | "unknown";

export interface ReadinessFact {
  /** `fcSetup.facts.*` key. */
  label: string;
  /** Null when the vehicle did not report it. */
  value: string | number | null;
  unit?: string;
  /** The value is one of this parameter's options. */
  option?: string;
}

export interface Readiness {
  id: ReadinessId;
  state: ReadinessState;
  /** `fcSetup.issues.*` key: what needs attention. */
  issue?: string;
  /** What the vehicle said, in its own words. */
  detail?: string;
  facts: ReadinessFact[];
  /** Pages that deal with it, the best first; the first one the vehicle has opens. */
  pages: readonly string[];
}

export interface ReadinessInput {
  info: VehicleInfo;
  /** Parameters by the vehicle's own names; null while they are not known. */
  params: ReadonlyMap<string, number> | null;
  /** Fresh readings only; null or undefined when nothing current arrived. */
  sensors: readonly SensorInfo[] | null;
  gps: GpsData | undefined;
  rc: RcData | undefined;
  battery: BatteryData | undefined;
  /** Outputs with a pulse right now. */
  liveOutputs: number | null;
  flightMode: string | null;
  /** MSP arming flags, decoded. */
  arming: DecodeArmingFlagsResult | null;
  /** The last pre-arm failures it reported, oldest first. */
  prearm: readonly string[];
}

const MODE_SLOTS = 6;

/**
 * Settings that leave a lost radio link without an answer. ArduPilot's switch
 * can be off, a rover's action can be "Nothing", and Plane's 2 stops reading
 * the dead receiver without acting on it.
 */
const RADIO_FAILSAFE_OFF: Readonly<Record<string, readonly number[]>> = {
  FS_THR_ENABLE: [0],
  THR_FAILSAFE: [0, 2],
  FS_ACTION: [0],
};

const OUTPUT_FUNCTION = /^(SERVO\d+_FUNCTION|PWM_(MAIN|AUX)_FUNC\d+|UAVCAN_EC_FUNC\d+)$/;
/** By the parameter map, which stays the same one until a value changes; the overview asks every second. */
const countedOutputs = new WeakMap<ReadonlyMap<string, number>, number | null>();

/** How many outputs have a function; null for a vehicle that names none. */
function assignedOutputs(params: ReadonlyMap<string, number>): number | null {
  const counted = countedOutputs.get(params);
  if (counted !== undefined) return counted;
  const functions = [...params].filter(([name]) => OUTPUT_FUNCTION.test(name));
  const assigned = functions.length > 0 ? functions.filter(([, value]) => value > 0).length : null;
  countedOutputs.set(params, assigned);
  return assigned;
}

export function setupReadiness(input: ReadinessInput): Readiness[] {
  const { info, params, sensors, gps, rc, battery, liveOutputs, flightMode, arming, prearm } = input;
  const family = firmwareFamily(info.firmwareType);
  const param = (...names: string[]): [string, number] | null => {
    for (const name of names) {
      const value = params?.get(name);
      if (value !== undefined) return [name, value];
    }
    return null;
  };
  const option = (label: string, found: [string, number] | null): ReadinessFact =>
    ({ label, value: found?.[1] ?? null, option: found?.[0] });
  // Betaflight and iNav put modes on ranges of any channel and name no output functions.
  const msp = family === "betaflight" || family === "inav";
  const bit = (name: string) => sensors?.find((s) => s.name === name);

  // A plane or an MSP board has no frame parameter: its type is all there is.
  const frame = param("FRAME_CLASS", "Q_FRAME_CLASS", "FRAME_CONFIG", "SYS_AUTOSTART", "platform_type");
  const frameUnset = frame !== null && frame[1] === 0 &&
    (frame[0] === "SYS_AUTOSTART" || (frame[0] === "FRAME_CLASS" && info.vehicleClass === "copter"));
  const airframe: Readiness = {
    id: "airframe",
    state: params === null ? "unknown" : frameUnset ? "attention" : "ready",
    ...(frameUnset ? { issue: "noFrame" } : {}),
    facts: [
      { label: "vehicle", value: info.vehicleClass },
      ...(params === null || frame ? [frame?.[0] === "SYS_AUTOSTART" ? { label: "frame", value: px4AirframeName(frame[1]) } : option("frame", frame)] : []),
      ...(family === "px4" ? [{ label: "motors", value: param("CA_ROTOR_COUNT")?.[1] ?? null }] : []),
    ],
    pages: ["frame", "bf-motors", "inav-mixer-profile", "outputs"],
  };

  const present = sensors?.filter((s) => s.present && isSensor(s)) ?? null;
  const counts = present && sensorCounts(present);
  const faults = present?.filter((s) => s.status === "error") ?? [];
  const sensorCard: Readiness = {
    id: "sensors",
    state: faults.length > 0 ? "attention" : present && present.length > 0 ? "ready" : "unknown",
    ...(faults.length > 0 ? { issue: "sensorFault", detail: faults.map((s) => s.label).join(", ") } : {}),
    facts: [
      { label: "healthy", value: counts && `${counts.healthy} / ${counts.present}` },
      // A link without a system status still says what its receiver sees.
      { label: "gps", value: sensors === null && gps ? (gps.fixType >= 3 ? "3d" : gps.fixType === 2 ? "2d" : "none") : healthWord(bit("gps")) },
      { label: "compass", value: healthWord(bit("mag_3d")) },
    ],
    pages: faults.length > 0 ? ["health", "sensors", "calibrate"] : ["sensors", "calibrate", "health"],
  };

  const receiver = bit("rc_receiver");
  const channels = rc?.channels.filter((us) => us > 0 && us < 65535).length ?? 0;
  const radio: Readiness = {
    id: "radio",
    state: receiver?.status === "error" ? "attention" : channels > 0 ? "ready" : "unknown",
    ...(receiver?.status === "error" ? { issue: "noReceiver" } : {}),
    facts: [
      { label: "channels", value: channels > 0 ? channels : null },
      { label: "rssi", value: rc && channels > 0 && rc.rssi < 255 ? Math.round((rc.rssi / 254) * 100) : null, unit: "%" },
    ],
    pages: ["receiver", "ports", "radio"],
  };

  const channel = param("FLTMODE_CH", "MODE_CH", "RC_MAP_FLTMODE");
  const slots = Array.from({ length: MODE_SLOTS }, (_, i) =>
    param(`FLTMODE${i + 1}`, `MODE${i + 1}`, `COM_FLTMODE${i + 1}`)?.[1]).filter((v) => v !== undefined);
  const assigned = new Set(slots.filter((v) => family !== "px4" || v >= 0)).size;
  const noChannel = channel?.[1] === 0;
  const modes: Readiness = {
    id: "modes",
    state: msp ? (flightMode === null ? "unknown" : "ready") : channel === null ? "unknown" : noChannel ? "attention" : assigned > 0 ? "ready" : "unknown",
    ...(noChannel ? { issue: "noModeChannel" } : {}),
    facts: [
      { label: "currentMode", value: flightMode },
      ...(msp ? [] : [
        { label: "modeChannel", value: channel && channel[1] > 0 ? `CH${channel[1]}` : null },
        { label: "modesAssigned", value: slots.length > 0 ? assigned : null },
      ]),
    ],
    pages: ["modes", "aux-modes"],
  };

  const monitor = param("BATT_MONITOR", "BAT1_SOURCE");
  const unmonitored = monitor !== null && (monitor[0] === "BATT_MONITOR" ? monitor[1] === 0 : monitor[1] === -1);
  const lowVolts = param("BATT_LOW_VOLT")?.[1] ?? 0;
  const low = battery !== undefined && lowVolts > 0 && battery.voltage > 0 && battery.voltage <= lowVolts;
  const power: Readiness = {
    id: "power",
    state: unmonitored || low ? "attention" : battery && battery.voltage > 0 ? "ready" : "unknown",
    ...(unmonitored ? { issue: "noBatteryMonitor" } : low ? { issue: "batteryLow" } : {}),
    facts: [
      { label: "voltage", value: battery && battery.voltage > 0 ? battery.voltage.toFixed(1) : null, unit: "V" },
      { label: "remaining", value: battery ? roundOrNull(knownRemainingPct(battery.remaining)) : null, unit: "%" },
      ...(monitor ? [option("monitor", monitor)] : []),
    ],
    pages: ["power", "inav-battery-profile"],
  };

  // The pre-arm bit is the vehicle's own verdict; without it the failures it
  // last named still stand until it arms.
  const verdict = bit("pre_arm_check");
  const blocked = arming ? !arming.okToArm : verdict?.present ? verdict.status === "error" : prearm.length > 0;
  const passes = arming ? arming.okToArm : verdict?.status === "healthy";
  const radioOff = Object.entries(RADIO_FAILSAFE_OFF).flatMap(([name, offs]) => {
    const found = param(name);
    return found && offs.includes(found[1]) ? [found] : [];
  }).at(0);
  const radioAction = radioOff ?? param("FS_ACTION", "FS_THR_ENABLE", "FS_SHORT_ACTN", "NAV_RCL_ACT", "failsafe_procedure", "BF_FS_PROCEDURE");
  const unprotected = radioOff !== undefined;
  const reason = arming ? arming.blockers.join(", ") : prearm.at(-1)?.replace(/^PreArm:\s*/, "");
  const safety: Readiness = {
    id: "safety",
    state: blocked || unprotected ? "attention" : passes ? "ready" : "unknown",
    ...(blocked ? { issue: "notReadyToArm", ...(reason ? { detail: reason } : {}) } : unprotected ? { issue: "radioFailsafeOff" } : {}),
    facts: [
      { label: "preArm", value: blocked ? "blocked" : passes ? "passed" : null },
      option("radioLoss", radioAction),
      ...(msp ? [] : [option("lowBattery", param("BATT_FS_LOW_ACT", "COM_LOW_BAT_ACT"))]),
    ],
    pages: blocked ? ["health", "failsafe"] : ["failsafe", "bf-failsafe", "inav-failsafe", "health"],
  };

  const used = params && assignedOutputs(params);
  const outputs: Readiness = {
    id: "outputs",
    // An MSP board names no functions; what it can say is that outputs have a signal.
    state: used === null ? (msp && liveOutputs ? "ready" : "unknown") : used > 0 ? "ready" : "attention",
    ...(used === 0 ? { issue: "noOutputs" } : {}),
    facts: [...(msp ? [] : [{ label: "assigned", value: used }]), { label: "liveOutputs", value: liveOutputs }],
    pages: ["outputs", "bf-motors", "inav-output-mapping"],
  };

  // 0 is a board the firmware could not name.
  const boardId = info.boardId || null;
  const firmware: Readiness = {
    id: "firmware",
    state: info.firmwareVersionString ? "ready" : "unknown",
    facts: [
      { label: "version", value: info.firmwareVersionString || null },
      { label: "board", value: info.boardTargetName ?? (boardId && (findArduPilotBoard(boardId)?.displayName ?? boardId)) },
    ],
    pages: ["firmware", "diagnostics"],
  };

  return [airframe, sensorCard, radio, modes, power, safety, outputs, firmware];
}

const roundOrNull = (value: number | null): number | null => (value === null ? null : Math.round(value));

/** `fcSetup.values.*` key for a sensor bit; null when it was not reported. */
function healthWord(sensor: SensorInfo | undefined): string | null {
  return sensor ? sensor.status : null;
}

/** The page each card that needs attention sends the operator to. */
export function flaggedPages(cards: readonly Readiness[], pages: readonly { id: string }[]): Set<string> {
  return new Set(cards.flatMap((card) => {
    if (card.state !== "attention") return [];
    const target = card.pages.find((id) => pages.some((p) => p.id === id));
    return target ? [target] : [];
  }));
}
