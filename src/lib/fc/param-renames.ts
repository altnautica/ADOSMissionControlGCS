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

type Stem = readonly [current: string, previous: string, previousPerCurrent?: number];

/** ArduPilot 4.7 moved lengths, speeds and angles from centi-units to SI. */
const CENTI = 100;

/** Suffixes shared by the multicopter controllers and their quadplane copies. */
const POSITION_CONTROLLER: readonly Stem[] = [
  ["D_POS_P", "POSZ_P"],
  ["NE_POS_P", "POSXY_P"],
  ...["P", "I", "D", "FF", "FLTE", "FLTD"].flatMap((term): Stem[] => [
    [`D_VEL_${term}`, `VELZ_${term}`],
    [`NE_VEL_${term}`, `VELXY_${term}`],
  ]),
  ["D_VEL_IMAX", "VELZ_IMAX", CENTI],
  ["NE_VEL_IMAX", "VELXY_IMAX", CENTI],
  ...["P", "I", "D"].map((term): Stem => [`D_ACC_${term}`, `ACCZ_${term}`, 10]),
  ["D_ACC_IMAX", "ACCZ_IMAX", 1000],
  ...["FF", "FLTT", "FLTE", "FLTD", "SMAX", "PDMX", "D_FF", "NTF", "NEF"].map((term): Stem => [`D_ACC_${term}`, `ACCZ_${term}`]),
  ["NE_JERK", "JERK_XY"],
  ["D_JERK", "JERK_Z"],
];

/** Development builds between the two releases spelled the jerk limits a third way. */
const POSITION_JERK_DEV: readonly Stem[] = [["NE_JERK", "JERK_NE"], ["D_JERK", "JERK_D"]];

const LOITER: readonly Stem[] = [
  ["SPEED_MS", "SPEED", CENTI],
  ["ACC_MAX_M", "ACC_MAX", CENTI],
  ["BRK_ACC_M", "BRK_ACCEL", CENTI],
  ["BRK_JRK_M", "BRK_JERK", CENTI],
];

const ATTITUDE_LIMITS: readonly Stem[] = [
  ["RATE_WPY_MAX", "SLEW_YAW", CENTI],
  ["ACC_Y_MAX", "ACCEL_Y_MAX", CENTI],
  ["ACC_R_MAX", "ACCEL_R_MAX", CENTI],
  ["ACC_P_MAX", "ACCEL_P_MAX", CENTI],
];

const WAYPOINT: readonly Stem[] = [
  ["SPD", "SPEED", CENTI],
  ["RADIUS_M", "RADIUS", CENTI],
  ["SPD_UP", "SPEED_UP", CENTI],
  ["SPD_DN", "SPEED_DN", CENTI],
  ["ACC", "ACCEL", CENTI],
  ["ACC_Z", "ACCEL_Z", CENTI],
  ["ACC_CNR", "ACCEL_C", CENTI],
];

/** Copter and Sub also renamed the waypoint prefix itself. */
const WAYPOINT_PREFIX_ONLY: readonly Stem[] = [["RFND_USE", "RFND_USE"], ["JERK", "JERK"], ["TER_MARGIN", "TER_MARGIN"]];

const NAMED: readonly Stem[] = [
  ["ATC_ANGLE_MAX", "ANGLE_MAX", CENTI],
  ["Q_A_ANGLE_MAX", "Q_ANGLE_MAX", CENTI],
  ["RTL_ALT_M", "RTL_ALT", CENTI],
  ["RTL_SPEED_MS", "RTL_SPEED", CENTI],
  ["RTL_ALT_FINAL_M", "RTL_ALT_FINAL", CENTI],
  ["RTL_CLIMB_MIN_M", "RTL_CLIMB_MIN", CENTI],
  ["LAND_SPD_MS", "LAND_SPEED", CENTI],
  ["LAND_SPD_HIGH_MS", "LAND_SPEED_HIGH", CENTI],
  ["LAND_ALT_LOW_M", "LAND_ALT_LOW", CENTI],
  ["PILOT_SPD_UP", "PILOT_SPEED_UP", CENTI],
  ["PILOT_SPD_DN", "PILOT_SPEED_DN", CENTI],
  ["PILOT_ACC_Z", "PILOT_ACCEL_Z", CENTI],
  ["PILOT_TKO_ALT_M", "PILOT_TKOFF_ALT", CENTI],
  ["PHLD_BRK_ANGLE", "PHLD_BRAKE_ANGLE", CENTI],
  ["PHLD_BRK_RATE", "PHLD_BRAKE_RATE"],
  ["CIRCLE_RADIUS_M", "CIRCLE_RADIUS", CENTI],
  ["AVOID_ANG_MAX", "AVOID_ANGLE_MAX", CENTI],
  ["AROT_FWD_SP_TARG", "AROT_TARG_SP", CENTI],
  ["AROT_XY_ACC_MAX", "AROT_AS_ACC_MAX", CENTI],
  ["ALT_SLOPE_MIN", "GLIDE_SLOPE_MIN"],
  ["ALT_SLOPE_MAXHGT", "GLIDE_SLOPE_THR"],
  ["MAV_TELEM_DELAY", "TELEM_DELAY"],
];

/** Plane made the same move to SI one release cycle earlier. */
const PLANE_4_5: readonly Stem[] = [
  ["AIRSPEED_CRUISE", "TRIM_ARSPD_CM", CENTI],
  ["AIRSPEED_MIN", "ARSPD_FBW_MIN"],
  ["AIRSPEED_MAX", "ARSPD_FBW_MAX"],
  ["ROLL_LIMIT_DEG", "LIM_ROLL_CD", CENTI],
  ["PTCH_LIM_MAX_DEG", "LIM_PITCH_MAX", CENTI],
  ["PTCH_LIM_MIN_DEG", "LIM_PITCH_MIN", CENTI],
  ["PTCH_TRIM_DEG", "TRIM_PITCH_CD", CENTI],
  ["MIN_GROUNDSPEED", "MIN_GNDSPD_CM", CENTI],
  ["RTL_ALTITUDE", "ALT_HOLD_RTL", CENTI],
  ["CRUISE_ALT_FLOOR", "ALT_HOLD_FBWCM", CENTI],
  ["LAND_PITCH_DEG", "LAND_PITCH_CD", CENTI],
  ["Q_PILOT_SPD_UP", "Q_VELZ_MAX", CENTI],
  ["Q_PILOT_SPD_DN", "Q_VELZ_MAX_DN", CENTI],
  ["Q_PILOT_ACCEL_Z", "Q_ACCEL_Z", CENTI],
  ["Q_LAND_FINAL_SPD", "Q_LAND_SPEED", CENTI],
];

function renames(stems: readonly Stem[], until: string, current = "", previous = current): ParamRename[] {
  return stems.map(([name, before, previousPerCurrent]) => ({
    current: current + name,
    previous: previous + before,
    until,
    ...(previousPerCurrent ? { previousPerCurrent } : {}),
  }));
}

/** Newest previous name first where a parameter was renamed more than once. */
export const PARAM_RENAMES: readonly ParamRename[] = [
  ...renames(POSITION_JERK_DEV, "ArduPilot 4.7 development", "PSC_"),
  ...renames(POSITION_JERK_DEV, "ArduPilot 4.7 development", "Q_P_"),
  ...renames(POSITION_CONTROLLER, "ArduPilot 4.6", "PSC_"),
  ...renames(POSITION_CONTROLLER, "ArduPilot 4.6", "Q_P_"),
  ...renames(LOITER, "ArduPilot 4.6", "LOIT_"),
  ...renames(LOITER, "ArduPilot 4.6", "Q_LOIT_"),
  ...renames(ATTITUDE_LIMITS, "ArduPilot 4.6", "ATC_"),
  ...renames(ATTITUDE_LIMITS, "ArduPilot 4.6", "Q_A_"),
  ...renames([...WAYPOINT, ...WAYPOINT_PREFIX_ONLY], "ArduPilot 4.6", "WP_", "WPNAV_"),
  ...renames(WAYPOINT, "ArduPilot 4.6", "Q_WP_"),
  ...renames(NAMED, "ArduPilot 4.6"),
  ...renames(PLANE_4_5, "ArduPilot 4.4"),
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
  ...["X", "Y", "Z"].map((axis): ParamRename => ({
    current: `SENS_GPS0_OFF${axis}`, previous: `EKF2_GPS_POS_${axis}`, until: "PX4 1.17",
  })),
  { current: "BARO1_GND_PRESS", previous: "GND_ABS_PRESS", until: "ArduPilot 4.0" },
  { current: "BARO_GND_TEMP", previous: "GND_TEMP", until: "ArduPilot 4.0" },
  { current: "GPS1_TYPE", previous: "GPS_TYPE", until: "ArduPilot 4.5" },
  { current: "GPS2_TYPE", previous: "GPS_TYPE2", until: "ArduPilot 4.5" },
  { current: "GPS1_GNSS_MODE", previous: "GPS_GNSS_MODE", until: "ArduPilot 4.5" },
  { current: "GPS1_RATE_MS", previous: "GPS_RATE_MS", until: "ArduPilot 4.5" },
  { current: "GPS1_MB_TYPE", previous: "GPS_MB1_TYPE", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_X", previous: "GPS_POS1_X", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_Y", previous: "GPS_POS1_Y", until: "ArduPilot 4.5" },
  { current: "GPS1_POS_Z", previous: "GPS_POS1_Z", until: "ArduPilot 4.5" },
  { current: "GPS2_GNSS_MODE", previous: "GPS_GNSS_MODE2", until: "ArduPilot 4.5" },
  { current: "GPS2_RATE_MS", previous: "GPS_RATE_MS2", until: "ArduPilot 4.5" },
  { current: "GPS2_MB_TYPE", previous: "GPS_MB2_TYPE", until: "ArduPilot 4.5" },
  { current: "GPS2_POS_X", previous: "GPS_POS2_X", until: "ArduPilot 4.5" },
  { current: "GPS2_POS_Y", previous: "GPS_POS2_Y", until: "ArduPilot 4.5" },
  { current: "GPS2_POS_Z", previous: "GPS_POS2_Z", until: "ArduPilot 4.5" },
];

const BY_CURRENT = Map.groupBy(PARAM_RENAMES, (rename) => rename.current);
const BY_PREVIOUS = new Map(PARAM_RENAMES.map((rename) => [rename.previous, rename]));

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
  if (presentNames.has(name)) return { name, perCurrent: 1 };
  const rename = BY_CURRENT.get(name)?.find((r) => presentNames.has(r.previous));
  return rename ? { name: rename.previous, perCurrent: rename.previousPerCurrent ?? 1 } : { name, perCurrent: 1 };
}

/** Today's name for a parameter an older release reports under its previous one, and that release's units per current unit. */
export function currentParam(name: string): ResolvedParam {
  const rename = BY_PREVIOUS.get(name);
  return rename ? { name: rename.current, perCurrent: rename.previousPerCurrent ?? 1 } : { name, perCurrent: 1 };
}

/** Today's name for a parameter an older release reports under its previous one. */
export const currentParamName = (name: string): string => currentParam(name).name;

/** The names earlier releases gave a parameter, the newest first. */
export const previousParamNames = (name: string): string[] => BY_CURRENT.get(name)?.map((r) => r.previous) ?? [];

/** The names to read so that either spelling is found. */
export function withPreviousNames(names: readonly string[]): string[] {
  return names.flatMap((name) => [name, ...previousParamNames(name)]);
}
