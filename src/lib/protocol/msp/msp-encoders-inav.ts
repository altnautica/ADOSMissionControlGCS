/**
 * iNav-specific MSP encoders barrel.
 *
 * Implementation lives in per-family files under `encoders/inav/`:
 *   - settings      : MSP2_COMMON_SETTING / SET_SETTING / SETTING_INFO
 *   - geozone       : MSP2_INAV_SET_GEOZONE / SET_GEOZONE_VERTEX
 *   - profile       : MSP2_INAV_SELECT_BATTERY_PROFILE / SELECT_MIXER_PROFILE
 *   - servo         : MSP2_INAV_SET_SERVO_CONFIG / SET_SERVO_MIXER
 *   - timer         : MSP2_INAV_SET_TIMER_OUTPUT_MODE
 *   - fw-approach   : MSP2_INAV_SET_FW_APPROACH
 *   - osd           : MSP2_INAV_SET_CUSTOM_OSD_ELEMENTS / OSD_SET_LAYOUT_ITEM
 *   - sensors       : MSP2_INAV_SET_TEMP_SENSOR_CONFIG
 *   - programming   : MSP2_INAV_SET_LOGIC_CONDITIONS / SET_PROGRAMMING_PID
 *   - motor-mixer   : MSP2_COMMON_SET_MOTOR_MIXER (shared with iNav)
 *
 * All multi-byte values are little-endian to match MSP wire convention.
 *
 * @module protocol/msp/msp-encoders-inav
 */

// ── Per-family iNav encoders ──────────────────────────────────────
export {
  encodeCommonSetting,
  encodeCommonSetSetting,
  encodeCommonSettingInfo,
  encodeCommonSettingInfoByIndex,
} from './encoders/inav/settings';

export {
  encodeMspINavSetGeozone,
  encodeMspINavSetGeozoneVertex,
} from './encoders/inav/geozone';

export {
  encodeMspINavSelectBatteryProfile,
  encodeMspINavSelectMixerProfile,
} from './encoders/inav/profile';

export {
  encodeMspINavSetServoConfig,
  encodeMspINavSetServoMixer,
} from './encoders/inav/servo';

export { encodeMspINavSetTimerOutputMode } from './encoders/inav/timer';

export { encodeMspINavSetFwApproach } from './encoders/inav/fw-approach';

export {
  encodeMspINavSetCustomOsdElement,
  encodeMspINavSetOsdLayoutItem,
} from './encoders/inav/osd';

export {
  encodeMspINavSetLogicCondition,
  encodeMspINavSetProgrammingPid,
  encodeMspINavSetGvar,
} from './encoders/inav/programming';

export { encodeMspINavSetTempSensorConfig } from './encoders/inav/sensors';

export { encodeMspCommonSetMotorMixer } from './encoders/inav/motor-mixer';
