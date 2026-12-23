/**
 * Metadata for the parameters the MSP adapter defines over Betaflight's
 * configuration messages: names, limits and option names. Option names are the
 * firmware's own (cli/settings.c lookup tables).
 *
 * @module protocol/param-metadata/bf-virtual
 * @license GPL-3.0-only
 */

import { VIRTUAL_PARAMS } from "../msp/virtual-params";
import { BF_RC_CHANNELS } from "../msp/virtual-params/entries-hardware";
import { BF_HELP } from "./bf-virtual-help";
import type { ParamMetadata } from "./types";

const FILTER_TYPES = ["PT1", "BIQUAD", "PT2", "PT3"];
const OFF_ON = ["OFF", "ON"];
/** `rxFailsafeChannelMode_e`; only the four stick channels can be automatic. */
const RXFAIL = ["Automatic", "Hold", "Set"];
const RXFAIL_AUX = ["", "Hold", "Set"];
const TIMER_SOURCES = ["Since power on", "Total time armed", "Time since arming", "Since power on, then armed time", "Since launch"];

/** Option names by code, from 0. */
const OPTIONS: Record<string, readonly string[]> = {
  BF_GPS_PROVIDER: ["NMEA", "UBLOX", "MSP", "VIRTUAL", "DRONECAN"],
  BF_GPS_SBAS_MODE: ["AUTO", "EGNOS", "WAAS", "MSAS", "GAGAN", "NONE"],
  BF_GPS_AUTO_CONFIG: OFF_ON,
  BF_GPS_AUTO_BAUD: OFF_ON,
  BF_GPS_HOME_POINT_ONCE: OFF_ON,
  BF_GPS_USE_GALILEO: OFF_ON,
  BF_GPS_RESCUE_SANITY_CHECKS: ["OFF", "ON", "Failsafe only"],
  BF_GPS_RESCUE_ALLOW_ARMING_NO_FIX: OFF_ON,
  BF_GPS_RESCUE_ALTITUDE_MODE: ["Highest so far", "Fixed", "Current"],
  BF_BLACKBOX_DEVICE: ["NONE", "Onboard flash", "SD card", "Serial port"],
  BF_BLACKBOX_SAMPLE_RATE: ["1/1", "1/2", "1/4", "1/8", "1/16"],
  BF_VTX_PIT_MODE: OFF_ON,
  BF_VTX_LOW_POWER_DISARM: ["OFF", "ON", "Until first arm"],
  BF_MOTOR_USE_DSHOT_TELEMETRY: OFF_ON,
  BF_MOTOR_PWM_PROTOCOL: [
    "PWM", "ONESHOT125", "ONESHOT42", "MULTISHOT", "BRUSHED", "DSHOT150", "DSHOT300", "DSHOT600", "PROSHOT1000",
    "DISABLED", "DRONECAN",
  ],
  BF_MOTOR_PWM_INVERSION: OFF_ON,
  BF_MIXER: [
    "Not set", "Tricopter", "Quad +", "Quad X", "Bicopter", "Gimbal", "Y6", "Hex +", "Flying wing", "Y4", "Hex X", "Octo X8",
    "Octo flat +", "Octo flat X", "Airplane", "Heli 120°", "Heli 90°", "V-tail quad", "Hex H", "PPM to servo", "Dualcopter",
    "Singlecopter", "A-tail quad", "Custom", "Custom airplane", "Custom tri", "Quad X 1234", "Octo X8 +",
  ],
  BF_MIXER_YAW_REVERSED: OFF_ON,
  BF_VTX_TYPE: ["Not controllable", "RTC6705", "", "SmartAudio", "Tramp", "MSP"],
  BF_BATT_VOLTAGE_METER_SOURCE: ["NONE", "ADC", "ESC"],
  BF_BATT_CURRENT_METER_SOURCE: ["NONE", "ADC", "VIRTUAL", "ESC", "MSP"],
  BF_FS_PROCEDURE: ["Land", "Drop", "GPS rescue"],
  BF_FS_SWITCH_MODE: ["Stage 1", "Kill", "Stage 2"],
  BF_RATES_TYPE: ["BETAFLIGHT", "RACEFLIGHT", "KISS", "ACTUAL", "QUICK"],
  BF_THROTTLE_LIMIT_TYPE: ["OFF", "SCALE", "CLIP"],
  BF_GYRO_HARDWARE_LPF: ["NORMAL", "OPTION_1", "OPTION_2", "EXPERIMENTAL"],
  BF_GYRO_LPF_TYPE: FILTER_TYPES,
  BF_GYRO_LPF2_TYPE: FILTER_TYPES,
  BF_DTERM_LPF_TYPE: FILTER_TYPES,
  BF_DTERM_LPF2_TYPE: FILTER_TYPES,
  BF_ALIGN_MAG: ["Default", "0°", "90°", "180°", "270°", "0° flipped", "90° flipped", "180° flipped", "270° flipped", "Custom"],
  BF_BEEPER_DSHOT_TONE: ["", "1", "2", "3", "4", "5"],
  BF_ITERM_RELAX: ["OFF", "Roll and pitch", "Roll, pitch and yaw", "Roll and pitch, only while rising", "All axes, only while rising"],
  BF_ITERM_RELAX_TYPE: ["Gyro", "Sticks"],
  BF_TPA_MODE: ["P and D", "D", "P, D and S"],
  BF_SIMPLIFIED_PIDS_MODE: ["None", "Roll and pitch", "Roll, pitch and yaw"],
  BF_SIMPLIFIED_DTERM_FILTER: OFF_ON,
  BF_SIMPLIFIED_GYRO_FILTER: OFF_ON,
  BF_OSD_UNITS: ["Imperial", "Metric", "British"],
  BF_OSD_STICK_OVERLAY: ["", "Mode 1", "Mode 2", "Mode 3", "Mode 4"],
  BF_OSD_TIMER1_SOURCE: TIMER_SOURCES,
  BF_OSD_TIMER2_SOURCE: TIMER_SOURCES,
  BF_OSD_TIMER1_PRECISION: ["Seconds", "Hundredths", "Tenths"],
  BF_OSD_TIMER2_PRECISION: ["Seconds", "Hundredths", "Tenths"],
  ...Object.fromEntries(Array.from({ length: BF_RC_CHANNELS }, (_, i) => [`BF_RXFAIL${i + 1}_MODE`, i < 4 ? RXFAIL : RXFAIL_AUX])),
};

/** Bits of the two masks: `features_e` and `beeperMode_e`, where a set beeper bit mutes the sound. */
export const BF_FEATURES: Readonly<Record<number, string>> = {
  0: "PPM receiver", 2: "In-flight level calibration", 3: "Serial receiver", 4: "Motor stop", 5: "Servo tilt", 6: "Software serial",
  7: "GPS", 9: "Rangefinder", 10: "Telemetry", 12: "3D mode", 13: "Parallel PWM receiver", 14: "MSP receiver", 15: "Analog RSSI",
  16: "LED strip", 17: "Dashboard display", 18: "On-screen display", 20: "Channel forwarding", 21: "Transponder", 22: "Airmode", 25: "SPI receiver", 27: "ESC sensor", 28: "Anti-gravity", 29: "Dynamic filter",
};
export const BF_BEEPS: Readonly<Record<number, string>> = {
  0: "Gyro calibrated", 1: "Receiver lost", 2: "Failsafe landing", 3: "Disarming", 4: "Arming", 5: "Arming with GPS fix",
  6: "Battery critical", 7: "Battery low", 8: "GPS status", 9: "Switch beeper", 10: "Accelerometer calibrated",
  11: "Accelerometer calibration failed", 12: "Ready", 13: "Multi beeps", 14: "Disarm repeat", 15: "Armed", 16: "Start-up", 17: "On USB power",
  18: "Blackbox erased", 19: "Crash flip", 20: "Camera menu open", 21: "Camera menu closed", 22: "RC smoothing failed",
};
/** The sounds the motors can make as well. */
export const BF_MOTOR_BEEPS: Readonly<Record<number, string>> = { 1: BF_BEEPS[1], 9: BF_BEEPS[9] };
/** `osd_stats_e`: what the screen after a flight lists. */
export const BF_OSD_STATS: Readonly<Record<number, string>> = Object.fromEntries([
  "Date and time", "Timer 1", "Timer 2", "Highest speed", "Furthest distance", "Lowest voltage", "Final voltage", "Voltage now", "Weakest signal",
  "Highest current", "Capacity used", "Greatest height", "Blackbox space", "Blackbox log number", "Highest g-force", "Hottest speed controller",
  "Highest motor speed", "Lowest link quality", "Distance flown", "Strongest vibration", "Flights in total", "Time in total", "Distance in total",
  "Weakest signal in dBm", "Energy used", "Worst signal to noise", "Best three laps in a row", "Best lap", "Time at full throttle",
  "Times at full throttle", "Average throttle",
].entries());
const MASKS: Record<string, Readonly<Record<number, string>>> = {
  BF_FEATURE_MASK: BF_FEATURES, BF_BEEPER_DISABLED_MASK: BF_BEEPS, BF_BEEPER_DSHOT_CONDITIONS_MASK: BF_MOTOR_BEEPS, BF_OSD_STATS,
};

/** Read once, when the board starts: outputs, loop rates, drivers and what the features set up. */
const AT_START: ReadonlySet<string> = new Set([
  "BF_FEATURE_MASK", "BF_MOTOR_PWM_PROTOCOL", "BF_MOTOR_PWM_RATE", "BF_MOTOR_PWM_INVERSION", "BF_MOTOR_USE_DSHOT_TELEMETRY",
  "BF_GYRO_SYNC_DENOM", "BF_PID_PROCESS_DENOM", "BF_GYRO_HARDWARE_LPF", "BF_GYRO_TO_USE", "BF_RPM_NOTCH_HARMONICS", "BF_RPM_NOTCH_MIN_HZ",
  "BF_GPS_PROVIDER", "BF_GPS_SBAS_MODE", "BF_GPS_AUTO_CONFIG", "BF_GPS_AUTO_BAUD", "BF_GPS_USE_GALILEO",
  "BF_MIXER", "BF_MIXER_YAW_REVERSED", "BF_ALIGN_BOARD_ROLL", "BF_ALIGN_BOARD_PITCH", "BF_ALIGN_BOARD_YAW",
  "BF_ALIGN_MAG", "BF_ALIGN_MAG_ROLL", "BF_ALIGN_MAG_PITCH", "BF_ALIGN_MAG_YAW",
  "BF_BLACKBOX_DEVICE", "BF_BATT_VOLTAGE_METER_SOURCE", "BF_BATT_CURRENT_METER_SOURCE",
]);

const metadata = new Map<string, ParamMetadata>();
for (const [name, def] of VIRTUAL_PARAMS) {
  const options = OPTIONS[name];
  metadata.set(name, {
    name,
    humanName: def.description ?? "",
    description: BF_HELP[name] ?? "",
    valueType: def.type === "float" ? "float" : def.type,
    ...(def.min !== undefined && def.max !== undefined && { range: { min: def.min, max: def.max } }),
    ...(options && { values: new Map(options.flatMap((label, code) => (label ? [[code, label] as const] : []))) }),
    ...(MASKS[name] && { bitmask: new Map(Object.entries(MASKS[name]).map(([bit, label]) => [Number(bit), label])) }),
    ...(def.readOnly && { readOnly: true }),
    ...(AT_START.has(name) && { rebootRequired: true }),
  });
}

// vtxDevType_e keeps its last code for "nothing answered".
metadata.get("BF_VTX_TYPE")?.values?.set(255, "None detected");

export const BF_VIRTUAL_METADATA: ReadonlyMap<string, ParamMetadata> = metadata;
