/**
 * @module fc/px4-board-params
 * @description PX4 parameters the firmware generates per board. A build only
 * has the outputs, serial ports and drivers its board defines, so these are
 * not in the bundled metadata, which is built without a board. The vehicle
 * itself says which of them exist.
 * @license GPL-3.0-only
 */

const BOARD_FAMILIES: readonly RegExp[] = [
  // Output modules: function, timer and limits per channel.
  /^PWM_(MAIN|AUX)_((FUNC|TIM|MIN|MAX|DIS|FAIL)\d+|REV)$/,
  /^UAVCAN_EC_((FUNC|MIN|MAX|FAIL)\d+|REV)$/,
  // The CAN bus itself.
  /^UAVCAN_ENABLE$/,
  // Serial ports, and the port each driver runs on.
  /^SER_(TEL\d|GPS\d|EXT2|URT6|RC|WIFI)_BAUD$/,
  /^(MAV_[012]|GPS_[12]|UXRCE_DDS)_(CONFIG|CFG)$/,
  // Drivers that are compiled in per board.
  /^SENS_EN_(MB12XX|LL40LS|SF1XX)$/,
  // The analog battery driver.
  /^BAT[12]_(V_DIV|A_PER_V)$/,
  /^BAT_V_OFFS_CURR$/,
];

/** The name belongs to a family PX4 generates from the board definition. */
export function isPx4BoardParam(name: string): boolean {
  return BOARD_FAMILIES.some((family) => family.test(name));
}

const TIMER_PROTOCOLS: ReadonlyMap<number, string> = new Map([
  [-8, "BDShot150"], [-7, "BDShot300"], [-6, "BDShot600"],
  [-5, "DShot150"], [-4, "DShot300"], [-3, "DShot600"], [-1, "OneShot"],
  [50, "PWM 50 Hz"], [100, "PWM 100 Hz"], [200, "PWM 200 Hz"], [400, "PWM 400 Hz"],
]);

const DRIVERS = new Map<string, ReadonlyMap<number, string>>([
  ["SENS_EN_MB12XX", new Map([[0, "Disabled"], [1, "Enabled"]])],
  ["SENS_EN_LL40LS", new Map([[0, "Disabled"], [1, "PWM"], [2, "I2C"]])],
  ["SENS_EN_SF1XX", new Map([
    [0, "Disabled"], [1, "SF10/a"], [2, "SF10/b"], [3, "SF10/c"], [4, "SF11/c"], [5, "SF/LW20/b"], [6, "SF/LW20/c"], [7, "SF/LW30/d"],
    [8, "GRF250"], [9, "GRF500"],
  ])],
  ["UAVCAN_ENABLE", new Map([
    [0, "Disabled"], [1, "Sensors, addresses set by hand"], [2, "Sensors, automatic"], [3, "Sensors and speed controllers, automatic"],
  ])],
]);

/** The serial connectors a service can run on: the value that picks one, and its speed. */
export const PX4_PORTS: readonly { name: string; code: number; baud: string }[] = [
  { name: "TELEM1", code: 101, baud: "SER_TEL1_BAUD" },
  { name: "TELEM2", code: 102, baud: "SER_TEL2_BAUD" },
  { name: "TELEM3", code: 103, baud: "SER_TEL3_BAUD" },
  { name: "TELEM4", code: 104, baud: "SER_TEL4_BAUD" },
  { name: "GPS1", code: 201, baud: "SER_GPS1_BAUD" },
  { name: "GPS2", code: 202, baud: "SER_GPS2_BAUD" },
  { name: "GPS3", code: 203, baud: "SER_GPS3_BAUD" },
  { name: "EXT2", code: 401, baud: "SER_EXT2_BAUD" },
];

/** Values of every *_CONFIG port selector. A board has only some of them. */
const SERVICE_PORTS: ReadonlyMap<number, string> = new Map([
  [0, "Disabled"],
  ...Array.from({ length: 9 }, (_, i): [number, string] => [i + 1, `UART ${i + 1}`]),
  ...PX4_PORTS.map(({ code, name }): [number, string] => [code, name]),
  [300, "Radio controller"], [301, "Wi-Fi port"], [1000, "Ethernet"],
]);

const BAUD_RATES: ReadonlyMap<number, string> = new Map([
  [0, "Auto"],
  ...[9600, 19200, 38400, 57600, 115200, 230400, 460800, 500000, 921600, 1000000, 1500000, 2000000, 3000000].map((rate): [number, string] => [rate, String(rate)]),
]);

/** The choices of a board parameter, which no bundled metadata describes. */
export function px4BoardParamEnum(name: string): ReadonlyMap<number, string> | undefined {
  if (/^PWM_(MAIN|AUX)_TIM\d+$/.test(name)) return TIMER_PROTOCOLS;
  if (/^((MAV|GPS)_\d_CONFIG|UXRCE_DDS_CFG)$/.test(name)) return SERVICE_PORTS;
  if (/^SER_\w+_BAUD$/.test(name)) return BAUD_RATES;
  return DRIVERS.get(name);
}

const OUTPUT_BITS: ReadonlyMap<number, string> = new Map(Array.from({ length: 16 }, (_, i) => [i, `Output ${i + 1}`]));

/** The bits of a board parameter. The bundled metadata has the main bank as the simulator names it. */
export const px4BoardParamBits = (name: string): ReadonlyMap<number, string> | undefined =>
  /^(PWM_(MAIN|AUX)|UAVCAN_EC)_REV$/.test(name) ? OUTPUT_BITS : undefined;

/** The documented parameter that reads the same: every output picks from one list of functions. */
export const px4DocumentedTwin = (name: string): string =>
  /^(PWM_(MAIN|AUX)|UAVCAN_EC)_FUNC\d+$/.test(name) ? "PWM_MAIN_FUNC1" : name;
