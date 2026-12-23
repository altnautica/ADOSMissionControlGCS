/**
 * @module fc/msp/adjustment-functions
 * @description What an in-flight adjustment can change, in `adjustmentFunction_e`
 * order. Betaflight and iNav number them differently, so each has its own list:
 * the position is the code written to the vehicle.
 * @license GPL-3.0-only
 */

export const BF_ADJUSTMENTS = [
  "None", "RC rate", "RC expo", "Throttle expo", "Pitch and roll rate", "Yaw rate", "Pitch and roll P", "Pitch and roll I",
  "Pitch and roll D", "Yaw P", "Yaw I", "Yaw D", "Rate profile", "Pitch rate", "Roll rate", "Pitch P", "Pitch I", "Pitch D",
  "Roll P", "Roll I", "Roll D", "Yaw RC rate", "Pitch and roll feedforward", "Feedforward transition", "Horizon strength",
  "Roll RC rate", "Pitch RC rate", "Roll RC expo", "Pitch RC expo", "PID audio", "Pitch feedforward", "Roll feedforward",
  "Yaw feedforward", "OSD profile", "LED profile",
] as const;

export const INAV_ADJUSTMENTS = [
  "None", "RC rate", "RC expo", "Throttle expo", "Pitch and roll rate", "Yaw rate", "Pitch and roll P", "Pitch and roll I",
  "Pitch and roll D", "Pitch and roll feedforward", "Pitch P", "Pitch I", "Pitch D", "Pitch feedforward", "Roll P", "Roll I",
  "Roll D", "Roll feedforward", "Yaw P", "Yaw I", "Yaw D", "Yaw feedforward", "Unused", "Pitch rate", "Roll rate", "Yaw expo",
  "Manual expo", "Manual yaw expo", "Manual pitch and roll rate", "Manual roll rate", "Manual pitch rate", "Manual yaw rate",
  "Cruise throttle", "Pitch to throttle", "Board roll", "Board pitch", "Level P", "Level I", "Level D", "Position XY P",
  "Position XY I", "Position XY D", "Position Z P", "Position Z I", "Position Z D", "Heading P", "Velocity XY P",
  "Velocity XY I", "Velocity XY D", "Velocity Z P", "Velocity Z I", "Velocity Z D", "Throttle down pitch", "VTX power",
  "Throttle PID attenuation", "Attenuation breakpoint", "Navigation smoothness", "Attenuation time constant", "Level trim",
  "Mission number", "Altitude response",
] as const;

/** iNav's MAX_SIMULTANEOUS_ADJUSTMENT_COUNT: of the adjustments that share a number only the first active one works. */
export const INAV_ADJUSTERS = 4;
