/**
 * @module fc/import-params
 * @description A parameter file in the names and units of one vehicle. The
 * file may come from another release, from this app when it listed PX4
 * parameters under ArduPilot names, or from a Betaflight or iNav command line,
 * which writes options as words.
 * @license GPL-3.0-only
 */

import type { ParsedParam, ParsedParamFile } from "@/lib/formats/param-file-parser";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { loadBfSettingsMetadata } from "@/lib/protocol/param-metadata/bf-settings";
import { SettingType } from "@/lib/protocol/msp/settings";
import type { DroneProtocol } from "@/lib/protocol/types";
import { documentedParam } from "./documented-param";
import { currentParam, resolveParamName } from "./param-renames";

export interface ImportedParams {
  params: ParsedParam[];
  /** Settings the vehicle has but a file cannot write here: text, an option it does not name, or one only its command line reaches. */
  words: string[];
}

/** Betaflight's own setting names, where the app's name does not follow from them. */
const BETAFLIGHT: Readonly<Record<string, string>> = {
  ...Object.fromEntries(["roll", "pitch", "yaw"].flatMap((axis) => ["p", "i", "d", "f"].map((term) =>
    [`${term}_${axis}`, `BF_PID_${axis}_${term}`.toUpperCase()]))),
  roll_rc_rate: "BF_RC_RATE", roll_expo: "BF_RC_EXPO", roll_srate: "BF_ROLL_RATE",
  pitch_rc_rate: "BF_RC_PITCH_RATE", pitch_expo: "BF_RC_PITCH_EXPO", pitch_srate: "BF_PITCH_RATE",
  yaw_rc_rate: "BF_RC_YAW_RATE", yaw_expo: "BF_RC_YAW_EXPO", yaw_srate: "BF_YAW_RATE",
  gyro_notch1_hz: "BF_GYRO_NOTCH_HZ", gyro_notch1_cutoff: "BF_GYRO_NOTCH_CUTOFF",
  gyro_lpf1_static_hz: "BF_GYRO_LPF_HZ", gyro_lpf1_type: "BF_GYRO_LPF_TYPE", gyro_lpf2_static_hz: "BF_GYRO_LPF2_HZ",
  dterm_lpf1_static_hz: "BF_DTERM_LPF_HZ", dterm_lpf1_type: "BF_DTERM_LPF_TYPE", dterm_lpf2_static_hz: "BF_DTERM_LPF2_HZ",
  yaw_lowpass_hz: "BF_YAW_LPF_HZ",
};

type Names = { has(name: string): boolean };

interface OnVehicle {
  name: string;
  /** This vehicle's units per unit of the file. */
  factor: number;
}

/** What the vehicle calls a parameter of the file. One it lacks keeps its name. */
function onVehicle(name: string, names: Names, generic: ((name: string) => string) | null): OnVehicle {
  if (names.has(name)) return { name, factor: 1 };
  const current = currentParam(name);
  const own = resolveParamName(current.name, names);
  if (names.has(own.name)) return { name: own.name, factor: own.perCurrent / current.perCurrent };
  for (const other of [BETAFLIGHT[name], `BF_${name.toUpperCase()}`, generic?.(name)]) {
    if (other !== undefined && names.has(other)) return { name: other, factor: 1 };
  }
  return { name, factor: 1 };
}

/** The options of a setting by name: from the board where it says so, since another release may number them differently. */
async function optionsOf(protocol: DroneProtocol, metadata: ReadonlyMap<string, ParamMetadata>, name: string): Promise<ReadonlyMap<number, string> | undefined> {
  const settings = protocol.facets?.inav?.settings;
  if (!settings) return documentedParam(metadata, name)?.values;
  const info = await settings.getSettingInfo(name).catch(() => null);
  return info?.enumValues && new Map(info.enumValues.map((label, i) => [info.min + i, label]));
}

/**
 * Whether a setting that is not among the vehicle's parameters exists there all
 * the same. iNav says itself which ones hold text. Betaflight's other settings
 * are reached over its command line, and opening that keeps the aircraft from
 * arming, so they come from the firmware's catalog.
 */
async function isOtherSetting(protocol: DroneProtocol, name: string): Promise<boolean> {
  const settings = protocol.facets?.inav?.settings;
  if (settings) return (await settings.getSettingInfo(name).catch(() => null))?.type === SettingType.STRING;
  const info = protocol.getVehicleInfo?.();
  if (info?.firmwareType !== "betaflight") return false;
  return (await loadBfSettingsMetadata(info.firmwareVersionString)).has(name);
}

export async function importParams(
  { params, words }: ParsedParamFile,
  protocol: DroneProtocol,
  names: Names,
  metadata: ReadonlyMap<string, ParamMetadata>,
): Promise<ImportedParams> {
  // This app once listed PX4 parameters under ArduPilot names, so such a file
  // is this vehicle's own. A file that shares few names with the vehicle is
  // another firmware's, and its numbers mean something else.
  const handler = protocol.getFirmwareHandler?.();
  const isOwn = params.filter(({ name }) => names.has(name)).length * 2 > params.length;
  const generic = handler && isOwn ? (name: string) => handler.mapParameterName(name) : null;

  const found: ParsedParam[] = [];
  const unread: string[] = [];
  for (const { name, value, type } of params) {
    const own = onVehicle(name, names, generic);
    // Text can be all digits ("set sim_pin = 0000"): the setting is there, but not as a number to write.
    if (!names.has(own.name) && await isOtherSetting(protocol, own.name)) {
      unread.push(name);
      continue;
    }
    found.push({
      name: own.name,
      value: own.factor === 1 ? value : Number((value * own.factor).toPrecision(9)),
      ...(type !== undefined && { type }),
    });
  }
  for (const { name, word } of words) {
    const own = onVehicle(name, names, null);
    const options = names.has(own.name) ? await optionsOf(protocol, metadata, own.name) : undefined;
    const option = options && [...options].find(([, label]) => label.toLowerCase() === word.toLowerCase());
    if (option) found.push({ name: own.name, value: option[0] });
    else unread.push(name);
  }
  // A later line of a file overrules an earlier one.
  return { params: [...new Map(found.map((param) => [param.name, param])).values()], words: unread };
}
