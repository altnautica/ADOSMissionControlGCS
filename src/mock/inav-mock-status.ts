/**
 * The status the demo iNav board sends besides its telemetry: navigation state,
 * arming flags and one ADS-B contact.
 *
 * @license GPL-3.0-only
 */

import type { CallbackStore } from "@/lib/protocol/mavlink-adapter/callbacks";

export interface INavMockStatus {
  flying: boolean;
  armed: boolean;
  lat: number;
  lon: number;
  /** Epoch ms. */
  now: number;
}

export function emitINavStatus(cbs: CallbackStore, { flying, armed, lat, lon, now }: INavMockStatus): void {
  // iNav status words, so NavStatePill, TrafficPill and the pre-arm checks render against the demo drone as against a real FC.
  // In flight, cycle every 15 s through idle, a waypoint leg and RTH en
  // route, using the MSP_NAV_STATUS mode/state/action values the firmware
  // sends. On the ground navigation is idle.
  const modeCycle = [0, 3, 2]; // MW_GPS_MODE NONE, NAV, RTH
  const stateCycle = [0, 5, 2]; // MW_NAV_STATE NONE, WP_ENROUTE, RTH_ENROUTE
  const actionCycle = [0, 1, 0]; // NAV_WP_ACTION none, WAYPOINT, none
  const cycleIdx = flying ? Math.floor(now / 15000) % stateCycle.length : 0;
  for (const cb of cbs.navStatusCallbacks) cb(modeCycle[cycleIdx], stateCycle[cycleIdx], actionCycle[cycleIdx]);
  // Arming flags: iNav's word carries ONLY the reasons arming is disabled,
  // and its enum starts at ARMED = 1<<2 — bits 0 and 1 are undefined and
  // the firmware never sets them. So "ready to arm" is the empty word.
  // While disarmed, every ~30 s raise NOT_LEVEL (bit 8) so the pre-arm
  // checks show a blocker; while armed the word carries ARMED | WAS_EVER_ARMED.
  const flags = armed ? 0x0000000c
    : Math.floor(now / 30000) % 2 === 0 ? 0x00000000 : 0x00000100;
  for (const cb of cbs.armingFlagsCallbacks) cb(flags, null);
  // One simulated ADS-B aircraft orbiting 2 km east of the aircraft, as the
  // FC's ADS-B receiver reports it, so the TrafficPill shows a live contact.
  const orbitBearing = (now / 200) % 360;
  const rad = (orbitBearing * Math.PI) / 180;
  for (const cb of cbs.adsbVehicleCallbacks) {
    cb({
      timestamp: now,
      icao: 0xABCDEF,
      callsign: "DEMO01",
      lat: lat + (0.018 * Math.sin(rad)),
      lon: lon + (0.018 * Math.cos(rad)),
      altitudeM: 1200,
      altitudeGeometric: true,
      headingDeg: (orbitBearing + 90) % 360,
      emitterType: 1,
      tslc: 0,
    });
  }
}
