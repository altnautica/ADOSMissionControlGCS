/**
 * @module lib/fc/option-words
 * @description A firmware's option names as an operator reads them. Many are
 * documented as identifiers ("ArmOrDisarm", "actuator_1_max", "FIRST_ARM") and
 * others in title case; all read here as a short sentence. A word this file
 * does not know stays exactly as documented, so product names, modes and
 * protocols are never taken apart.
 * @license GPL-3.0-only
 */

/** Plain words: split out of an identifier, and lower case inside a label. */
const WORDS = new Set((
  "a above accel accept action active actuator adaptive add affinity after ahead airborne airplane airspeed all allow always amplitude analog and angle antenna any applied approach arm armed arming arrow arrows as at attitude automatic auxiliary available avoidance " +
  "back backup band bank baro barometer base baseline battery beacon before below best bitrate body boost both bottom braking brighter brightness bus button by bypass " +
  "calibrate calibration camera cancel cell center centered change channel channels check checks clear climb clockwise closed coil commands compact compass compensated complete config configuration conflicts constant continue control controller cooling correction critical cruise current curve custom cycle " +
  "data database debug default delay deploy depth descend descent detect detection device differential digital dimmer direct direction directions disable disabled disarm disarmed discrete disk do does down download drive driver drop dual during " +
  "either emergency enable enabled enforce engine error every everything except exclusion expected extended external " +
  "failsafe fallback fast feed fence field fifth filter filtered finder first fixed flag flight floor flow focus follow force forced forward fourth frame frames from front fuel full function fuse " +
  "gain gear generic gimbal gripper ground harmonic has head heading headroom height helicopter hexacopter high hold home horizontal hot hover " +
  "ignore image imperial in include inclusion increase indicator info initial input instance interlock internal invert inverted is " +
  "landing last lateral launch learn least left level leveling lens light limit limited limits location lock log logging longer longitudinal loss lost low lower " +
  "main maintenance manual master matrix max maximum measured medium memory messages metric mid middle min minimum mismatch mission mixer mode momentary monitor motor motors mount move moving multicast multirotor " +
  "navigation nearest neutral never no none normal not nothing number obstacle octocopter of off offset on once one only operation optical option options or origin other out output outputs over override overrides own " +
  "parachute passthrough pause per percent performance pilot pin pitch plane point position power precision preferred pressure primary priority processing profile proximity pulse pump " +
  "quadcopter quality radio raising rally range rangefinder rate ratio raw rear receiver record recorded recording recovery relative relay release replay report require required reset rest restart resume retract return reverse reversed right roll rotation rover rudder runtime " +
  "safety satellite save screen scripting second secondary select selected send sensor sensors sent serial servo servos set setting settings setup seventh short show shutter shutdown signal simple single sixth slow small soft source speed spinner spoiler sprayer stabilization standard start state static steering step stick sticks stop storage stream strict surface switch system " +
  "takeoff target targeting telemetry temperature terrain test than the then thermal third throttle through throw tilt time timer to toggle top towards track tracking traffic trainer transition transmitter trigger trim turn turns two type ultra unchanged until unhealthy up update upward use used user using " +
  "vane velocity vertical very video visual voltage wait warning warnings waypoint waypoints when while wind wing with without yaw yes zero zoom"
).split(" "));

/** Split out of an identifier too, but the name of a flight mode where it stands alone: "RTL or Land". */
const MODES = new Set("auto land loiter circle brake guided acro stabilize flip drift sport standby training turtle".split(" "));

/** Identifiers their parts do not explain. */
const IDENTIFIERS: Readonly<Record<string, string>> = {
  ArmDisarm: "arm/disarm", EnforcePreArmChecks: "enforce pre-arm checks", SetPoint: "setpoint", FlowHold: "flow hold", FLOWHOLD: "flow hold", ALTHOLD: "AltHold", POSHOLD: "PosHold", SMARTRTL: "SmartRTL", AUTOTUNE: "AutoTune",
};
const LABELS: Readonly<Record<string, string>> = { AUTO: "Automatic", NO_DATA: "No data", Rx: "Receive", Tx: "Transmit",
  MAH: "mAh", MWH: "mWh", WH: "Wh", ATTI: "Attitude", SPIFLASH: "Flash memory", SDCARD: "SD card",
  FREQUENCYGROUP_5G8: "5.8 GHz", FREQUENCYGROUP_2G4: "2.4 GHz", FREQUENCYGROUP_1G3: "1.3 GHz",
  PEDESTRIAN: "Pedestrian", AUTOMOTIVE: "Automotive", AIR_1G: "Airborne, up to 1 g", AIR_2G: "Airborne, up to 2 g", AIR_4G: "Airborne, up to 4 g", SEA: "Sea", MOWER: "Mower",
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const isPlain = (word: string) => WORDS.has(word.toLowerCase());
const isMode = (word: string) => MODES.has(word.toLowerCase());

/** "ArmOrDisarm" as "arm or disarm"; null when a part is not a plain word, an acronym or a number. */
function splitIdentifier(word: string): string | null {
  if (/^[a-z]+(_[a-z0-9]+)+$/.test(word)) return word.replaceAll("_", " ");
  // DO_LAND_START and its like are mission commands.
  if (word.startsWith("DO_")) return null;
  if (word.includes("_")) {
    const parts = word.split("_");
    if (/^[A-Z0-9]+_(in|out)$/.test(word)) return parts.join(" ");
    return parts.every((part) => /^[A-Z]+$/.test(part) && (isPlain(part) || isMode(part))) ? parts.join(" ").toLowerCase() : null;
  }
  const parts: string[] = word.match(/\d+[A-Z](?![a-z])|[A-Z][A-Z0-9]*(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? [];
  // "6DoF", "SToRM32": a lone letter or number in front is part of a name.
  if (parts.length < 2 || parts[0].length === 1 || /^\d/.test(parts[0])) return null;
  const words = parts.filter((part) => /[a-z]/.test(part));
  if (words.length === 0 || !words.every((part) => isPlain(part) || isMode(part))) return null;
  return parts.map((part) => (/[a-z]/.test(part) ? part.toLowerCase() : part)).join(" ");
}

export function readableOption(label: string): string {
  // "Motor(s)" is one word.
  const text = label.trim().replace(/(\S)\((?!s\))/g, "$1 (");
  if (text in LABELS) return LABELS[text];
  // ADS-B size classes: the longest and the widest an aircraft in it may be.
  const size = /^L(\d+)(P5)?W(\d+)(P5)?$/.exec(text);
  if (size) return `${size[1]}${size[2] ? ".5" : ""} × ${size[3]}${size[4] ? ".5" : ""} m`;
  const bitrate = /^(\d+)M$/.exec(text);
  if (bitrate) return `${bitrate[1]} Mbit/s`;
  // Lower case for every word or for none: "Yaw lock", never "Mount yaw Lock".
  const titled = text.match(/(?<=\W)[A-Z][a-z]+\b/g) ?? [];
  const lowers = titled.every((word) => isPlain(word) || isMode(word));
  return text.replace(/\w+/g, (word, at: number) => {
    const opens = at === 0;
    if (/[.:]\s+$/.test(text.slice(0, at))) return word;
    const frequency = /^(\d+)k[hH]z$/i.exec(word);
    if (frequency) return `${frequency[1]} kHz`;
    const split = IDENTIFIERS[word] ?? (word === text || !/^[A-Z_]+$/.test(word) ? splitIdentifier(word) : null);
    if (split !== null) return opens ? capital(split) : split;
    // Written loud: "LOITER mode", "NONE".
    if (/^[A-Z]{2,}$/.test(word) && (word.length > 2 || word === text) && (isPlain(word) || isMode(word))) {
      return opens || isMode(word) ? capital(word.toLowerCase()) : word.toLowerCase();
    }
    if (opens) return word === word.toLowerCase() && (isPlain(word) || isMode(word)) ? capital(word) : word;
    return lowers && /^[A-Z][a-z]+$/.test(word) && isPlain(word) ? word.toLowerCase() : word;
  });
}

const readable = new WeakMap<ReadonlyMap<number, string>, ReadonlyMap<number, string>>();

/** The options or bits of a parameter with readable names; one result per table, so rows keep their identity. */
export function readableOptions(options: ReadonlyMap<number, string>): ReadonlyMap<number, string> {
  let named = readable.get(options);
  if (!named) {
    const labels = [...options].map(([code, label]) => [code, readableOption(label)] as const);
    const uses = Map.groupBy(labels, ([, label]) => label);
    // Two options the firmware calls the same are told apart by their value.
    named = new Map(labels.map(([code, label]) => [code, (uses.get(label)?.length ?? 0) > 1 ? `${label} (${code})` : label]));
    readable.set(options, named);
  }
  return named;
}
