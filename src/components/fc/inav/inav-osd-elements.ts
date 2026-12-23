/**
 * @module fc/inav/inav-osd-elements
 * @description iNav's on-screen display elements, the size of its picture, and
 * how it packs a position. `osd_items_e` only ever grows at its end, so the
 * position in the list is the element's number on every release; how many a
 * board has, it says itself.
 * @license GPL-3.0-only
 */

/** Name, then what stands for it on the grid. */
const NAMED = [
  "Signal strength|RSSI", "Battery voltage|BATT", "Crosshairs|+", "Artificial horizon|AH", "Horizon sidebars|AH|", "On time|ON", "Flight time|FLY",
  "Flight mode|MODE", "Craft name|NAME", "Throttle|THR", "VTX channel|VTX", "Current|A", "Capacity used|mAh", "GPS speed|SPD", "Satellites|SAT",
  "Altitude|ALT", "Roll gains|P.R", "Pitch gains|P.P", "Yaw gains|P.Y", "Power|W", "Longitude|LON", "Latitude|LAT", "Direction home|H.D",
  "Distance home|DIST", "Heading|HDG", "Vertical speed bar|VAR", "Vertical speed|V/S", "Airspeed|ASPD", "On and flight time|O/F", "Clock|RTC",
  "Messages|MESSAGES", "GPS accuracy|HDOP", "Cell voltage|CELL", "Scaled throttle|S.THR", "Heading graph|N..E", "mAh per kilometer|mAh/km",
  "Energy used|Wh", "Capacity left|LEFT", "Capacity left in percent|LEFT%", "Wh per kilometer|Wh/km", "Trip distance|TRIP", "Pitch angle|PTCH",
  "Roll angle|ROLL", "Map, north up|MAP N", "Map from takeoff|MAP T", "Radar|RADAR", "Wind speed|WIND", "Vertical wind|V.WIND",
  "Flight time left before return|T.LEFT", "Distance left before return|D.LEFT", "Heading error to home|H.ERR", "Course hold error|C.ERR",
  "Course hold adjustment|C.ADJ", "Battery voltage without sag|BATT*", "Cell voltage without sag|CELL*", "Battery resistance|mOhm", "Level gains|P.LVL",
  "Position gains|P.XY", "Height gains|P.Z", "Speed gains|V.XY", "Climb gains|V.Z", "Heading gain|P.H", "Board roll|B.R", "Board pitch|B.P",
  "Stick expo|EXPO", "Yaw expo|Y.EXPO", "Throttle expo|T.EXPO", "Pitch rate|R.P", "Roll rate|R.R", "Yaw rate|R.Y", "Manual expo|M.EXPO",
  "Manual yaw expo|M.Y.EXPO", "Manual pitch rate|M.P", "Manual roll rate|M.R", "Manual yaw rate|M.Y", "Cruise throttle|CRU",
  "Pitch to throttle|P2T", "Throttle down pitch|TDP", "Debug|DBG", "Altitude controller output|O.ALT", "Position controller output|O.POS",
  "Speed X controller output|O.VX", "Speed Y controller output|O.VY", "Speed Z controller output|O.VZ", "Position gains output|O.XYZ", "3D speed|3D",
  "Sensor chip temperature|IMU.T", "Barometer temperature|BARO.T", "Temperature 1|T1", "Temperature 2|T2", "Temperature 3|T3", "Temperature 4|T4",
  "Temperature 5|T5", "Temperature 6|T6", "Temperature 7|T7", "Temperature 8|T8", "Altitude above sea level|MSL", "Plus code|PLUS",
  "Map scale|SCALE", "Map reference|REF", "G-force|G", "G-force X|GX", "G-force Y|GY", "G-force Z|GZ", "Stick source|RC", "VTX power|VTXP",
  "ESC speed|RPM", "ESC temperature|ESC.T", "Azimuth|AZ", "Signal in dBm|dBm", "Link quality|LQ", "Signal to noise|SNR", "Transmitter power|TXP",
  "Global variable 0|GV0", "Global variable 1|GV1", "Global variable 2|GV2", "Global variable 3|GV3", "Throttle attenuation|TPA",
  "Navigation smoothness|SMTH", "Firmware version|VER", "Rangefinder|RNG", "Burst time left|BURST", "Current limit|A.LIM", "Power limit|W.LIM",
  "Glide slope|SLOPE", "Highest GPS speed|SPD+", "Highest 3D speed|3D+", "Highest airspeed|ASPD+", "Active profile|PROF", "Mission|WP",
  "Switch 1|SW1", "Switch 2|SW2", "Switch 3|SW3", "Switch 4|SW4", "Attenuation time|TPA.T", "Level trim|TRIM", "Glide time left|GL.T",
  "Glide range|GL.R", "Climb efficiency|CLB", "Mission number|WP#", "Ground course|COG", "Cross-track error|XTE", "Pilot name|PILOT",
  "Pan servo centered|PAN", "Multi-function|MULTI", "Odometer|ODO", "Pilot logo|LOGO", "Custom element 1|C1", "Custom element 2|C2",
  "Custom element 3|C3", "Traffic warning|TFC!", "Traffic|TFC", "Blackbox|LOG", "Formation flight|FORM", "Custom element 4|C4", "Custom element 5|C5",
  "Custom element 6|C6", "Custom element 7|C7", "Custom element 8|C8", "Downlink quality|LQ.D", "Downlink power|RXP", "Radio band|BAND",
  "Radio mode|RATE", "Course to fence|F.DIR", "Distance to fence|F.DST", "Height to fence|F.ALT", "Altitude response|A.RSP",
  "Lowest ground speed|SPD-", "Throttle gauge|T.GAU",
] as const;

export interface OsdElement {
  id: number;
  name: string;
  text: string;
}

export function osdElement(id: number): OsdElement {
  const entry = NAMED[id];
  if (!entry) return { id, name: `Element ${id}`, text: `E${id}` };
  // The sidebars' own sign holds the separator, so only the first one splits.
  const at = entry.indexOf("|");
  return { id, name: entry.slice(0, at), text: entry.slice(at + 1) };
}

/** Columns and rows by `videoSystem_e`: automatic, PAL, NTSC, HDZero, DJI WTFOS, Avatar, DJI compatible, the same in HD, DJI native. */
const CANVAS = [[30, 16], [30, 16], [30, 13], [50, 18], [60, 22], [53, 20], [30, 16], [53, 20], [53, 20]] as const;
export const osdCanvas = (videoSystem: number | undefined): readonly [cols: number, rows: number] => CANVAS[videoSystem ?? 0] ?? CANVAS[0];

// OSD_POS and OSD_VISIBLE_FLAG: x in bits 0-5, y in bits 6-11, shown in bit 13.
const FIELD = 0x3f;
const SHOWN = 0x2000;

export const isShown = (position: number) => (position & SHOWN) !== 0;
export const cellOf = (position: number) => ({ x: position & FIELD, y: (position >> 6) & FIELD });
/** The element at another cell, with whatever else its word holds. */
export const movedTo = (position: number, x: number, y: number) => (position & ~(FIELD | (FIELD << 6))) | (x & FIELD) | ((y & FIELD) << 6);
export const toggled = (position: number) => position ^ SHOWN;
