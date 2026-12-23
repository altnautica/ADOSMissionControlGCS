/**
 * @module fc/pages/notch
 * @description The gyro filters: a low-pass that removes everything above its frequency,
 * and notches that follow the motors.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const FilterVisual = dynamic(() => import("@/components/fc/visuals/FilterVisual").then((m) => m.FilterVisual), { ssr: false });

const NOTCH = [
  ["MODE", "notchTracking"], ["FREQ", "notchFrequency"], ["BW", "notchBandwidth"], ["ATT", "notchDepth"],
  ["REF", "notchReference"], ["HMNCS", "notchHarmonics"], ["FM_RAT", "notchMinRatio"], ["OPTS", "notchOptions"],
] as const;
const notch = (prefix: string): FcFieldSpec[] => [
  { param: `${prefix}_ENABLE`, label: "enabled" },
  ...NOTCH.map(([stem, label]) => ({ param: `${prefix}_${stem}`, label })),
];
const fixed = (n: number): FcFieldSpec[] => [
  { param: `IMU_GYRO_NF${n}_FRQ`, label: "notchFrequency" }, { param: `IMU_GYRO_NF${n}_BW`, label: "notchBandwidth" },
];

export const notchPage: FcPageSpec = {
  id: "notch",
  title: "filters",
  help: "filtersHelp",
  visual: FilterVisual,
  search: ["harmonic notch", "vibration", "low pass", "fft", "gyro filter"],
  groups: [
    { id: "low-pass", title: "lowPass", firmware: ["ardupilot"], fields: fields("INS_GYRO_FILTER", "INS_ACCEL_FILTER") },
    { id: "first", title: "notch1", help: "notchHelp", firmware: ["ardupilot"], fields: notch("INS_HNTCH") },
    { id: "second", title: "notch2", firmware: ["ardupilot"], fields: notch("INS_HNTC2") },
    {
      id: "fft", title: "inflightFft", help: "inflightFftHelp", firmware: ["ardupilot"],
      fields: [
        // The metadata calls every one of them advanced, which would fold none.
        { param: "FFT_ENABLE", label: "enabled", advanced: false },
        ...fields("FFT_MINHZ", "FFT_MAXHZ", "FFT_HMNC_PEAK").map((f) => ({ ...f, advanced: false })),
        { param: "FFT_FREQ_HOVER", unit: "Hz", advanced: true },
        { param: "FFT_BW_HOVER", unit: "Hz", advanced: true },
        { param: "FFT_THR_REF", advanced: true },
        ...fields("FFT_WINDOW_SIZE", "FFT_WINDOW_OLAP", "FFT_NUM_FRAMES", "FFT_SAMPLE_MODE", "FFT_OPTIONS").map((f) => ({ ...f, advanced: true })),
        { param: "FFT_SNR_REF", unit: "dB", advanced: true },
        { param: "FFT_ATT_REF", unit: "dB", advanced: true },
        { param: "FFT_HMNC_FIT", unit: "%", advanced: true },
      ],
      match: /^FFT_/,
    },

    { id: "px4-low-pass", title: "lowPass", firmware: ["px4"], fields: fields("IMU_GYRO_CUTOFF", "IMU_DGYRO_CUTOFF", "IMU_ACCEL_CUTOFF", "IMU_GYRO_RATEMAX") },
    { id: "px4-dynamic", title: "dynamicNotch", help: "dynamicNotchHelp", firmware: ["px4"], match: /^IMU_GYRO_DNF_/ },
    { id: "px4-first", title: "notch1", firmware: ["px4"], fields: fixed(0) },
    { id: "px4-second", title: "notch2", firmware: ["px4"], fields: fixed(1) },
    { id: "px4-fft", title: "inflightFft", help: "inflightFftHelp", firmware: ["px4"], match: /^IMU_GYRO_FFT_/ },
  ],
};
