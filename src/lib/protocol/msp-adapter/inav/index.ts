/**
 * iNav-specific MSP adapter functions.
 *
 * Mission upload/download, safehomes, geozones, profile selection, mixer,
 * servo config, custom OSD elements, FW approach, programming (logic
 * conditions, programming PIDs, global vars), and temp-sensor config readout.
 * Everything with a named setting goes through the settings client instead.
 *
 * All multi-byte MSP2 codes (>254) route through the V2 encoder
 * automatically via the `MspSerialQueue`.
 *
 * This module is a facade over the msp-adapter/inav/ folder. Each feature
 * lives in its own file; this barrel just re-exports them.
 *
 * @module protocol/msp-adapter-inav
 */

export {
  inavDownloadMission,
  inavUploadMission,
  inavDownloadSafehomes,
  inavUploadSafehomes,
  inavDownloadGeozones,
  inavUploadGeozones,
} from './mission'

export { waypointItemSeqs } from './helpers'

export {
  inavSelectBatteryProfile,
  inavGetActiveProfiles,
  inavSelectControlProfile,
} from './battery'

export {
  inavGetMixerConfig,
  inavSelectMixerProfile,
  inavGetOutputMapping,
  inavGetTimerOutputModes,
  inavSetTimerOutputMode,
  inavGetServoConfigs,
  inavSetServoConfig,
  inavDownloadMotorMixer,
  inavUploadMotorMixer,
  inavDownloadServoMixer,
  inavUploadServoMixer,
} from './mixer'

export { inavGetFeatures, inavSetFeatures } from './features'

export { inavGetTempSensorConfigs, inavSetTempSensorConfigs, inavGetTemperatures, inavGetCalibrationData } from './sensors'

export {
  inavGetFwApproach,
  inavSetFwApproach,
} from './fw-approach'

export {
  inavGetCustomOsdElements,
  inavSetCustomOsdElement,
  inavGetOsdLayouts,
  inavSetOsdLayoutItems,
} from './osd'

export {
  inavDownloadLogicConditions,
  inavUploadLogicCondition,
  inavDownloadLogicConditionsStatus,
  inavDownloadGvarStatus,
  inavSetGvar,
  inavDownloadProgrammingPids,
  inavUploadProgrammingPid,
  inavDownloadProgrammingPidStatus,
} from './programming'
