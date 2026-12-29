/**
 * Demo parameters of the ArduRover vehicles: a ground rover and a sailboat.
 *
 * @license GPL-3.0-only
 */

import { DEMO_PACK_MAH } from "./drones";
import { mockParams, type MockParam } from "./mock-param";
import { BOAT_FLIGHT, ROVER_FLIGHT } from "./mock-params-flight";
import { ROVER_TUNING } from "./mock-params-tuning";
import { ARDUPILOT_COMMON_PARAMS } from "./mock-params-ardupilot";

export const ROVER_MOCK_PARAMS: MockParam[] = [...ARDUPILOT_COMMON_PARAMS, ...mockParams({
  ...ROVER_TUNING,
  ...ROVER_FLIGHT,
  FRAME_CLASS: 1, // 1 = Rover
  FRAME_TYPE: 0,

  ARMING_REQUIRE: 1,
  ARMING_RUDDER: 2,

  SERVO1_FUNCTION: 26, // GroundSteering
  SERVO2_FUNCTION: 0,
  SAIL_ENABLE: 0,
  WNDVN_TYPE: 0,
  SERVO3_FUNCTION: 70, // Throttle
  SERVO4_FUNCTION: 0,
  SERVO1_TRIM: 1500,
  SERVO3_TRIM: 1500,

  CRUISE_SPEED: 3,
  CRUISE_THROTTLE: 40,

  WP_SPEED: 3,
  WP_RADIUS: 2,

  TURN_RADIUS: 0.9,

  ATC_STR_RAT_P: 0.2,
  ATC_STR_RAT_I: 0.2,
  ATC_STR_RAT_D: 0,
  ATC_STR_RAT_MAX: 120,
  ATC_SPEED_P: 0.2,
  ATC_SPEED_I: 0.2,
  ATC_SPEED_D: 0,
  ATC_ACCEL_MAX: 1,
  ATC_BRAKE: 1,
  ATC_STOP_SPEED: 0.1,
  ATC_STR_RAT_FF: 0.2,
  ATC_STR_RAT_FLTT: 10,
  ATC_STR_RAT_FLTD: 10,
  ATC_SPEED_FF: 0,
  ATC_SPEED_FLTT: 10,
  ATC_SPEED_FLTD: 10,
  ATC_STR_ANG_P: 3,
  ATC_TURN_MAX_G: 0.6,

  MODE_CH: 8,
  RC8_OPTION: 0, // the mode switch
  MODE1: 0, // Manual
  MODE2: 4, // Hold
  MODE3: 3, // Steering
  MODE4: 10, // Auto
  MODE5: 11, // RTL
  MODE6: 15, // Guided

  BATT_CAPACITY: DEMO_PACK_MAH.rover,

  AHRS_ORIENTATION: 0,

  AVOID_ENABLE: 3,
  AVOID_MARGIN: 2,
  AVOID_BEHAVE: 0,

  PRX1_TYPE: 0,

  FS_THR_ENABLE: 1,
  FS_THR_VALUE: 975,
  FS_GCS_ENABLE: 1,
  FS_GCS_TIMEOUT: 5,
  FS_EKF_ACTION: 1,
  FS_CRASH_CHECK: 1,
  FS_OPTIONS: 0,
  FS_ACTION: 2,
  FS_TIMEOUT: 1.5,

  MOT_THST_EXPO: 0.65,
  MOT_PWM_TYPE: 0,

  INITIAL_MODE: 0,

  RTL_SPEED: 0,

  BCN_TYPE: 0,
  BCN_LATITUDE: 0,
  BCN_LONGITUDE: 0,
  BCN_ALT: 0,
  BCN_ORIENT_YAW: 0,
})];

/** A sailboat with a wind vane and a powered sail winch. */
export const BOAT_MOCK_PARAMS: MockParam[] = [...ROVER_MOCK_PARAMS, ...mockParams({
  FRAME_CLASS: 2, // 2 = Boat

  PILOT_STEER_TYPE: 0,

  SAIL_ENABLE: 1,
  SAIL_ANGLE_MIN: 0,
  SAIL_ANGLE_MAX: 90,
  SAIL_ANGLE_IDEAL: 25,
  SAIL_HEEL_MAX: 15,
  SAIL_NO_GO_ANGLE: 45,
  SAIL_WNDSPD_MIN: 0.5,
  SAIL_XTRACK_MAX: 10,
  SAIL_LOIT_RADIUS: 5,

  WNDVN_TYPE: 1,
  WNDVN_DIR_PIN: 13,
  WNDVN_SPEED_TYPE: 0,
  WNDVN_DIR_OFS: 0,
  ...BOAT_FLIGHT,

  SERVO4_FUNCTION: 89, // MainSail
})];
