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
  0: "True",
  1: "Equal",
  2: "Greater than",
  3: "Lower than",
  4: "Low",
  5: "Mid",
  6: "High",
  7: "And",
  8: "Or",
  9: "Xor",
  10: "Nand",
  11: "Nor",
  12: "Not",
  13: "Sticky",
  14: "Add",
  15: "Subtract",
  16: "Multiply",
  17: "Divide",
  18: "Set variable",
  19: "Increase variable",
  20: "Decrease variable",
  21: "Set port",
  22: "Override arming safety",
  23: "Override throttle scale",
  24: "Swap roll and yaw",
  25: "Set VTX power",
  26: "Invert roll",
  27: "Invert pitch",
  28: "Invert yaw",
  29: "Override throttle",
  30: "Set VTX band",
  31: "Set VTX channel",
  32: "Set OSD layout",
  33: "Sine",
  34: "Cosine",
  35: "Tangent",
  36: "Map input",
  37: "Map output",
  38: "Override RC channel",
  39: "Set heading target",
  40: "Modulus",
  41: "Override loiter radius",
  42: "Set profile",
  43: "Minimum",
  44: "Maximum",
  45: "Override axis angle",
  46: "Override axis rate",
  47: "Edge",
  48: "Delay",
  49: "Timer",
  50: "Delta",
  51: "Nearly equal",
  52: "LED pin PWM",
  53: "Disable GPS fix",
  54: "Reset compass calibration",
  55: "Set gimbal sensitivity",
  56: "Override lowest ground speed",
};

/** logicOperandType_e — where an operand's value comes from. */
export const LOGIC_OPERAND_TYPES: Record<number, string> = {
  0: "Value",
  1: "RC channel",
  2: "Flight reading",
  3: "Flight mode",
  4: "Condition",
  5: "Global variable",
  6: "Programming PID",
  7: "Mission",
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
