/**
 * @module fc/param-renames
 * @description Parameters whose name differs between firmware releases still
 * in the field. Pages address a parameter by its current name; a vehicle on an
 * older release answers to the previous one. A name a page uses that is in
 * neither the bundled metadata nor this table is a mistake, and
 * `tests/unit/fc-page-params.test.ts` fails on it.
 * @license GPL-3.0-only
 */

export interface ParamRename {
  /** Name in the bundled metadata. */
  current: string;
  /** Name on releases up to and including `until`. */
  previous: string;
  /** Last release that used the previous name. */
  until: string;
  /** Previous units per current unit, when the rename also changed the unit. */
  previousPerCurrent?: number;
}

const STREAM_GROUPS = [
  "RAW_SENS", "EXT_STAT", "RC_CHAN", "RAW_CTRL", "POSITION", "EXTRA1", "EXTRA2", "EXTRA3", "PARAMS", "ADSB",
];

const RANGEFINDERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "A"];

/** Position controller gains, by [current, previous] stem. The scale of these
 *  gains changed with the name, so a value is only meaningful with its own name. */
const POSITION_GAINS = [
  ["PSC_D_POS_P", "PSC_POSZ_P"],
  ...["P", "I", "D"].flatMap((gain) => [
    [`PSC_D_VEL_${gain}`, `PSC_VELZ_${gain}`],
    [`PSC_D_ACC_${gain}`, `PSC_ACCZ_${gain}`],
    [`PSC_NE_VEL_${gain}`, `PSC_VELXY_${gain}`],
  ]),
  ["PSC_NE_POS_P", "PSC_POSXY_P"],
];

export const PARAM_RENAMES: readonly ParamRename[] = [
  ...POSITION_GAINS.map(([current, previous]): ParamRename => ({ current, previous, until: "ArduPilot 4.6" })),
  { current: "MAV_SYSID", previous: "SYSID_THISMAV", until: "ArduPilot 4.6" },
  { current: "MAV_GCS_SYSID", previous: "SYSID_MYGCS", until: "ArduPilot 4.6" },
  // Channel 1 is MAV1_* now and was SR0_* before.
  ...Array.from({ length: 7 }, (_, i) => STREAM_GROUPS.map((group): ParamRename => ({
    current: `MAV${i + 1}_${group}`, previous: `SR${i}_${group}`, until: "ArduPilot 4.6",
  }))).flat(),
  // Metres now, centimetres before.
  ...RANGEFINDERS.flatMap((n) => ["MIN", "MAX"].map((end): ParamRename => ({
    current: `RNGFND${n}_${end}`, previous: `RNGFND${n}_${end}_CM`, until: "ArduPilot 4.6", previousPerCurrent: 100,
  }))),
  { current: "BARO1_GND_PRESS", previous: "GND_ABS_PRESS", until: "ArduPilot 4.0" },
  { current: "BARO_GND_TEMP", previous: "GND_TEMP", until: "ArduPilot 4.0" },
  { current: "AROT_HS_SET_PT", previous: "AROT_HS_SET", until: "ArduPilot 4.6" },
  { current: "GPS1_TYPE", previous: "GPS_TYPE", until: "ArduPilot 4.5" },
  { current: "GPS2_TYPE", previous: "GPS_TYPE2", until: "ArduPilot 4.5" },
  { current: "GPS1_GNSS_MODE", previous: "GPS_GNSS_MODE", until: "ArduPilot 4.5" },
  { current: "GPS1_RATE_MS", previous: "GPS_RATE_MS", until: "ArduPilot 4.5" },
  { current: "GPS1_MB_TYPE", previous: "GPS_MB1_TYPE", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_X", previous: "GPS_POS1_X", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_Y", previous: "GPS_POS1_Y", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_Z", previous: "GPS_POS1_Z", until: "ArduPilot 4.5" },
];

const BY_CURRENT = new Map(PARAM_RENAMES.map((rename) => [rename.current, rename]));

export interface ResolvedParam {
  /** The name the vehicle answers to. */
  name: string;
  /** Vehicle units per current unit; 1 unless the rename changed the unit. */
  perCurrent: number;
}

/**
 * The spelling the vehicle has. The current name when it has both, and also
 * when it has neither, so an absent parameter is shown under its current name.
 */
export function resolveParamName(name: string, presentNames: { has(name: string): boolean }): ResolvedParam {
  const rename = BY_CURRENT.get(name);
  if (rename && !presentNames.has(name) && presentNames.has(rename.previous)) {
    return { name: rename.previous, perCurrent: rename.previousPerCurrent ?? 1 };
  }
  return { name, perCurrent: 1 };
}

/** The names to read so that either spelling is found. */
export function withPreviousNames(names: readonly string[]): string[] {
  return names.flatMap((name) => {
    const rename = BY_CURRENT.get(name);
    return rename ? [name, rename.previous] : [name];
  });
}
