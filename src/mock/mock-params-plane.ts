/**
 * Demo parameters of the ArduPlane vehicles: a fixed wing, and a quadplane, a
 * tailsitter and a tiltrotor on top of it.
 *
 * @license GPL-3.0-only
 */

import { mockParams, type MockParam } from "./mock-param";
import { PLANE_FLIGHT, QUADPLANE_FLIGHT } from "./mock-params-flight";
import { PLANE_SETUP } from "./mock-params-setup";
import { PLANE_TUNING, QUADPLANE_TUNING } from "./mock-params-tuning-plane";
import { ARDUPILOT_COMMON_PARAMS, TRAFFIC_PARAMS } from "./mock-params-ardupilot";

export const ARDUPLANE_MOCK_PARAMS: MockParam[] = [...ARDUPILOT_COMMON_PARAMS, ...mockParams({
  RC6_OPTION: 0,
  ...PLANE_SETUP,
  ...PLANE_FLIGHT,
  ...PLANE_TUNING,
  RLL_RATE_P: 0.08,
  RLL_RATE_I: 0.15,
  RLL_RATE_D: 0,
  RLL_RATE_IMAX: 0.666,
  RLL_RATE_FF: 0.5,

  PTCH_RATE_P: 0.08,
  PTCH_RATE_I: 0.15,
  PTCH_RATE_D: 0,
  PTCH_RATE_IMAX: 0.666,
  PTCH_RATE_FF: 0.5,

  YAW2SRV_SLIP: 0,
  YAW2SRV_INT: 0,
  YAW2SRV_DAMP: 0,
  YAW2SRV_RLL: 1,

  ACRO_ROLL_RATE: 180,
  ACRO_PITCH_RATE: 180,
  ACRO_YAW_RATE: 0,

  TECS_CLMB_MAX: 5,
  TECS_SINK_MIN: 2,
  TECS_SINK_MAX: 5,
  TECS_TIME_CONST: 5,
  TECS_THR_DAMP: 0.5,
  TECS_INTEG_GAIN: 0.3,
  TECS_SPDWEIGHT: 1,
  TECS_PTCH_DAMP: 0.3,
  TECS_RLL2THR: 10,

  NAVL1_PERIOD: 20,
  NAVL1_DAMPING: 0.75,
  NAVL1_XTRACK_I: 0.02,
  NAVL1_LIM_BANK: 0,

  BATT_FS_LOW_ACT: 1, // RTL
  BATT_FS_CRT_ACT: 2, // Land

  ARMING_RUDDER: 2,

  FLTMODE1: 0, // Manual
  FLTMODE2: 2, // Stabilize
  FLTMODE3: 5, // FBWA
  FLTMODE4: 10, // Auto
  FLTMODE5: 11, // RTL
  FLTMODE6: 12, // Loiter
  FLTMODE_CH: 5,

  INITIAL_MODE: 0,

  FENCE_ALT_MAX: 100, // meters
  FENCE_ALT_MIN: -10,

  RTL_CLIMB_MIN: 0,
  RTL_ALTITUDE: 100, // metres (Plane 4.5+ name)
  RTL_AUTOLAND: 0,

  RALLY_LIMIT_KM: 5,
  RALLY_INCL_HOME: 0,

  TERRAIN_ENABLE: 1, // Enabled (ArduPilot default)

  AIRSPEED_MIN: 12,
  AIRSPEED_MAX: 30,
  AIRSPEED_CRUISE: 18,

  ...TRAFFIC_PARAMS,

  FS_SHORT_ACTN: 0, // CIRCLE / no change
  FS_LONG_ACTN: 1, // ReturnToLaunch
  FS_LONG_TIMEOUT: 5,
  FS_GCS_ENABL: 1, // Heartbeat

  RC_FS_TIMEOUT: 1,

  THR_FAILSAFE: 1, // Enabled
  THR_FS_VALUE: 950,
})];

/** Quadplane: a separate-lift VTOL. Its Q_* group exists only while Q_ENABLE is 1. */
export const QUADPLANE_MOCK_PARAMS: MockParam[] = [...ARDUPLANE_MOCK_PARAMS, ...mockParams({
  ...QUADPLANE_TUNING,
  ...QUADPLANE_FLIGHT,
  SERVO5_FUNCTION: 33, // Motor1
  SERVO6_FUNCTION: 34, // Motor2
  SERVO7_FUNCTION: 35, // Motor3
  SERVO8_FUNCTION: 36, // Motor4

  FLTMODE1: 17, // QStabilize
  FLTMODE2: 19, // QLoiter
  FLTMODE6: 21, // QRTL

  Q_ENABLE: 1,
  Q_FRAME_CLASS: 1, // 1 = Quad
  Q_FRAME_TYPE: 1, // 1 = X
  Q_M_SPIN_ARM: 0.1,
  Q_M_SPIN_MIN: 0.15,
  Q_M_SPIN_MAX: 0.95,
  Q_M_PWM_MIN: 1000,
  Q_M_PWM_MAX: 2000,
  Q_ASSIST_SPEED: 12,
  Q_ASSIST_ANGLE: 30,
  Q_VFWD_GAIN: 0.05,
  Q_WVANE_ENABLE: 1,
  Q_RTL_MODE: 1,
  Q_TRANSITION_MS: 5000,
  Q_TAILSIT_ENABLE: 0,
  Q_TILT_ENABLE: 0,
  Q_TRANS_DECEL: 2,
  Q_ASSIST_ALT: 0,
  Q_A_ANGLE_MAX: 30,
  Q_M_PWM_TYPE: 0,
})];

/** Two motors and two elevons; it has no separate lift motors. */
export const TAILSITTER_MOCK_PARAMS: MockParam[] = [...QUADPLANE_MOCK_PARAMS, ...mockParams({
  SERVO1_FUNCTION: 77, // ElevonLeft
  SERVO2_FUNCTION: 78, // ElevonRight
  SERVO3_FUNCTION: 73, // ThrottleLeft
  SERVO4_FUNCTION: 74, // ThrottleRight
  SERVO4_TRIM: 1000,
  SERVO5_FUNCTION: 0,
  SERVO6_FUNCTION: 0,
  SERVO7_FUNCTION: 0,
  SERVO8_FUNCTION: 0,

  Q_FRAME_CLASS: 10, // 10 = Tailsitter
  Q_TAILSIT_ENABLE: 1,
  Q_TAILSIT_ANGLE: 45,
  Q_TAILSIT_ANG_VT: 45,
  Q_TAILSIT_INPUT: 0,
  Q_TAILSIT_MOTMX: 0,
  Q_TAILSIT_VFGAIN: 0.2,
  Q_TAILSIT_VHGAIN: 0.8,
  Q_TAILSIT_VHPOW: 1,
})];

export const TILTROTOR_MOCK_PARAMS: MockParam[] = [...QUADPLANE_MOCK_PARAMS, ...mockParams({
  SERVO9_FUNCTION: 41, // TiltMotorsFront

  Q_TILT_ENABLE: 1,
  Q_TILT_MASK: 5, // motors 1 and 3, the front two of an X frame
  Q_TILT_TYPE: 2, // 2 = vectored yaw
  Q_TILT_MAX: 45,
  Q_TILT_RATE_UP: 40,
  Q_TILT_RATE_DN: 30,
  Q_TILT_YAW_ANGLE: 15,
  Q_TILT_FIX_ANGLE: 0,
  Q_TILT_FIX_GAIN: 0,
})];
