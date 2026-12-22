/**
 * @module fc/osd/ap-osd-elements
 * @description ArduPilot's display elements and their parameters. Element
 * BAT_VOLT on screen n is three of them: OSDn_BAT_VOLT_EN, _X (column) and _Y
 * (row). Which elements exist depends on the build.
 * @license GPL-3.0-only
 */

/** Screens 1 to 4 carry elements. */
export const OSD_SCREENS = [1, 2, 3, 4] as const;

/** By AP_OSD_Screen item: its name, and what stands for it on the picture while no reading does. */
export const AP_OSD_ELEMENTS: Readonly<Record<string, readonly [name: string, short: string]>> = {
  ACRVOLT: ["Average cell resting voltage", "ACRV"],
  ALTITUDE: ["Altitude", "ALT"],
  ARMING: ["Arming status", "ARM"],
  ASPD1: ["Airspeed sensor 1", "AS1"],
  ASPD2: ["Airspeed sensor 2", "AS2"],
  ASPEED: ["Airspeed", "AS"],
  ATEMP: ["Airspeed sensor temperature", "ATMP"],
  AVGCELLV: ["Average cell voltage", "CELL"],
  BAT_VOLT: ["Battery voltage", "BATT"],
  BAT2_VLT: ["Battery 2 voltage", "BAT2"],
  BAT2USED: ["Battery 2 used", "mAh2"],
  BATTBAR: ["Battery bar", "BAR"],
  BATUSED: ["Battery used", "mAh"],
  BTEMP: ["Barometer 2 temperature", "BTMP"],
  CALLSIGN: ["Callsign", "CALL"],
  CELLVOLT: ["Cell voltage", "CELL"],
  CLIMBEFF: ["Climb efficiency", "CE"],
  CLK: ["Clock", "CLK"],
  COMPASS: ["Compass", "CMP"],
  CRSSHAIR: ["Crosshair", "+"],
  CURRENT: ["Current", "AMP"],
  CURRENT2: ["Battery 2 current", "AMP2"],
  DIST: ["Distance flown", "TRIP"],
  EFF: ["Efficiency", "EFF"],
  ESCAMPS: ["ESC current", "ESCA"],
  ESCRPM: ["ESC speed", "ERPM"],
  ESCTEMP: ["ESC temperature", "ETMP"],
  FENCE: ["Fence", "FNC"],
  FLTIME: ["Flight time", "TIME"],
  FLTMODE: ["Flight mode", "MODE"],
  GPSLAT: ["Latitude", "LAT"],
  GPSLONG: ["Longitude", "LON"],
  GSPEED: ["Ground speed", "GS"],
  HDOP: ["Satellite accuracy", "HDOP"],
  HEADING: ["Heading", "HDG"],
  HOME: ["Home distance and direction", "HOME"],
  HOMEDIR: ["Home direction", "DIR"],
  HOMEDIST: ["Home distance", "DIST"],
  HORIZON: ["Horizon", "HOR"],
  LINK_Q: ["Receiver link quality", "LQ"],
  MESSAGE: ["Messages", "MSG"],
  PITCH: ["Pitch angle", "PTCH"],
  PLUSCODE: ["Plus code", "PLUS"],
  POWER: ["Power", "PWR"],
  RC_ANT: ["Radio antenna", "ANT"],
  RC_LQ: ["Radio link quality", "RQLY"],
  RC_PWR: ["Radio transmit power", "RPWR"],
  RC_SNR: ["Radio signal to noise", "SNR"],
  RESTVOLT: ["Battery resting voltage", "RST"],
  RNGF: ["Rangefinder", "RNG"],
  ROLL: ["Roll angle", "ROLL"],
  RPM: ["Rotor speed", "RPM"],
  RSSI: ["Signal strength", "RSSI"],
  RSSIDBM: ["Signal strength in dBm", "dBm"],
  SATS: ["Satellites", "SAT"],
  SIDEBARS: ["Side bars", "||"],
  STATS: ["Flight statistics", "STAT"],
  TEMP: ["Barometer temperature", "TEMP"],
  TER_HGT: ["Height above terrain", "TERR"],
  THROTTLE: ["Throttle", "THR"],
  VSPEED: ["Vertical speed", "VS"],
  VTX_PWR: ["Video transmitter power", "VTX"],
  WAYPOINT: ["Next waypoint", "WP"],
  WIND: ["Wind", "WND"],
  XTRACK: ["Off track", "XTRK"],
};

const ELEMENT_ENABLE = /^OSD([1-4])_(\w+)_EN$/;

/** The elements this vehicle's build has on a screen; all of them while its list is not known. */
export function screenElements(screen: number, names: Iterable<string> | null): string[] {
  if (!names) return Object.keys(AP_OSD_ELEMENTS);
  const found = [...names].flatMap((name) => {
    const [, on, id] = ELEMENT_ENABLE.exec(name) ?? [];
    return Number(on) === screen ? [id] : [];
  });
  return found.sort((a, b) => elementName(a).localeCompare(elementName(b)));
}

export const elementName = (id: string): string => AP_OSD_ELEMENTS[id]?.[0] ?? id;

/** The three parameters that place one element on one screen. */
export function elementParams(screen: number, id: string): { en: string; x: string; y: string } {
  const base = `OSD${screen}_${id}`;
  return { en: `${base}_EN`, x: `${base}_X`, y: `${base}_Y` };
}

export interface Placed {
  id: string;
  on: boolean;
  x: number;
  y: number;
}

/** Ready-made layouts: the elements they show, as [column, row]. Everything else is switched off. */
export const OSD_LAYOUTS: Readonly<Record<"racing" | "cruise" | "minimal", Readonly<Record<string, readonly [x: number, y: number]>>>> = {
  racing: {
    ALTITUDE: [1, 1], BAT_VOLT: [24, 1], RSSI: [26, 0], FLTMODE: [12, 14], THROTTLE: [24, 8], ARMING: [12, 7],
  },
  cruise: {
    ALTITUDE: [1, 1], BAT_VOLT: [23, 1], RSSI: [26, 0], SATS: [1, 0], FLTMODE: [12, 14], GSPEED: [1, 8], HEADING: [12, 0],
    HOMEDIST: [23, 14], HORIZON: [12, 7], COMPASS: [1, 14], VSPEED: [1, 10], CURRENT: [23, 2], BATUSED: [23, 3], MESSAGE: [1, 13], ARMING: [12, 6],
  },
  minimal: { BAT_VOLT: [24, 0], FLTMODE: [12, 14], ARMING: [12, 7] },
};
