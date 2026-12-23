/**
 * @module fc/workbench/inav-field-units
 * @description Units of iNav settings no page spells out. iNav's list has no
 * unit column: what a setting counts in stands in its description.
 * @license GPL-3.0-only
 */

import type { ShownUnit } from "./field-units";

const inUnit = (unit: string, names: string, scale = 1): Record<string, ShownUnit> =>
  Object.fromEntries(names.split(" ").map((name) => [name, { unit, scale }]));

export const INAV_UNITS: Readonly<Record<string, ShownUnit>> = {
  ...inUnit("A", "limit_burst_current limit_cont_current", 0.1),
  ...inUnit("W", "limit_burst_power limit_cont_power", 0.1),
  ...inUnit("s", "limit_burst_current_time limit_burst_power_time osd_msp_displayport_fullframe_interval", 0.1),
  ...inUnit("Hz", "limit_attn_filter_cutoff gyro_adaptive_filter_hpf_hz gyro_adaptive_filter_max_hz gyro_adaptive_filter_min_hz gyro_adaptive_filter_std_lpf_hz smith_predictor_lpf_hz nav_mc_vel_xy_dterm_lpf_hz d_boost_gyro_delta_lpf_hz"),
  ...inUnit("ms", "smith_predictor_delay nav_fw_launch_detect_time nav_fw_launch_end_time nav_fw_launch_idle_motor_delay nav_fw_launch_min_time fw_iterm_lock_time_max_ms osd_arm_screen_display_time osd_system_msg_display_time"),
  ...inUnit("%", "smith_predictor_strength", 100),
  ...inUnit("%", "nav_mc_vel_xy_dterm_attenuation nav_mc_vel_xy_dterm_attenuation_start nav_mc_vel_xy_dterm_attenuation_end fw_iterm_lock_engage_threshold fw_autotune_max_rate_deflection fw_autotune_min_stick osd_joystick_down osd_joystick_enter osd_joystick_left osd_joystick_right osd_joystick_up"),
  ...inUnit("m/s²", "nav_fw_launch_accel", 0.01),
  ...inUnit("m/s", "nav_fw_launch_velocity", 0.01),
  ...inUnit("µs", "nav_fw_launch_idle_thr nav_fw_launch_land_abort_deadband"),
  ...inUnit("°", "nav_fw_launch_max_angle fw_yaw_iterm_freeze_bank_angle osd_ahi_max_pitch osd_ahi_pitch_interval osd_camera_fov_h osd_camera_fov_v osd_camera_uptilt osd_pan_servo_offcentre_warning"),
  ...inUnit("°", "osd_pan_servo_range_decadegrees", 10),
  ...inUnit("m", "osd_adsb_distance_alert osd_adsb_distance_warning osd_adsb_ignore_plane_above_me_limit osd_hud_radar_range_max osd_hud_radar_range_min"),
  ...inUnit("px", "osd_ahi_height osd_ahi_width osd_ahi_vertical_offset"),
  ...inUnit("s", "osd_hud_radar_alt_difference_display_time osd_hud_radar_distance_display_time osd_radar_peers_display_time osd_stats_page_auto_swap_time"),
  ...inUnit("dBm", "osd_rssi_dbm_alarm osd_rssi_dbm_max osd_rssi_dbm_min"),
  ...inUnit("dB", "osd_snr_alarm"),
  ...inUnit("g", "osd_gforce_axis_alarm_max osd_gforce_axis_alarm_min"),
};
