/**
 * The mode switch of a demo vehicle's transmitter: the pulse on the vehicle's
 * own mode channel that selects the slot holding the mode it is in.
 *
 * @license GPL-3.0-only
 */

import { PX4_DEFAULT_CALIBRATION, px4ModeBands } from "@/lib/protocol/firmware/px4-mode-channel";
import { px4ModeToSlot } from "@/lib/protocol/firmware/px4-flight-mode-slots";
import type { MockProtocol } from "./mock-protocol";

/** A pulse inside each of ArduPilot's six fixed bands. */
const ARDUPILOT_PULSES = [1115, 1295, 1425, 1555, 1685, 1875];

/** The value a mode slot holds for the vehicle's mode; null when no slot can hold it. */
function slotValue(protocol: MockProtocol, px4: boolean): number | null {
  if (px4) return px4ModeToSlot(protocol.flight.mode);
  try {
    return protocol.getFirmwareHandler().encodeFlightMode(protocol.flight.mode).customMode;
  } catch {
    return null;
  }
}

/** The pulse in the middle of a PX4 slot, by the channel's own calibration. */
function px4Pulse(param: (name: string) => number | undefined, channel: number, slot: number): number {
  const d = PX4_DEFAULT_CALIBRATION;
  const band = px4ModeBands({
    min: param(`RC${channel}_MIN`) ?? d.min,
    trim: param(`RC${channel}_TRIM`) ?? d.trim,
    max: param(`RC${channel}_MAX`) ?? d.max,
    deadzone: param(`RC${channel}_DZ`) ?? d.deadzone,
    reversed: param(`RC${channel}_REV`) === -1,
  })[slot];
  return Math.round((band.min + band.max) / 2);
}

/**
 * `channels` with the mode switch set. A mode in none of the six slots came
 * from the ground station, so the switch stays where it last was. An MSP board
 * has no mode channel and keeps its channels.
 */
export function withModeSwitch(protocol: MockProtocol, channels: readonly number[]): number[] {
  const param = (name: string): number | undefined => protocol.peekParameter(name);
  const px4 = protocol.getVehicleInfo().firmwareType === "px4";
  const channel = param("FLTMODE_CH") ?? param("MODE_CH") ?? param("RC_MAP_FLTMODE");
  if (!channel) return [...channels];
  const value = slotValue(protocol, px4);
  const slot = [1, 2, 3, 4, 5, 6].findIndex((n) =>
    value !== null && (param(`FLTMODE${n}`) ?? param(`MODE${n}`) ?? param(`COM_FLTMODE${n}`)) === value);
  const pulse = slot < 0
    ? protocol.rcChannelValues[channel - 1]
    : px4 ? px4Pulse(param, channel, slot) : ARDUPILOT_PULSES[slot];
  return channels.map((us, i) => (i === channel - 1 ? pulse : us));
}
