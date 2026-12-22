/**
 * @module history/detail/charts/custom-chart/channel-registry
 * @description Per-channel field registry for the Custom Chart Builder.
 * Each entry declares the unit and the extractor that pulls the numeric value
 * out of a recorded `TelemetryFrame.data` blob. The names shown for channels
 * and fields come from `useFieldNames`.
 * @license GPL-3.0-only
 */

import type { ChannelDef } from "./types";

const RAD_TO_DEG = 180 / Math.PI;

function num(v: unknown): number | undefined {
  return typeof v === "number" && isFinite(v) ? v : undefined;
}

/** Body rates are recorded in rad/s (ATTITUDE rollspeed etc. pass through). */
function rateDeg(v: unknown): number | undefined {
  const n = num(v);
  return n === undefined ? undefined : n * RAD_TO_DEG;
}

function chanAt(v: unknown, idx: number): number | undefined {
  if (!Array.isArray(v)) return undefined;
  return num(v[idx]);
}

export const CHANNEL_REGISTRY: ChannelDef[] = [
  {
    channel: "position",
    fields: [
      { key: "relativeAlt", unit: "m", extract: (d) => num(d.relativeAlt) },
      { key: "alt", unit: "m", extract: (d) => num(d.alt) },
      { key: "groundSpeed", unit: "m/s", extract: (d) => num(d.groundSpeed) },
      { key: "climbRate", unit: "m/s", extract: (d) => num(d.climbRate) },
      { key: "heading", unit: "°", extract: (d) => num(d.heading) },
    ],
  },
  {
    channel: "globalPosition",
    fields: [
      { key: "relativeAlt", unit: "m", extract: (d) => num(d.relativeAlt) },
      { key: "alt", unit: "m", extract: (d) => num(d.alt) },
      { key: "groundSpeed", unit: "m/s", extract: (d) => num(d.groundSpeed) },
      { key: "heading", unit: "°", extract: (d) => num(d.heading) },
    ],
  },
  {
    channel: "attitude",
    fields: [
      // Recorded attitude angles are degrees (the AttitudeData contract).
      { key: "roll", unit: "°", extract: (d) => num(d.roll) },
      { key: "pitch", unit: "°", extract: (d) => num(d.pitch) },
      { key: "yaw", unit: "°", extract: (d) => num(d.yaw) },
      { key: "rollSpeed", unit: "°/s", extract: (d) => rateDeg(d.rollSpeed) },
      { key: "pitchSpeed", unit: "°/s", extract: (d) => rateDeg(d.pitchSpeed) },
      { key: "yawSpeed", unit: "°/s", extract: (d) => rateDeg(d.yawSpeed) },
    ],
  },
  {
    channel: "battery",
    fields: [
      { key: "voltage", unit: "V", extract: (d) => num(d.voltage) },
      { key: "current", unit: "A", extract: (d) => num(d.current) },
      { key: "remaining", unit: "%", extract: (d) => num(d.remaining) },
      { key: "consumed", unit: "mAh", extract: (d) => num(d.consumed) },
      { key: "temperature", unit: "°C", extract: (d) => num(d.temperature) },
    ],
  },
  {
    channel: "vfr",
    fields: [
      { key: "airspeed", unit: "m/s", extract: (d) => num(d.airspeed) },
      { key: "groundspeed", unit: "m/s", extract: (d) => num(d.groundspeed) },
      { key: "throttle", unit: "%", extract: (d) => num(d.throttle) },
      { key: "alt", unit: "m", extract: (d) => num(d.alt) },
      { key: "climb", unit: "m/s", extract: (d) => num(d.climb) },
    ],
  },
  {
    channel: "gps",
    fields: [
      { key: "satellites", extract: (d) => num(d.satellites) },
      { key: "hdop", extract: (d) => num(d.hdop) },
      { key: "fixType", extract: (d) => num(d.fixType) },
    ],
  },
  {
    channel: "vibration",
    fields: [
      { key: "vibrationX", unit: "m/s²", extract: (d) => num(d.vibrationX) },
      { key: "vibrationY", unit: "m/s²", extract: (d) => num(d.vibrationY) },
      { key: "vibrationZ", unit: "m/s²", extract: (d) => num(d.vibrationZ) },
    ],
  },
  {
    channel: "rc",
    fields: [
      { key: "ch1", unit: "µs", extract: (d) => chanAt(d.channels, 0) },
      { key: "ch2", unit: "µs", extract: (d) => chanAt(d.channels, 1) },
      { key: "ch3", unit: "µs", extract: (d) => chanAt(d.channels, 2) },
      { key: "ch4", unit: "µs", extract: (d) => chanAt(d.channels, 3) },
      { key: "ch5", unit: "µs", extract: (d) => chanAt(d.channels, 4) },
      { key: "ch6", unit: "µs", extract: (d) => chanAt(d.channels, 5) },
      { key: "ch7", unit: "µs", extract: (d) => chanAt(d.channels, 6) },
      { key: "ch8", unit: "µs", extract: (d) => chanAt(d.channels, 7) },
    ],
  },
  {
    channel: "servoOutput",
    fields: [
      { key: "ch1", unit: "µs", extract: (d) => chanAt(d.servos, 0) },
      { key: "ch2", unit: "µs", extract: (d) => chanAt(d.servos, 1) },
      { key: "ch3", unit: "µs", extract: (d) => chanAt(d.servos, 2) },
      { key: "ch4", unit: "µs", extract: (d) => chanAt(d.servos, 3) },
      { key: "ch5", unit: "µs", extract: (d) => chanAt(d.servos, 4) },
      { key: "ch6", unit: "µs", extract: (d) => chanAt(d.servos, 5) },
      { key: "ch7", unit: "µs", extract: (d) => chanAt(d.servos, 6) },
      { key: "ch8", unit: "µs", extract: (d) => chanAt(d.servos, 7) },
    ],
  },
  {
    channel: "ekf",
    fields: [
      { key: "velocityVariance", extract: (d) => num(d.velocityVariance) },
      { key: "posHorizVariance", extract: (d) => num(d.posHorizVariance) },
      { key: "posVertVariance", extract: (d) => num(d.posVertVariance) },
      { key: "compassVariance", extract: (d) => num(d.compassVariance) },
      { key: "terrainAltVariance", extract: (d) => num(d.terrainAltVariance) },
    ],
  },
  {
    channel: "wind",
    fields: [
      { key: "direction", unit: "°", extract: (d) => num(d.direction) },
      { key: "speed", unit: "m/s", extract: (d) => num(d.speed) },
      { key: "speedZ", unit: "m/s", extract: (d) => num(d.speedZ) },
    ],
  },
  {
    channel: "scaledImu",
    fields: [
      { key: "xacc", unit: "mg", extract: (d) => num(d.xacc) },
      { key: "yacc", unit: "mg", extract: (d) => num(d.yacc) },
      { key: "zacc", unit: "mg", extract: (d) => num(d.zacc) },
      { key: "xgyro", unit: "mrad/s", extract: (d) => num(d.xgyro) },
      { key: "ygyro", unit: "mrad/s", extract: (d) => num(d.ygyro) },
      { key: "zgyro", unit: "mrad/s", extract: (d) => num(d.zgyro) },
      { key: "xmag", unit: "mgauss", extract: (d) => num(d.xmag) },
      { key: "ymag", unit: "mgauss", extract: (d) => num(d.ymag) },
      { key: "zmag", unit: "mgauss", extract: (d) => num(d.zmag) },
    ],
  },
  {
    channel: "radio",
    fields: [
      { key: "rssi", extract: (d) => num(d.rssi) },
      { key: "remrssi", extract: (d) => num(d.remrssi) },
      { key: "noise", extract: (d) => num(d.noise) },
      { key: "remnoise", extract: (d) => num(d.remnoise) },
    ],
  },
  {
    channel: "terrain",
    fields: [
      { key: "terrainHeight", unit: "m", extract: (d) => num(d.terrainHeight) },
      { key: "currentHeight", unit: "m", extract: (d) => num(d.currentHeight) },
    ],
  },
];
