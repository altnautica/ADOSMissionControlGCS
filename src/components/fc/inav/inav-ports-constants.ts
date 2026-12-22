/**
 * @module fc/inav/inav-ports-constants
 * @description iNav serial port functions (serialPortFunction_e) and baud
 * index table. The two firmwares share only some function bits: iNav numbers
 * MAVLink, IBUS, Tramp and everything above bit 13 differently, and its baud
 * table starts at 1200.
 * @license GPL-3.0-only
 */

import { BF_SERIAL_FUNCTIONS } from "../betaflight/bf-ports-constants";

/** Bits that mean the same on both firmwares. */
const SHARED_BITS: ReadonlySet<number> = new Set([0, 1, 3, 4, 5, 6, 7, 11]);

export const INAV_SERIAL_FUNCTIONS: ReadonlyArray<{ bit: number; label: string }> = [
  ...BF_SERIAL_FUNCTIONS.filter(({ bit }) => SHARED_BITS.has(bit)),
  { bit: 8, label: "MAVLink telemetry" },
  { bit: 9, label: "IBUS telemetry" },
  { bit: 10, label: "RCDevice" },
  { bit: 12, label: "VTX (Tramp)" },
  { bit: 14, label: "Optical flow" },
  { bit: 15, label: "Debug log" },
].sort((a, b) => a.bit - b.bit);

export const INAV_SERIAL_FUNCTIONS_EXTENDED: ReadonlyArray<{ bit: number; label: string }> = [
  { bit: 16, label: "Rangefinder" },
  { bit: 17, label: "VTX (FFPV)" },
  { bit: 18, label: "ESC serial" },
  { bit: 19, label: "SIM telemetry" },
  { bit: 20, label: "FrSky OSD" },
  { bit: 21, label: "DJI HD OSD" },
  { bit: 22, label: "Servo serial" },
  { bit: 23, label: "SmartPort master" },
  { bit: 25, label: "MSP DisplayPort" },
  { bit: 26, label: "Gimbal" },
  { bit: 27, label: "Gimbal head tracker" },
];

export const INAV_BAUD_RATES: readonly string[] = [
  "Auto", "1200", "2400", "4800", "9600", "19200", "38400", "57600", "115200", "230400",
  "250000", "460800", "921600", "1000000", "1500000", "2000000", "2470000",
];
