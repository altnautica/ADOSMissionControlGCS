/**
 * @module fc/pid/pid-presets
 * @description Starting points for ArduCopter's rate gains. PX4 scales its
 * gains differently, so they are not offered there.
 * @license GPL-3.0-only
 */

export interface PidPreset {
  /** `fcPanels.pidTools.preset.*` key. */
  id: string;
  values: Record<string, number>;
}

export const COPTER_PRESETS: PidPreset[] = [
  {
    id: "conservative",
    values: {
      ATC_RAT_RLL_P: 0.05, ATC_RAT_RLL_I: 0.05, ATC_RAT_RLL_D: 0.002,
      ATC_RAT_PIT_P: 0.05, ATC_RAT_PIT_I: 0.05, ATC_RAT_PIT_D: 0.002,
      ATC_RAT_YAW_P: 0.18, ATC_RAT_YAW_I: 0.018, ATC_RAT_YAW_D: 0.0,
    },
  },
  {
    id: "default",
    values: {
      ATC_RAT_RLL_P: 0.135, ATC_RAT_RLL_I: 0.135, ATC_RAT_RLL_D: 0.004,
      ATC_RAT_PIT_P: 0.135, ATC_RAT_PIT_I: 0.135, ATC_RAT_PIT_D: 0.004,
      ATC_RAT_YAW_P: 0.18, ATC_RAT_YAW_I: 0.018, ATC_RAT_YAW_D: 0.0,
    },
  },
  {
    id: "aggressive",
    values: {
      ATC_RAT_RLL_P: 0.25, ATC_RAT_RLL_I: 0.25, ATC_RAT_RLL_D: 0.008,
      ATC_RAT_PIT_P: 0.25, ATC_RAT_PIT_I: 0.25, ATC_RAT_PIT_D: 0.008,
      ATC_RAT_YAW_P: 0.3, ATC_RAT_YAW_I: 0.03, ATC_RAT_YAW_D: 0.0,
    },
  },
];
