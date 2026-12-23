/**
 * @module fc/option-versions
 * @description Options a firmware release added to a failsafe or arming
 * parameter that older releases still accept and then ignore, so the vehicle
 * would do less than the option says. The bundled metadata describes the newest
 * release; these options are offered only to a vehicle that reports a release
 * that has them. A vehicle that already holds one keeps showing its number.
 *
 * What an older PX4 does with them:
 * - `COM_LOW_BAT_ACT` 5: warns at critical and emergency level, never returns or lands.
 * - `NAV_RCL_ACT` 7: takes no action on radio loss.
 * - `COM_ARM_ODID` 3 to 5: warns, and arms without Remote ID.
 * - `COM_PARACHUTE` 2 to 4: checks before arming only, no action in flight.
 * - `COM_RC_IN_MODE` 5 to 8: takes no manual control source at all.
 * - `RTL_TYPE` 5: still returns home when home is the closest place.
 * - `COM_RCL_EXCEPT`, `COM_DLL_EXCEPT`, `EKF2_GPS_CHECK`: the bit has no effect.
 * - `COM_FLTMODE1` to `6` 16: the slot selects no mode.
 * - `PWM_*_TIM*` -8 to -6: DShot that also reads the motor speed, which the output driver does not know.
 *
 * An option can also keep its number and change what it does; it is then named
 * as the vehicle's own release documents it:
 * - `COM_PARACHUTE` 1: before 1.18 the check blocks arming, after it only warns.
 * - `COM_LOW_BAT_ACT` 3: before 1.18 it does not return early for the distance home.
 * @license GPL-3.0-only
 */

import type { FirmwareType } from "@/lib/protocol/types";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

type Release = readonly [major: number, minor: number];

/** PX4's output timers, whose names come from the board definition. */
const PX4_TIMERS = ["MAIN", "AUX"].flatMap((bank) => Array.from({ length: 8 }, (_, n) => `PWM_${bank}_TIM${n}`));

/** Option value, or bit index of a bitmask, to the first release that has it. */
const FIRST_RELEASE: Partial<Record<FirmwareType, Record<string, Record<number, Release>>>> = {
  px4: {
    COM_LOW_BAT_ACT: { 5: [1, 18] },
    NAV_RCL_ACT: { 7: [1, 18] },
    COM_ARM_ODID: { 3: [1, 18], 4: [1, 18], 5: [1, 18] },
    COM_PARACHUTE: { 2: [1, 18], 3: [1, 18], 4: [1, 18] },
    COM_RC_IN_MODE: { 5: [1, 17], 6: [1, 17], 7: [1, 17], 8: [1, 17] },
    RTL_TYPE: { 5: [1, 18] },
    COM_RCL_EXCEPT: { 3: [1, 17], 4: [1, 17] },
    COM_DLL_EXCEPT: { 3: [1, 18], 4: [1, 18] },
    EKF2_GPS_CHECK: { 10: [1, 17], 11: [1, 18] },
    ...Object.fromEntries(Array.from({ length: 6 }, (_, n) => [`COM_FLTMODE${n + 1}`, { 16: [1, 17] } satisfies Record<number, Release>])),
    ...Object.fromEntries(PX4_TIMERS.map((timer) => [timer, { [-8]: [1, 18], [-7]: [1, 18], [-6]: [1, 18] } satisfies Record<number, Release>])),
  },
};

/** Names an option had before the release that changed what it does. */
const BEFORE: Partial<Record<FirmwareType, Record<string, Record<number, { until: Release; label: string }>>>> = {
  px4: {
    COM_PARACHUTE: { 1: { until: [1, 18], label: "Required before arming" } },
    COM_LOW_BAT_ACT: { 3: { until: [1, 18], label: "Return at critical level, land at emergency level" } },
  },
};

/** The firmware a vehicle reports. */
export interface ReportedFirmware {
  firmwareType: FirmwareType | null | undefined;
  /** As the vehicle reports it ("1.16.2", "PX4 v1.18.0"); without a number, unknown. */
  versionString: string | null | undefined;
}

/** The options of `param` the vehicle's release acts on. An unknown release is taken as too old. */
export function offeredOptions<T extends ReadonlyMap<number, string>>(
  param: string,
  options: T,
  { firmwareType, versionString }: ReportedFirmware,
): T | Map<number, string> {
  const added = firmwareType && FIRST_RELEASE[firmwareType]?.[param];
  const before = firmwareType && BEFORE[firmwareType]?.[param];
  if (!added && !before) return options;
  const reported = /(\d+)\.(\d+)/.exec(versionString ?? "");
  const [major, minor] = reported ? [Number(reported[1]), Number(reported[2])] : [0, 0];
  const has = (first: Release) => major > first[0] || (major === first[0] && minor >= first[1]);
  return new Map([...options]
    .filter(([code]) => !added?.[code] || has(added[code]))
    .map(([code, label]) => [code, before?.[code] && !has(before[code].until) ? before[code].label : label]));
}

const limitedMaps = new WeakMap<Map<string, ParamMetadata>, Map<string, Map<string, ParamMetadata>>>();

/** `metadata` with only the options the vehicle's release acts on. One copy per release, whoever asks. */
export function metadataForRelease(
  metadata: Map<string, ParamMetadata>,
  firmware: ReportedFirmware,
): Map<string, ParamMetadata> {
  const limited = firmware.firmwareType && FIRST_RELEASE[firmware.firmwareType];
  if (!limited || metadata.size === 0) return metadata;
  const release = /\d+\.\d+/.exec(firmware.versionString ?? "")?.[0] ?? "";
  const made = limitedMaps.get(metadata) ?? new Map<string, Map<string, ParamMetadata>>();
  limitedMaps.set(metadata, made);
  const known = made.get(release);
  if (known) return known;
  const out = new Map(metadata);
  made.set(release, out);
  for (const param of Object.keys(limited)) {
    const meta = metadata.get(param);
    if (!meta) continue;
    out.set(param, {
      ...meta,
      values: meta.values && offeredOptions(param, meta.values, firmware),
      bitmask: meta.bitmask && offeredOptions(param, meta.bitmask, firmware),
    });
  }
  return out;
}
