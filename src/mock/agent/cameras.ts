/**
 * @module mock/agent/cameras
 * @description The demo nodes' camera roster. A drone has one row per state
 * group (assigned, discovered, plugin-managed, offline), so the Cameras
 * management tab renders populated with no hardware; a Visor has the cameras
 * its capabilities name, and a node without cameras has none. Mirrors the shape
 * the agent's `GET /api/video/roster` returns.
 * @license GPL-3.0-only
 */
// Exempt from 300 LOC soft rule: demo fixture data.

import type { RosterCamera } from "@/lib/agent/camera-roster-types";
import type { CameraCapability } from "@/lib/agent/feature-types";
import { getMockCapabilities, getMockVisorCapabilities } from "./capabilities";
import { getMockConfig } from "./config";

const MOCK_CAMERA_ROSTER: RosterCamera[] = [
  {
    id: "eo",
    name: "Forward EO",
    source: "/dev/video0",
    role: "primary",
    purpose: ["feed", "detect"],
    orientation: "forward",
    enabled: true,
    owner: "operator",
    state: "assigned",
    live: true,
    device_path: "/dev/video0",
    width: 1920,
    height: 1080,
    fps: 30,
    codec: "h264",
    bitrate_kbps: 4000,
    calibration: "pinhole:fx=1024,fy=1024,cx=960,cy=540",
    match: { usb: "046d:0825" },
    fov_deg: 78,
    mount_pitch_deg: 0,
    calibrated: true,
  },
  {
    id: "belly",
    name: "Belly cam",
    source: "/dev/video2",
    role: null,
    purpose: ["navigation", "precision-landing"],
    orientation: "down",
    enabled: true,
    owner: "operator",
    state: "assigned",
    live: true,
    device_path: "/dev/video2",
    width: 640,
    height: 480,
    fps: 60,
    codec: "h264",
    bitrate_kbps: 2500,
    calibration: null,
    match: { usb: "1bcf:2c99" },
    fov_deg: 120,
    mount_pitch_deg: -90,
    calibrated: true,
    // Captured by the vision engine for mapping, triggered by the FC.
    capture: true,
    format: "gray8",
    exposure_us: 4000,
    gain: 2,
    trigger: "fc",
    keyframe_interval: 10,
  },
  {
    id: "video4",
    name: "USB Camera",
    source: "/dev/video4",
    role: null,
    purpose: [],
    orientation: null,
    enabled: false,
    owner: null,
    state: "discovered_unassigned",
    live: null,
    device_path: "/dev/video4",
    width: 1280,
    height: 720,
    fps: null,
    codec: null,
    match: { usb: "0c45:6366" },
    fov_deg: null,
    mount_pitch_deg: null,
  },
  {
    id: "ir",
    name: "SIYI ZT30 · IR",
    source: "rtsp://192.168.144.25:8554/ir",
    role: "ir",
    purpose: ["feed", "thermal"],
    orientation: "gimbal",
    enabled: true,
    owner: "com.altnautica.siyi-pod",
    state: "plugin_owned",
    live: true,
    device_path: null,
    width: 1280,
    height: 720,
    fps: 30,
    codec: "h265",
    match: null,
    fov_deg: null,
    mount_pitch_deg: null,
    calibrated: false,
  },
  {
    id: "rear-thermal",
    name: "Rear thermal",
    source: "/dev/video6",
    role: null,
    purpose: ["thermal"],
    orientation: "back",
    enabled: true,
    owner: "operator",
    state: "offline",
    live: null,
    device_path: "/dev/video6",
    width: null,
    height: null,
    fps: null,
    codec: null,
    match: { usb: "1e4e:0100" },
    fov_deg: null,
    mount_pitch_deg: null,
    calibrated: false,
  },
];

/** The cameras the focused node's capabilities name. */
export function getMockCameras(): CameraCapability[] {
  const { profile } = getMockConfig().agent as { profile: string };
  if (profile === "visor") return getMockVisorCapabilities().cameras;
  return profile === "drone" ? getMockCapabilities().cameras : [];
}

/** A captured camera of the capability list as a roster row. */
function captureRow(cam: CameraCapability): RosterCamera {
  const [width, height] = cam.resolution.split("x").map(Number);
  return {
    id: cam.name,
    name: cam.name,
    source: cam.device ?? cam.name,
    role: null,
    purpose: ["mapping"],
    orientation: "forward",
    enabled: true,
    owner: "operator",
    state: "assigned",
    live: true,
    device_path: cam.device,
    width,
    height,
    fps: cam.fps,
    codec: null,
    match: null,
    fov_deg: null,
    mount_pitch_deg: null,
    capture: true,
    format: "gray8",
    trigger: "hub",
  };
}

/** A fresh copy of the focused node's roster (callers may mutate their copy). */
export function getMockCameraRoster(): RosterCamera[] {
  const { profile } = getMockConfig().agent as { profile: string };
  if (profile !== "drone") return getMockCameras().map(captureRow);
  return MOCK_CAMERA_ROSTER.map((c) => ({
    ...c,
    purpose: [...c.purpose],
    match: c.match ? { ...c.match } : c.match,
  }));
}
