/**
 * @module fc/pages/bf-filters
 * @description Betaflight's gyro and D-term filters. The D-term ones belong to the
 * PID profile picked in the title row.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { BfPidProfile } from "@/components/fc/workbench/ProfilePicker";
import { hertz, percent } from "./inav-units";
import { ordered } from "./ordered";
const FilterVisual = dynamic(() => import("@/components/fc/visuals/FilterVisual").then((m) => m.FilterVisual), { ssr: false });

/** What the flight controller switches off by itself when it stores the settings. */
const pairs = ordered([
  { below: "BF_GYRO_LPF_DYN_MIN_HZ", above: "BF_GYRO_LPF_DYN_MAX_HZ" },
  { below: "BF_DTERM_LPF_DYN_MIN_HZ", above: "BF_DTERM_LPF_DYN_MAX_HZ" },
  { below: "BF_DYN_NOTCH_MIN_HZ", above: "BF_DYN_NOTCH_MAX_HZ" },
  { below: "BF_GYRO_NOTCH_CUTOFF", above: "BF_GYRO_NOTCH_HZ", strict: true, offAt: 0, says: "notchCutoffBelowCentre" },
  { below: "BF_GYRO_NOTCH2_CUTOFF", above: "BF_GYRO_NOTCH2_HZ", strict: true, offAt: 0, says: "notchCutoffBelowCentre" },
  { below: "BF_DTERM_NOTCH_CUTOFF", above: "BF_DTERM_NOTCH_HZ", strict: true, offAt: 0, says: "notchCutoffBelowCentre" },
]);

export const bfFiltersPage: FcPageSpec = {
  id: "bf-filters",
  title: "filters",
  help: "filtersHelp",
  visual: FilterVisual,
  actions: BfPidProfile,
  problem: pairs,
  search: ["gyro", "notch", "low pass", "vibration", "dterm", "rpm filter", "slider"],
  groups: [
    {
      id: "sliders", title: "filterSliders", help: "filterSlidersHelp",
      fields: [
        { param: "BF_SIMPLIFIED_GYRO_FILTER", label: "gyroSlider" },
        { ...percent("BF_SIMPLIFIED_GYRO_FILTER_MULTIPLIER", "gyroCutoffs"), kind: "slider", showWhen: (v) => v.get("BF_SIMPLIFIED_GYRO_FILTER") === 1 },
        { param: "BF_SIMPLIFIED_DTERM_FILTER", label: "dtermSlider" },
        { ...percent("BF_SIMPLIFIED_DTERM_FILTER_MULTIPLIER", "dtermCutoffs"), kind: "slider", showWhen: (v) => v.get("BF_SIMPLIFIED_DTERM_FILTER") === 1 },
      ],
    },
    {
      id: "gyro", title: "gyroLowPass", help: "gyroLowPassHelp",
      fields: [
        hertz("BF_GYRO_LPF_DYN_MIN_HZ", "lowestCutoff"), hertz("BF_GYRO_LPF_DYN_MAX_HZ", "highestCutoff"),
        hertz("BF_GYRO_LPF_HZ", "fixedCutoff"), { param: "BF_GYRO_LPF_TYPE", label: "filterType" },
        hertz("BF_GYRO_LPF2_HZ", "secondCutoff"), { param: "BF_GYRO_LPF2_TYPE", label: "secondType" },
        { param: "BF_GYRO_HARDWARE_LPF", label: "hardwareFilter" },
      ],
    },
    {
      id: "rpm", title: "rpmFilter", help: "rpmFilterHelp",
      fields: [{ param: "BF_RPM_NOTCH_HARMONICS", label: "harmonics" }, hertz("BF_RPM_NOTCH_MIN_HZ", "lowestFrequency"), { param: "BF_MOTOR_USE_DSHOT_TELEMETRY", label: "motorTelemetry" }],
    },
    {
      id: "dynamic-notch", title: "dynamicNotch", help: "dynamicNotchHelp",
      fields: [{ param: "BF_DYN_NOTCH_COUNT", label: "notchCount" }, { param: "BF_DYN_NOTCH_Q", label: "notchQ" }, hertz("BF_DYN_NOTCH_MIN_HZ", "lowestFrequency"), hertz("BF_DYN_NOTCH_MAX_HZ", "highestFrequency")],
    },
    {
      id: "gyro-notches", title: "fixedNotches", help: "fixedNotchesHelp",
      fields: [hertz("BF_GYRO_NOTCH_HZ", "notch1Center"), hertz("BF_GYRO_NOTCH_CUTOFF", "notch1Cutoff"), hertz("BF_GYRO_NOTCH2_HZ", "notch2Center"), hertz("BF_GYRO_NOTCH2_CUTOFF", "notch2Cutoff")],
    },
    {
      id: "dterm", title: "dtermFilter",
      fields: [
        hertz("BF_DTERM_LPF_DYN_MIN_HZ", "lowestCutoff"), hertz("BF_DTERM_LPF_DYN_MAX_HZ", "highestCutoff"),
        hertz("BF_DTERM_LPF_HZ", "fixedCutoff"), { param: "BF_DTERM_LPF_TYPE", label: "filterType" },
        hertz("BF_DTERM_LPF2_HZ", "secondCutoff"), { param: "BF_DTERM_LPF2_TYPE", label: "secondType" },
        hertz("BF_DTERM_NOTCH_HZ", "notch1Center"), hertz("BF_DTERM_NOTCH_CUTOFF", "notch1Cutoff"),
        hertz("BF_YAW_LPF_HZ", "yawCutoff"),
      ],
    },
  ],
};
