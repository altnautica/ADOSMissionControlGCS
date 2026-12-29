/**
 * @module lib/sensor-health
 * @description The one decoder for SYS_STATUS's MAV_SYS_STATUS_SENSOR
 * bitmasks (present / enabled / healthy) into per-sensor verdicts.
 * @license GPL-3.0-only
 */

/**
 * A present sensor's verdict: `healthy`; `error` when it is enabled but not
 * healthy (a real fault); `disabled` when present but switched off. Absent
 * sensors are `not_present`.
 */
export type SensorStatus = "healthy" | "error" | "disabled" | "not_present";

export interface SensorInfo {
  bit: number;
  /** Stable id, e.g. "pre_arm_check". */
  name: string;
  label: string;
  shortLabel: string;
  present: boolean;
  enabled: boolean;
  healthy: boolean;
  status: SensorStatus;
}

/** The bitmask fields SYS_STATUS carries. */
export interface SensorBitmasks {
  sensorsPresent: number;
  sensorsEnabled: number;
  sensorsHealthy: number;
}

const SENSOR_BITS: readonly (readonly [bit: number, name: string, label: string, shortLabel: string])[] = [
  [0, "gyro_3d", "Gyroscope", "Gyro"],
  [1, "accel_3d", "Accelerometer", "Accel"],
  [2, "mag_3d", "Compass", "Compass"],
  [3, "abs_pressure", "Barometer", "Baro"],
  [4, "diff_pressure", "Airspeed sensor", "Pitot"],
  [5, "gps", "GPS", "GPS"],
  [6, "optical_flow", "Optical flow", "Flow"],
  [7, "vision_position", "Vision position", "Vision"],
  [8, "laser_position", "Range finder", "LiDAR"],
  [9, "external_ground_truth", "External position reference", "ExtGT"],
  [10, "angular_rate_control", "Turn rate control", "RateCtl"],
  [11, "attitude_stabilization", "Attitude control", "AttCtl"],
  [12, "yaw_position", "Heading control", "YawPos"],
  [13, "z_altitude_control", "Height control", "AltCtl"],
  [14, "xy_position_control", "Position control", "PosCtl"],
  [15, "motor_outputs", "Motor outputs", "Motors"],
  [16, "rc_receiver", "RC receiver", "RC"],
  [17, "gyro2_3d", "Gyroscope 2", "Gyro2"],
  [18, "accel2_3d", "Accelerometer 2", "Accel2"],
  [19, "mag2_3d", "Compass 2", "Compass2"],
  [20, "geofence", "Geofence", "Fence"],
  [21, "ahrs", "Attitude estimate", "AHRS"],
  [22, "terrain", "Terrain data", "Terrain"],
  [23, "reverse_motor", "Reversible motor", "RevMot"],
  [24, "logging", "Logging", "Log"],
  [25, "battery", "Battery", "Batt"],
  [26, "proximity", "Proximity sensor", "Prox"],
  [27, "satcom", "Satellite link", "SatCom"],
  [28, "pre_arm_check", "Pre-arm check", "PreArm"],
  [29, "obstacle_avoidance", "Obstacle avoidance", "ObsAvoid"],
  [30, "propulsion", "Propulsion", "Prop"],
  [31, "extension", "Extended status", "Ext"],
];

/** Decode every defined sensor bit, present or not. */
export function decodeSensorHealth(masks: SensorBitmasks): SensorInfo[] {
  return SENSOR_BITS.map(([bit, name, label, shortLabel]) => {
    // `>>> 0` keeps bit 31 a positive mask.
    const mask = (1 << bit) >>> 0;
    const present = (masks.sensorsPresent & mask) !== 0;
    const enabled = (masks.sensorsEnabled & mask) !== 0;
    const healthy = (masks.sensorsHealthy & mask) !== 0;
    const status: SensorStatus = !present
      ? "not_present"
      : healthy
        ? "healthy"
        : enabled
          ? "error"
          : "disabled";
    return { bit, name, label, shortLabel, present, enabled, healthy, status };
  });
}

/** Bits that say something other than how a sensor is doing. */
const NOT_A_SENSOR: Record<string, true> = {
  angular_rate_control: true, attitude_stabilization: true, yaw_position: true, z_altitude_control: true,
  xy_position_control: true, motor_outputs: true, rc_receiver: true, geofence: true, terrain: true,
  reverse_motor: true, logging: true, battery: true, pre_arm_check: true, obstacle_avoidance: true,
  propulsion: true, extension: true, satcom: true,
};

/** Whether a bit is about a sensor, rather than about another part, a function or a verdict. */
export const isSensor = ({ name }: SensorInfo): boolean => !NOT_A_SENSOR[name];

/** Healthy and present counts over decoded sensors. */
export function sensorCounts(sensors: readonly SensorInfo[]): { healthy: number; present: number } {
  let healthy = 0;
  let present = 0;
  for (const s of sensors) {
    if (s.present) present++;
    if (s.status === "healthy") healthy++;
  }
  return { healthy, present };
}
