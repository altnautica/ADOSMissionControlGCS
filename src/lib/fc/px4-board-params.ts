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
  /^PWM_(MAIN|AUX)_(FUNC|TIM|MIN|MAX|DIS|FAIL)\d+$/,
  /^UAVCAN_EC_(FUNC|MIN|MAX|FAIL)\d+$/,
  // Serial ports, and the port each driver runs on.
  /^SER_(TEL\d|GPS\d|EXT2|URT6|RC|WIFI)_BAUD$/,
  /^(MAV_[012]|GPS_[12])_CONFIG$/,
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
