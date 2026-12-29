/**
 * @module mock/extension-config
 * @description What a demo drone answers when an extension's settings are read
 * (`GET /api/plugins/{id}/config`). As on a real node, the answer holds only
 * the keys somebody stored: a setting nobody touched is absent, not filled in
 * with its default. The thermal camera's read fails the way an unreachable
 * node does, so the demo shows both states.
 * @license GPL-3.0-only
 */

import type { PluginConfig } from "@/lib/agent/agent-api.generated";
import { pluginConfigKey, usePluginConfigCache } from "@/lib/plugins/config-cache";
import { demoFcFirmware } from "./agent/focused-vehicle";

const NAVIGATION_ID = "com.altnautica.navigation";

const STORED: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  "com.altnautica.follow-me": {
    follow_mode: "follow",
    follow_distance_m: 6,
    follow_angle_deg: 180,
    follow_height_m: 4,
    gimbal_point: true,
    designate_camera: "auto",
    reacquire_mode: "smart",
  },
  "com.altnautica.siyi-pod": {
    zoom: 2,
    gimbal_mode: "follow",
    palette: 3,
    thermal_gain: true,
    laser_enabled: false,
    transport: "udp",
    host: "192.168.144.25",
  },
  "com.altnautica.mavlink-gimbal-v2": { designate_camera: "auto", pitch_min_deg: -90, pitch_max_deg: 25 },
  [NAVIGATION_ID]: {
    mode: "external_nav",
    active: true,
    "external_nav.gps_primary": true,
    "navigation.depth.source": "realsense",
    "navigation.depth.extrinsic.pitch_deg": -20,
  },
  "com.altnautica.capture": {
    "capture.enabled": true,
    "capture.capture_profile": "orbit",
    "capture.relay.enabled": true,
  },
};

const UNREADABLE: Readonly<Record<string, true>> = { "com.altnautica.thermal-flir-lepton-usb": true };

/** What Navigation stored for a drone that is not on ArduPilot: its flight
 * controller, and optical flow, since only ArduPilot takes an external pose. */
function navigationFirmware(deviceId: string): Record<string, unknown> {
  const firmware = demoFcFirmware(deviceId);
  if (firmware === null || firmware === "ardupilot") return {};
  return { "firmware.type": firmware, mode: "optical_flow", "external_nav.gps_primary": false };
}

export async function readDemoExtensionConfig(deviceId: string, pluginId: string): Promise<PluginConfig> {
  if (Object.hasOwn(UNREADABLE, pluginId)) throw new TypeError("Failed to fetch");
  const written = usePluginConfigCache.getState().values[pluginConfigKey(deviceId, pluginId)];
  const own = pluginId === NAVIGATION_ID ? navigationFirmware(deviceId) : {};
  return { plugin_id: pluginId, values: { ...STORED[pluginId], ...own, ...written } };
}
