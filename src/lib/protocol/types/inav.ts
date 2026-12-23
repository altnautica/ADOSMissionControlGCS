/**
 * iNav domain types: the decoded shapes of iNav MSP responses, shared by the
 * decoders, the adapter and the configuration panels.
 *
 * @module protocol/types/inav
 */

export interface INavWaypoint {
  number: number;
  action: number;
  lat: number;
  lon: number;
  altitude: number;
  p1: number;
  p2: number;
  p3: number;
  flag: number;
}

export interface INavStatus {
  cycleTime: number;
  i2cErrors: number;
  sensors: number;
  averageLoadPercent: number;
  /** Low nibble = config profile, high nibble = battery profile. */
  profiles: number;
  armingFlags: number;
}

export interface INavMisc2 {
  onTime: number;
  flyTime: number;
  lastArmTime: number;
  totalArmTime: number;
  flags: number;
}

export interface INavSafehome {
  index: number;
  enabled: boolean;
  lat: number;
  lon: number;
}

export interface INavAnalog {
  flags: number;
  /** batteryState_e: 0 OK, 1 warning, 2 critical, 3 not present. */
  batteryState: number;
  cellCount: number;
  /** Pack voltage in volts. */
  voltage: number;
  /** Current draw in amps. */
  amperage: number;
  /** Power draw in watts. */
  powerW: number;
  mAhDrawn: number;
  mWhDrawn: number;
  /** Remaining capacity in the battery profile's unit (mAh or mWh). */
  remainingCapacity: number;
  /** The FC's state-of-charge estimate in percent; null when no battery is present. */
  batteryPercent: number | null;
  /** Raw RSSI, 0-1023. */
  rssi: number;
}

export interface INavMisc {
  midrc: number;
  minthrottle: number;
  maxthrottle: number;
  mincommand: number;
  failsafeThrottle: number;
  gpsProvider: number;
  gpsBaudrateIdx: number;
  gpsUbxSbas: number;
  multiwiiCurrentOutput: number;
  rssiChannel: number;
  placeholder: number;
  magDeclination: number;
  voltageScale: number;
  cellMin: number;
  cellMax: number;
  cellWarning: number;
}

/** The profiles the FC is flying, from MSP2_INAV_STATUS byte 8. */
export interface INavActiveProfiles {
  /** Control (PID and rate) profile, 0-based (low nibble). */
  controlProfile: number;
  /** Battery profile, 0-based (high nibble). */
  batteryProfile: number;
  /** Mixer profile, 0-based; null when the firmware does not report one. */
  mixerProfile: number | null;
}

export interface INavRateProfile {
  throttleMid: number;
  throttleExpo: number;
  dynamicThrottlePid: number;
  rcRateRoll: number;
  rcRatePitch: number;
  rcRateYaw: number;
  rcExpoRoll: number;
  rcExpoPitch: number;
  rcExpoYaw: number;
  rateRoll: number;
  ratePitch: number;
  rateYaw: number;
}

export interface INavAirSpeed {
  /** Air speed in cm/s. */
  airSpeedCmS: number;
}

/**
 * MSP2_INAV_MIXER. The last two bytes are the firmware's slot ceilings
 * (MAX_SUPPORTED_MOTORS / MAX_SUPPORTED_SERVOS), not the model's configured
 * motor and servo counts.
 */
export interface INavMixer {
  /** mixer_motor_direction_inverted (reverses yaw on multirotors). */
  motorDirectionInverted: boolean;
  /** motorstop_on_low. */
  motorstopOnLow: boolean;
  /** flyingPlatformType_e: 0 MULTIROTOR, 1 AIRPLANE, 2 HELICOPTER, 3 TRICOPTER, 4 ROVER, 5 BOAT. */
  platformType: number;
  hasFlaps: boolean;
  appliedMixerPreset: number;
  maxSupportedMotors: number;
  maxSupportedServos: number;
}

export interface INavTimerOutputModeEntry {
  timerId: number;
  mode: number;
}

export interface INavOutputMappingExt2Entry {
  timerId: number;
  usageFlags: number;
  specialLabels: number;
}

export interface INavTempSensorConfigEntry {
  type: number;
  address: number[];
  alarmMin: number;
  alarmMax: number;
  /** OSD symbol index shown beside the reading. */
  osdSymbol: number;
  label: string;
}

/** Where one OSD element stands in one of the layouts: the firmware's packed position word. */
export interface INavOsdLayoutItem {
  layout: number;
  item: number;
  position: number;
}

/** MSP_CALIBRATION_DATA (iNav): accel six-point progress and compass offsets. */
export interface INavCalibrationData {
  /**
   * One bit per captured accelerometer orientation; 0x3F when all six are
   * captured or the accelerometer is already calibrated. Bit 0 is top up
   * (level) and bit 1 upside down.
   */
  accPositionFlags: number;
  /** Compass offsets (magZero X/Y/Z, raw units). */
  magZero: [number, number, number];
}

export interface INavServoMixerRule {
  targetChannel: number;
  inputSource: number;
  rate: number;
  speed: number;
  conditionId: number;
}

export interface INavLogicCondition {
  enabled: boolean;
  activatorId: number;
  operation: number;
  operandAType: number;
  operandAValue: number;
  operandBType: number;
  operandBValue: number;
  flags: number;
}

export interface INavGvarStatus {
  /** Array of 8 live global-variable values (signed 32-bit). */
  values: number[];
}

export interface INavProgrammingPid {
  enabled: boolean;
  setpointType: number;
  setpointValue: number;
  measurementType: number;
  measurementValue: number;
  gains: { P: number; I: number; D: number; FF: number };
}

export interface INavProgrammingPidStatus {
  id: number;
  output: number;
}

export interface INavPid {
  /** Axis index: 0=ROLL, 1=PITCH, 2=YAW, 3=POS_Z, 4=POS_XY, 5=VEL_XY, 6=SURFACE, 7=LEVEL, 8=HEADING, 9=VEL_Z */
  axis: number;
  P: number;
  I: number;
  D: number;
  FF: number;
}

/** MSP2_INAV_CUSTOM_OSD_ELEMENTS: the FC's custom-element limits. */
export interface INavCustomOsdElementsInfo {
  /** Number of custom element slots. */
  maxElements: number;
  /** Text bytes carried per element. */
  textLength: number;
  /** Parts (type + value) per element. */
  partCount: number;
}

/** One typed field of a custom OSD element (a part or the visibility rule). */
export interface INavCustomOsdField {
  type: number;
  value: number;
}

/** MSP2_INAV_CUSTOM_OSD_ELEMENT: one custom element as the FC stores it. */
export interface INavCustomOsdElement {
  index: number;
  parts: INavCustomOsdField[];
  /** Visibility rule: type 0 always, 1 global variable, 2 logic condition. */
  visibility: INavCustomOsdField;
  text: string;
}

export interface INavFwApproach {
  number: number;
  approachAlt: number;
  landAlt: number;
  approachDirection: number;
  landHeading1: number;
  landHeading2: number;
  isSeaLevelRef: boolean;
}

/** One servo slot of MSP2_INAV_SERVO_CONFIG. */
export interface INavServoConfig {
  /** Pulse width limits and centre, microseconds. */
  min: number;
  max: number;
  middle: number;
  /** Servo rate in percent, signed (-125..125). */
  rate: number;
}

export interface INavGeozone {
  number: number;
  /** 0=EXCLUSIVE, 1=INCLUSIVE */
  type: number;
  /** 0=CIRCULAR, 1=POLYGON */
  shape: number;
  minAlt: number;
  maxAlt: number;
  isSeaLevelRef: boolean;
  fenceAction: number;
  /**
   * Vertex slots the zone occupies on the FC. A polygon uses one per corner;
   * a circle always uses two (its centre, and a slot that stores the radius).
   * Zero marks an unused zone slot.
   */
  vertexCount: number;
}

export interface INavGeozoneVertex {
  geozoneId: number;
  vertexIdx: number;
  lat: number;
  lon: number;
  /** Circle radius in cm. Present only on the centre vertex of a circular zone. */
  radius?: number;
}

export interface INavAdsbVehicle {
  callsign: string;
  icao: number;
  lat: number;
  lon: number;
  alt: number;
  heading: number;
  lastSeenMs: number;
  emitterType: number;
  ttlSec: number;
}

export interface INavCommonSetting {
  /** Raw bytes. Caller interprets based on SettingInfo.type. */
  raw: Uint8Array;
}

export interface INavSettingInfo {
  /** Setting name (the response's leading null-terminated string). */
  name: string;
  pgId: number;
  /** setting_type_e: 0 UINT8,1 INT8,2 UINT16,3 INT16,4 UINT32,5 FLOAT,6 STRING. */
  type: number;
  /** setting section (bits 3-5 of the firmware's packed type). */
  section: number;
  /** setting_mode_e: bit 6 (0x40) = MODE_LOOKUP (enum/table). */
  mode: number;
  /** Min bound — signed int32. */
  min: number;
  /** Max bound — unsigned uint32. */
  max: number;
  /** Absolute setting index (used to request by index). */
  index: number;
  profileCurrent: number;
  profileCount: number;
  /** Enum value labels (index→label), present only when MODE_LOOKUP. */
  enumValues?: string[];
  /** Current value (the response's trailing value, decoded by type). */
  value?: number;
  /** Current value of a STRING setting. */
  text?: string;
}

export interface INavPgList {
  pgIds: number[];
}

/**
 * One rule in the common motor mixer table. Each weight is a float in
 * [-2.0, 2.0]; the wire carries it as u16 (weight + 2.0) x 1000.
 */
export interface MotorMixerRule {
  throttle: number;
  roll: number;
  pitch: number;
  yaw: number;
}
