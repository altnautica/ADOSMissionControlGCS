/**
 * @module fc/inav/programming/programming-constants
 * @description iNav Programming framework vocabulary — logic-condition
 * operations and operand-source types, matching the firmware enums
 * (logicOperation_e, logicOperandType_e). Values 0..56 for operations
 * (57 is the LAST sentinel, not an operation); operand types 0..7.
 * @license GPL-3.0-only
 */

/** logicOperation_e — operation applied to operands A and B. */
export const LOGIC_OPERATIONS: Record<number, string> = {
  0: "TRUE",
  1: "EQUAL",
  2: "GREATER_THAN",
  3: "LOWER_THAN",
  4: "LOW",
  5: "MID",
  6: "HIGH",
  7: "AND",
  8: "OR",
  9: "XOR",
  10: "NAND",
  11: "NOR",
  12: "NOT",
  13: "STICKY",
  14: "ADD",
  15: "SUB",
  16: "MUL",
  17: "DIV",
  18: "GVAR_SET",
  19: "GVAR_INC",
  20: "GVAR_DEC",
  21: "PORT_SET",
  22: "OVERRIDE_ARMING_SAFETY",
  23: "OVERRIDE_THROTTLE_SCALE",
  24: "SWAP_ROLL_YAW",
  25: "SET_VTX_POWER_LEVEL",
  26: "INVERT_ROLL",
  27: "INVERT_PITCH",
  28: "INVERT_YAW",
  29: "OVERRIDE_THROTTLE",
  30: "SET_VTX_BAND",
  31: "SET_VTX_CHANNEL",
  32: "SET_OSD_LAYOUT",
  33: "SIN",
  34: "COS",
  35: "TAN",
  36: "MAP_INPUT",
  37: "MAP_OUTPUT",
  38: "RC_CHANNEL_OVERRIDE",
  39: "SET_HEADING_TARGET",
  40: "MODULUS",
  41: "LOITER_OVERRIDE",
  42: "SET_PROFILE",
  43: "MIN",
  44: "MAX",
  45: "FLIGHT_AXIS_ANGLE_OVERRIDE",
  46: "FLIGHT_AXIS_RATE_OVERRIDE",
  47: "EDGE",
  48: "DELAY",
  49: "TIMER",
  50: "DELTA",
  51: "APPROX_EQUAL",
  52: "LED_PIN_PWM",
  53: "DISABLE_GPS_FIX",
  54: "RESET_MAG_CALIBRATION",
  55: "SET_GIMBAL_SENSITIVITY",
  56: "OVERRIDE_MIN_GROUND_SPEED",
};

/** logicOperandType_e — where an operand's value comes from. */
export const LOGIC_OPERAND_TYPES: Record<number, string> = {
  0: "VALUE",
  1: "RC_CHANNEL",
  2: "FLIGHT",
  3: "FLIGHT_MODE",
  4: "LOGIC_CONDITION",
  5: "GVAR",
  6: "PROGRAMMING_PID",
  7: "WAYPOINTS",
};

export const LOGIC_OPERATION_OPTIONS = Object.entries(LOGIC_OPERATIONS).map(([k, v]) => ({
  value: k,
  label: v,
}));

export const LOGIC_OPERAND_TYPE_OPTIONS = Object.entries(LOGIC_OPERAND_TYPES).map(([k, v]) => ({
  value: k,
  label: v,
}));

/** logicFlightOperands_e, in code order, with the unit the firmware compares in. */
const FLIGHT_VALUES: readonly string[] = [
  "Armed time (s)", "Home distance (m)", "Trip distance (m)", "RSSI (%)", "Battery voltage (0.01 V)", "Cell voltage (0.01 V)",
  "Current (0.01 A)", "Used capacity (mAh)", "Satellites", "Ground speed (cm/s)", "3D speed (cm/s)", "Airspeed (cm/s)",
  "Altitude (cm)", "Vertical speed (cm/s)", "Throttle (%)", "Roll (°)", "Pitch (°)", "Armed", "Auto launch active",
  "Altitude controlled", "Position controlled", "Emergency landing", "Returning home", "Landing", "Failsafe active",
  "Stabilized roll", "Stabilized pitch", "Stabilized yaw", "3D home distance (m)", "Uplink quality", "Uplink SNR (dB)",
  "GPS fix", "Loiter radius (cm)", "Control profile", "Battery cells", "Height above ground trusted", "Height above ground (cm)",
  "Rangefinder (cm)", "Mixer profile", "Mixer transition active", "Heading (°)", "Autoland phase", "Battery profile",
  "Flown loiter radius (cm)", "Downlink quality", "Uplink RSSI (dBm)", "Minimum ground speed (m/s)", "Wind speed (cm/s)",
  "Wind direction (°)", "Wind against heading (°)",
];

/** logicFlightModeOperands_e, in code order. */
const FLIGHT_MODES: readonly string[] = [
  "Failsafe", "Manual", "Return home", "Position hold", "Cruise", "Altitude hold", "Angle", "Horizon", "Airmode", "User 1", "User 2",
  "Course hold", "User 3", "User 4", "Acro", "Waypoint mission", "Angle hold",
];

/** logicWaypointOperands_e, in code order. */
const WAYPOINT_VALUES: readonly string[] = [
  "Flying a mission", "Waypoint number", "Waypoint action", "Next waypoint action", "Distance to waypoint (m)",
  "Distance from last waypoint (m)", "User action 1", "User action 2", "User action 3", "User action 4",
  "User action 1 at next", "User action 2 at next", "User action 3 at next", "User action 4 at next",
];

const named = (names: readonly string[]) => names.map((label, code) => ({ value: String(code), label }));
const numbered = (prefix: string, first: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ value: String(first + i), label: `${prefix} ${first + i}` }));

/** What an operand of each type can name. A plain value has no list. */
export const OPERAND_VALUE_OPTIONS: Readonly<Record<number, readonly { value: string; label: string }[]>> = {
  1: numbered("CH", 1, 34),
  2: named(FLIGHT_VALUES),
  3: named(FLIGHT_MODES),
  4: numbered("LC", 0, 64),
  5: numbered("GVAR", 0, 8),
  6: numbered("PID", 0, 4),
  7: named(WAYPOINT_VALUES),
};
