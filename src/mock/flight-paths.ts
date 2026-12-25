/**
 * GPS waypoint routes for demo drones.
 * Each path is a closed loop : drone cycles through waypoints continuously.
 */

export interface PathWaypoint {
  lat: number;
  lon: number;
  alt: number; // meters AGL
  speed: number; // m/s target ground speed
}

/**
 * Path 0: Alpha-1 : Security patrol loop (Bangalore, HAL area).
 */
const PATROL_LOOP_A: PathWaypoint[] = [
  { lat: 12.950, lon: 77.666, alt: 40, speed: 8 },
  { lat: 12.952, lon: 77.668, alt: 45, speed: 8 },
  { lat: 12.954, lon: 77.670, alt: 40, speed: 8 },
  { lat: 12.953, lon: 77.673, alt: 45, speed: 8 },
  { lat: 12.951, lon: 77.674, alt: 40, speed: 8 },
  { lat: 12.949, lon: 77.672, alt: 45, speed: 8 },
  { lat: 12.948, lon: 77.669, alt: 40, speed: 8 },
  { lat: 12.949, lon: 77.667, alt: 45, speed: 8 },
];

/**
 * Path 1: Bravo-2 : Survey grid pattern (Bangalore, Whitefield area).
 */
const SURVEY_GRID_A: PathWaypoint[] = [
  { lat: 12.955, lon: 77.673, alt: 80, speed: 5 },
  { lat: 12.957, lon: 77.673, alt: 80, speed: 5 },
  { lat: 12.957, lon: 77.676, alt: 80, speed: 5 },
  { lat: 12.955, lon: 77.676, alt: 80, speed: 5 },
  { lat: 12.955, lon: 77.679, alt: 80, speed: 5 },
  { lat: 12.957, lon: 77.679, alt: 80, speed: 5 },
  { lat: 12.957, lon: 77.682, alt: 80, speed: 5 },
  { lat: 12.955, lon: 77.682, alt: 80, speed: 5 },
  { lat: 12.953, lon: 77.682, alt: 80, speed: 5 },
  { lat: 12.953, lon: 77.679, alt: 80, speed: 5 },
  { lat: 12.953, lon: 77.676, alt: 80, speed: 5 },
  { lat: 12.953, lon: 77.673, alt: 80, speed: 5 },
];

/**
 * Path 2: Echo-5 : SAR search pattern (Bangalore, south of HAL).
 */
const SAR_SEARCH_A: PathWaypoint[] = [
  { lat: 12.940, lon: 77.683, alt: 60, speed: 10 },
  { lat: 12.942, lon: 77.686, alt: 65, speed: 10 },
  { lat: 12.944, lon: 77.683, alt: 60, speed: 10 },
  { lat: 12.942, lon: 77.680, alt: 65, speed: 10 },
  { lat: 12.940, lon: 77.677, alt: 60, speed: 10 },
  { lat: 12.938, lon: 77.680, alt: 65, speed: 10 },
  { lat: 12.938, lon: 77.686, alt: 60, speed: 10 },
  { lat: 12.940, lon: 77.689, alt: 65, speed: 10 },
];

/**
 * Path 3: Lima-12 : helicopter survey loop (SW Bangalore offset).
 */
const INAV_QUAD_LOOP: PathWaypoint[] = [
  { lat: 12.925, lon: 77.600, alt: 50, speed: 6 },
  { lat: 12.927, lon: 77.603, alt: 55, speed: 6 },
  { lat: 12.929, lon: 77.600, alt: 50, speed: 6 },
  { lat: 12.927, lon: 77.597, alt: 55, speed: 6 },
  { lat: 12.925, lon: 77.600, alt: 50, speed: 6 },
  { lat: 12.923, lon: 77.603, alt: 55, speed: 6 },
];

/**
 * Path 4: Golf : iNav fixed-wing circuit (SW Bangalore, wider loop).
 */
const INAV_FW_CIRCUIT: PathWaypoint[] = [
  { lat: 12.920, lon: 77.595, alt: 80, speed: 15 },
  { lat: 12.924, lon: 77.600, alt: 85, speed: 15 },
  { lat: 12.920, lon: 77.605, alt: 80, speed: 15 },
  { lat: 12.916, lon: 77.600, alt: 85, speed: 15 },
];

/**
 * Path 5: India-9 : ground-rover loop on the trail round the lake.
 */
const ROVER_GROUND_LOOP: PathWaypoint[] = [
  { lat: 12.92343, lon: 77.64021, alt: 0, speed: 3 },
  { lat: 12.92354, lon: 77.64027, alt: 0, speed: 3 },
  { lat: 12.92321, lon: 77.64134, alt: 0, speed: 3 },
  { lat: 12.92403, lon: 77.64449, alt: 0, speed: 3 },
  { lat: 12.92403, lon: 77.6446, alt: 0, speed: 3 },
  { lat: 12.92326, lon: 77.64514, alt: 0, speed: 3 },
  { lat: 12.92287, lon: 77.64528, alt: 0, speed: 3 },
  { lat: 12.92212, lon: 77.64454, alt: 0, speed: 3 },
  { lat: 12.92143, lon: 77.64395, alt: 0, speed: 3 },
  { lat: 12.92015, lon: 77.6429, alt: 0, speed: 3 },
  { lat: 12.91893, lon: 77.64203, alt: 0, speed: 3 },
  { lat: 12.91804, lon: 77.64122, alt: 0, speed: 3 },
  { lat: 12.91704, lon: 77.64014, alt: 0, speed: 3 },
  { lat: 12.91668, lon: 77.63958, alt: 0, speed: 3 },
  { lat: 12.91647, lon: 77.63903, alt: 0, speed: 3 },
  { lat: 12.91679, lon: 77.63869, alt: 0, speed: 3 },
  { lat: 12.91701, lon: 77.63863, alt: 0, speed: 3 },
  { lat: 12.91967, lon: 77.63878, alt: 0, speed: 3 },
  { lat: 12.92074, lon: 77.63902, alt: 0, speed: 3 },
  { lat: 12.92157, lon: 77.6393, alt: 0, speed: 3 },
  { lat: 12.92317, lon: 77.64009, alt: 0, speed: 3 },
];

/**
 * Path 6: Juliet-10 : boat / sailboat loop on the lake, round its island.
 */
const BOAT_WATER_LOOP: PathWaypoint[] = [
  { lat: 12.92211, lon: 77.6413, alt: 0, speed: 2 },
  { lat: 12.92221, lon: 77.64213, alt: 0, speed: 2 },
  { lat: 12.9216, lon: 77.6427, alt: 0, speed: 2 },
  { lat: 12.92081, lon: 77.64245, alt: 0, speed: 2 },
  { lat: 12.92034, lon: 77.64214, alt: 0, speed: 2 },
  { lat: 12.91999, lon: 77.64178, alt: 0, speed: 2 },
  { lat: 12.91955, lon: 77.6413, alt: 0, speed: 2 },
  { lat: 12.91922, lon: 77.64036, alt: 0, speed: 2 },
  { lat: 12.92, lon: 77.63986, alt: 0, speed: 2 },
  { lat: 12.92081, lon: 77.63996, alt: 0, speed: 2 },
  { lat: 12.92137, lon: 77.6403, alt: 0, speed: 2 },
  { lat: 12.92182, lon: 77.6407, alt: 0, speed: 2 },
];

/**
 * Path 7: Mike-13 : submarine survey box in the lake's open north-east.
 */
const SUB_SURVEY_BOX: PathWaypoint[] = [
  { lat: 12.9224, lon: 77.6434, alt: 0, speed: 1 },
  { lat: 12.9226, lon: 77.6437, alt: 0, speed: 1 },
  { lat: 12.9224, lon: 77.644, alt: 0, speed: 1 },
  { lat: 12.9222, lon: 77.6437, alt: 0, speed: 1 },
];

export const FLIGHT_PATHS: PathWaypoint[][] = [
  PATROL_LOOP_A,
  SURVEY_GRID_A,
  SAR_SEARCH_A,
  INAV_QUAD_LOOP,
  INAV_FW_CIRCUIT,
  ROVER_GROUND_LOOP,
  BOAT_WATER_LOOP,
  SUB_SURVEY_BOX,
];

/**
 * Interpolate position between two waypoints.
 * Returns { lat, lon, alt, heading, progress (0-1) }.
 */
export function interpolatePath(
  from: PathWaypoint,
  to: PathWaypoint,
  t: number
): { lat: number; lon: number; alt: number; heading: number } {
  const lat = from.lat + (to.lat - from.lat) * t;
  const lon = from.lon + (to.lon - from.lon) * t;
  const alt = from.alt + (to.alt - from.alt) * t;

  // Calculate heading
  const dLon = to.lon - from.lon;
  const y = Math.sin(dLon * (Math.PI / 180)) * Math.cos(to.lat * (Math.PI / 180));
  const x =
    Math.cos(from.lat * (Math.PI / 180)) * Math.sin(to.lat * (Math.PI / 180)) -
    Math.sin(from.lat * (Math.PI / 180)) * Math.cos(to.lat * (Math.PI / 180)) * Math.cos(dLon * (Math.PI / 180));
  const heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

  return { lat, lon, alt, heading };
}
