/**
 * @module fc/workbench/field-units
 * @description The unit a setting is shown in. Firmware documents some values
 * in units nobody reads (centidegrees, deciseconds), writes the unit into the
 * name, or leaves it out; here each one has a unit an operator knows and the
 * factor that turns the stored value into it.
 * @license GPL-3.0-only
 */

import { INAV_UNITS } from "./inav-field-units";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

export interface ShownUnit {
  unit: string | undefined;
  /** Shown value per stored value. */
  scale: number;
}

/** Units as an operator reads them; a `fraction` says nothing. */
const UNITS: Readonly<Record<string, string | undefined>> = {
  mGauss: "mG", Gauss: "G", gauss: "G", "gauss/s": "G/s", "Gauss/s": "G/s", "mGauss/A": "mG/A", gravities: "g", g0: "g",
  fraction: undefined, normalized_thrust: undefined, PWM: "µs", us: "µs", Ohm: "Ω", deg: "°", degC: "°C", celcius: "°C",
  RPM: "rpm", litres: "L", "m.m": "m²", "m.m/s/s": "m²/s²", "kg/m/m": "kg/m²", "kg/m/m/m": "kg/m³", "1/s/sqrt(Hz)": "1/s/√Hz",
};

/** Parts of a unit, shown as the whole one, and shares of 1, shown in percent. */
const PARTS: Readonly<Record<string, ShownUnit>> = {
  cdeg: { unit: "°", scale: 0.01 },
  cm: { unit: "m", scale: 0.01 },
  "cm/s": { unit: "m/s", scale: 0.01 },
  "cm/s/s": { unit: "m/s²", scale: 0.01 },
  cs: { unit: "s", scale: 0.01 },
  ds: { unit: "s", scale: 0.1 },
  "d%": { unit: "%", scale: 0.1 },
  norm: { unit: "%", scale: 100 },
};

/** Units as names spell them, in brackets at the end. */
const SPELLED: Readonly<Record<string, string>> = {
  "metres/sec": "m/s", "metres/sec^2": "m/s/s", "m/s^2": "m/s/s", "m/s^3": "m/s/s/s", "radians/sec": "rad/s", "gauss/s": "Gauss/s",
  sec: "s", "in seconds": "s", msec: "ms", "centi-sec": "cs", "µs": "us", "unit: min": "min",
  "m/s": "m/s", ms: "ms", Watts: "W", percentage: "%", "in %": "%", "in kibibytes": "KiB",
};

const unit = (text: string, scale = 1): ShownUnit => ({ unit: text, scale });

/** Settings the metadata gives no unit, or the wrong one. */
const BY_NAME: Readonly<Record<string, ShownUnit>> = {
  AHRS_ORIG_ALT: unit("m"),
  AHRS_ORIG_LAT: unit("°"),
  AHRS_ORIG_LON: unit("°"),
  ATC_ANG_LIM_TC: unit("s"),
  // Below 0 it is no share: the critical battery level counts.
  COM_ARM_BAT_MIN: { unit: undefined, scale: 1 },
  EKF2_NOAID_TOUT: unit("s", 1e-6),
  // The one stream rate whose documentation leaves it out.
  ...Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`MAV${i + 1}_EXTRA2`, unit("Hz")])),
  FW_ACRO_X_MAX: unit("°/s"),
  FW_ACRO_Y_MAX: unit("°/s"),
  FW_ACRO_Z_MAX: unit("°/s"),
  FW_THR_ASPD_MAX: unit("%", 100),
  FW_THR_ASPD_MIN: unit("%", 100),
  FW_THR_SLEW_MAX: unit("%/s", 100),
  FW_T_ALT_TC: unit("s"),
  FW_T_F_ALT_ERR: unit("m"),
  FW_T_STE_R_TC: unit("s"),
  FW_T_TAS_TC: unit("s"),
  GPS_UBX_BAUD2: unit("baud"),
  // A number of steps, not a pulse.
  JS_LIGHTS_STEPS: { unit: undefined, scale: 1 },
  OA_BR_CONT_ANGLE: unit("°"),
  // From 0 to 1 since the vertical controller went to metres.
  PSC_D_ACC_IMAX: unit("%", 100),
  PSC_D_ACC_PDMX: unit("%", 100),
  PSC_D_VEL_IMAX: unit("m/s²"),
  Q_A_ANG_LIM_TC: unit("s"),
  Q_P_D_ACC_IMAX: unit("%", 100),
  Q_P_D_ACC_PDMX: unit("%", 100),
  Q_P_D_VEL_IMAX: unit("m/s²"),
  RTL_LOIT_TIME: unit("s", 0.001),
  SOAR_CRSE_ARSPD: unit("m/s"),
  SOAR_MAX_DRIFT: unit("m"),
  SOAR_MAX_RADIUS: unit("m"),
  SOAR_THML_ARSPD: unit("m/s"),
  SOAR_THML_FLAP: unit("%"),
  WINCH_RATE_DN: unit("m/s"),
  WINCH_RATE_UP: unit("m/s"),
};

const BRACKETS = /\s*\(([^()]+)\)\.?$/;

/** The unit a name ends with: "m/s/s" of "Vertical Acceleration Limit (metres/sec^2)". */
function spelledUnit(name: string): string | undefined {
  const text = BRACKETS.exec(name)?.[1];
  return text === undefined ? undefined : SPELLED[text];
}

/** The name without the unit it ends with. */
export const withoutUnit = (name: string, units: string | undefined): string => {
  const spelled = spelledUnit(name);
  const said = spelled !== undefined || (units !== undefined && BRACKETS.exec(name)?.[1] === units);
  return said ? name.replace(BRACKETS, "") : name;
};

function unitText(units: string): string | undefined {
  if (units in UNITS) return UNITS[units];
  return units.replace("/s/s/s", "/s³").replace("/s/s", "/s²").replaceAll("^2", "²").replaceAll("^3", "³")
    .replace("sqrt(Hz)", "√Hz").replace(/^deg\//, "°/");
}

/** How a parameter's value is shown when its page does not say. */
export function shownUnit(param: string, meta: ParamMetadata | undefined): ShownUnit {
  const named = BY_NAME[param] ?? INAV_UNITS[param];
  if (named) return named;
  const units = meta?.units ?? (meta?.humanName ? spelledUnit(meta.humanName) : undefined);
  return units === undefined ? { unit: undefined, scale: 1 } : PARTS[units] ?? { unit: unitText(units), scale: 1 };
}
