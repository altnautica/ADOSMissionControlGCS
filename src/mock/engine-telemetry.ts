/**
 * Mock engine telemetry emission helpers.
 *
 * Extracted from engine.ts — emits the selected drone's telemetry through its
 * protocol callbacks, so it reaches the stores through the drone-manager
 * bridge exactly as a real vehicle's frames do.
 *
 * @license GPL-3.0-only
 */

import { FLIGHT_PATHS } from "./flight-paths";
import { generateStatusMessage } from "./status-messages";
import type { MockProtocol } from "./mock-protocol";
import type { DemoAttitude } from "./engine-attitude";
import { emitMockServoOutputs } from "./mock-servo-outputs";
import { mockEkfFlags } from "./mock-ekf-source";
import type { FleetDrone } from "@/lib/types";

/** Core sensor bitmask: gyro | accel | compass | baro | GPS | motors | RC | AHRS | battery | pre-arm check */
export const SENSOR_MASK = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 5)
  | (1 << 15) | (1 << 16) | (1 << 21) | (1 << 25) | (1 << 28);

/** The demo rangefinder's span (RNGFND1_MIN and RNGFND1_MAX) and its height above the ground on a landed vehicle, cm. */
const RANGE_MIN_CM = 20;
const RANGE_MAX_CM = 700;
const RANGE_MOUNT_CM = 35;

interface TelemetryTickContext {
  tickCount: number;
  protocol: MockProtocol;
  droneUpdate: Partial<FleetDrone>;
  pos: { lat: number; lon: number; alt: number; heading: number };
  attitude: DemoAttitude;
  battery: number;
  /** Ground speed and climb rate this tick, m/s (zero while holding). */
  speed: number;
  climbRate: number;
  pathIndex: number;
  currentWaypointIdx: number;
  /** The mission item the vehicle is heading for. */
  missionSeq: number;
  pathProgress: number;
  segmentDistances: number[];
  statusMessageTick: number;
  rcChannels: number[];
}

/**
 * Emit the selected drone's telemetry through its protocol.
 */
export function emitSelectedDroneTelemetry(ctx: TelemetryTickContext): number {
  const now = Date.now();
  const path = FLIGHT_PATHS[ctx.pathIndex];
  const nextWp = path[(ctx.currentWaypointIdx + 1) % path.length];

  // A gyro is never quite still, even at a steady angle.
  const gyro = (rate: number): number => rate + (Math.random() - 0.5) * 0.02;
  const { roll, pitch, heading } = ctx.attitude;
  const rollSpeed = gyro(ctx.attitude.rollRate);
  const pitchSpeed = gyro(ctx.attitude.pitchRate);
  const yawSpeed = gyro(ctx.attitude.yawRate);

  ctx.protocol.emitAttitude({ timestamp: now, roll, pitch, yaw: heading, rollSpeed, pitchSpeed, yawSpeed });
  ctx.protocol.emitPosition(ctx.droneUpdate.position!);
  if (ctx.tickCount % 3 === 0) ctx.protocol.emitBattery({ ...ctx.droneUpdate.battery!, id: 0 });
  ctx.protocol.emitGps(ctx.droneUpdate.gps!);
  ctx.protocol.emitVfr({
    timestamp: now,
    airspeed: ctx.droneUpdate.position!.airSpeed,
    groundspeed: ctx.speed,
    heading,
    throttle: 45 + Math.random() * 15,
    alt: ctx.pos.alt,
    climb: ctx.climbRate,
  });
  ctx.protocol.emitRc({
    timestamp: now,
    channels: ctx.rcChannels,
    rssi: 200 + Math.floor(Math.random() * 55),
  });

  ctx.protocol.setRcChannelValues(ctx.rcChannels);

  // SysStatus at 1Hz (every 5 ticks at 5Hz tick rate)
  if (ctx.tickCount % 5 === 0) {
    ctx.protocol.emitSysStatus({
      timestamp: now,
      cpuLoad: 150 + Math.floor(Math.random() * 50),
      sensorsPresent: SENSOR_MASK,
      sensorsEnabled: SENSOR_MASK,
      sensorsHealthy: SENSOR_MASK,
      voltageMv: Math.round(ctx.droneUpdate.battery!.voltage * 1000),
      currentCa: Math.round((ctx.droneUpdate.battery!.current ?? 0) * 100),
      batteryRemaining: Math.round(ctx.battery),
      dropRateComm: 0,
      errorsComm: 0,
    });
  }

  // Radio at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    ctx.protocol.emitRadio({
      timestamp: now,
      rssi: 180 + Math.floor(Math.random() * 40),
      remrssi: 170 + Math.floor(Math.random() * 40),
      txbuf: 95 + Math.floor(Math.random() * 5),
      noise: 30 + Math.floor(Math.random() * 10),
      remnoise: 32 + Math.floor(Math.random() * 10),
      rxerrors: 0,
      fixed: 0,
      sourceSystemId: 51,
    });
  }

  // EKF at 1Hz
  // An MSP board sends no estimator status.
  if (ctx.tickCount % 5 === 0 && !ctx.protocol.facets.msp) {
    ctx.protocol.emitEkf({
      timestamp: now,
      velocityVariance: 0.01 + Math.random() * 0.03,
      posHorizVariance: 0.02 + Math.random() * 0.04,
      posVertVariance: 0.01 + Math.random() * 0.02,
      compassVariance: 0.01 + Math.random() * 0.06,
      terrainAltVariance: 0.01 + Math.random() * 0.02,
      flags: mockEkfFlags(),
    });
  }

  // Vibration at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    ctx.protocol.emitVibration({
      timestamp: now,
      vibrationX: 5 + Math.random() * 10,
      vibrationY: 5 + Math.random() * 10,
      vibrationZ: 8 + Math.random() * 15,
      clipping0: 0, clipping1: 0, clipping2: 0,
    });
  }

  // Servo output at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    emitMockServoOutputs(ctx.protocol, now, {
      throttle: 0.45 + Math.random() * 0.15, speed: ctx.speed, roll, pitch, turn: (ctx.attitude.yawRate * 180) / Math.PI,
    });
  }

  // Heartbeat at 1Hz, carrying the vehicle's own arm state and mode so a
  // command that changed them (mock-protocol-flight) holds across ticks, and
  // EXTENDED_SYS_STATE with it: the FC's landed state (MAV_LANDED_STATE
  // 1 on the ground, 2 in the air).
  if (ctx.tickCount % 5 === 0) {
    const { armed, mode, airborne } = ctx.protocol.flight;
    ctx.protocol.emitHeartbeat(armed, mode);
    ctx.protocol.emitExtendedSysState({ timestamp: now, vtolState: 0, landedState: armed && airborne ? 2 : 1 });
  }

  // MissionCurrent at 1Hz: the mission item the drone is flying toward.
  if (ctx.tickCount % 5 === 0) ctx.protocol.emitMissionCurrent(ctx.missionSeq);

  // Wind at 1Hz
  if (ctx.tickCount % 5 === 0) {
    const windDir = 180 + Math.sin(ctx.tickCount * 0.01) * 45;
    ctx.protocol.emitWind({
      timestamp: now, direction: windDir,
      speed: 3 + Math.random() * 2, speedZ: -0.2 + Math.random() * 0.4,
    });
  }

  // Terrain at 1Hz
  if (ctx.tickCount % 5 === 0) {
    ctx.protocol.emitTerrain({
      timestamp: now, lat: ctx.pos.lat, lon: ctx.pos.lon,
      terrainHeight: 0, currentHeight: ctx.pos.alt,
      spacing: 30, pending: 0, loaded: 4,
    });
  }

  // ScaledIMU at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    ctx.protocol.emitScaledImu({
      timestamp: now,
      imu: 0,
      xacc: Math.round((roll * 0.1 + (Math.random() - 0.5) * 2) * 100),
      yacc: Math.round((pitch * 0.1 + (Math.random() - 0.5) * 2) * 100),
      zacc: Math.round((-980 + (Math.random() - 0.5) * 5) * 1),
      // Milliradians per second.
      xgyro: Math.round(rollSpeed * 1000),
      ygyro: Math.round(pitchSpeed * 1000),
      zgyro: Math.round(yawSpeed * 1000),
      xmag: Math.round(200 + Math.sin(heading * Math.PI / 180) * 150),
      ymag: Math.round(50 + Math.cos(heading * Math.PI / 180) * 150),
      zmag: Math.round(400 + (Math.random() - 0.5) * 20),
    });
  }

  // HomePosition at 0.2Hz
  if (ctx.tickCount % 25 === 0) {
    const homePath = FLIGHT_PATHS[ctx.pathIndex];
    const homeWp = homePath?.[0];
    if (homeWp) {
      ctx.protocol.emitHomePosition({ timestamp: now, lat: homeWp.lat, lon: homeWp.lon, alt: 0 });
      // The EKF origin sits at home, as it does when the vehicle first gets
      // a GPS lock on the ground.
      ctx.protocol.emitGpsOrigin({ timestamp: now, lat: homeWp.lat, lon: homeWp.lon, alt: 0 });
    }
  }

  // PowerStatus at 1Hz
  if (ctx.tickCount % 5 === 0) {
    ctx.protocol.emitPowerStatus({
      timestamp: now, vcc: 5000 + Math.floor(Math.random() * 100), vservo: 0, flags: 0,
    });
  }

  // DistanceSensor at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    const heightCm = Math.round(ctx.pos.alt * 100 + RANGE_MOUNT_CM + (Math.random() - 0.5) * 20);
    ctx.protocol.emitDistanceSensor({
      timestamp: now,
      // With the ground out of reach a range driver answers one metre past its maximum.
      currentDistance: heightCm > RANGE_MAX_CM ? RANGE_MAX_CM + 100 : heightCm,
      minDistance: RANGE_MIN_CM, maxDistance: RANGE_MAX_CM, orientation: 25, id: 0, covariance: 5,
    });
  }

  // FenceStatus at 1Hz
  if (ctx.tickCount % 5 === 0) {
    ctx.protocol.emitFenceStatus({ timestamp: now, breachStatus: 0, breachCount: 0, breachType: 0 });
  }

  // NavController at ~2Hz
  if (ctx.tickCount % 3 === 0) {
    const targetWpIdx = (ctx.currentWaypointIdx + 1) % path.length;
    const targetWp = path[targetWpIdx];
    const bearing = Math.atan2(targetWp.lon - ctx.pos.lon, targetWp.lat - ctx.pos.lat) * (180 / Math.PI);
    const remainingDist = ctx.segmentDistances[ctx.currentWaypointIdx] ?? 0;
    ctx.protocol.emitNavController({
      timestamp: now,
      navBearing: ((bearing % 360) + 360) % 360,
      targetBearing: ((bearing % 360) + 360) % 360,
      wpDist: Math.round(remainingDist * (1 - ctx.pathProgress)),
      altError: (nextWp.alt - ctx.pos.alt) * (1 - ctx.pathProgress),
      xtrackError: (Math.random() - 0.5) * 2,
    });
  }

  // StatusText
  let newStatusMessageTick = ctx.statusMessageTick + 1;
  const msg = generateStatusMessage({
    waypointIndex: ctx.currentWaypointIdx,
    battery: ctx.battery,
    tickCount: newStatusMessageTick,
  });
  if (msg) {
    ctx.protocol.emitStatusText(msg.severity, msg.text);
  }

  return newStatusMessageTick;
}
