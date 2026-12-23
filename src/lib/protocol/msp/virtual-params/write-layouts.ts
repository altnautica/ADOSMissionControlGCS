/**
 * Read-to-write payload conversion for virtual parameters.
 *
 * Most MSP config blocks are written back with the same byte layout they are
 * read with, so a read payload can be patched and sent as-is. A few are not:
 * their write command drops read-only fields or orders the fields
 * differently. For those, the read payload is first rebuilt into the write
 * layout, and each param's `encode` patches its write offset in the result.
 *
 * @module protocol/msp/virtual-params/write-layouts
 */

import { osdFrames } from "./osd-layout";
import {
  MSP_BLACKBOX_CONFIG,
  MSP_CURRENT_METER_CONFIG,
  MSP_MOTOR_CONFIG,
  MSP_OSD_CONFIG,
  MSP_RXFAIL_CONFIG,
  MSP_SENSOR_ALIGNMENT,
  MSP_VOLTAGE_METER_CONFIG,
  MSP_VTX_CONFIG,
  getU16,
  getU8,
} from "./types";

/**
 * MSP_VTX_CONFIG read: type, band, channel, power, pitmode, U16 freq,
 * deviceReady, lowPowerDisarm, U16 pitModeFreq, table fields.
 * MSP_SET_VTX_CONFIG write: U16 freq-or-band/channel index, power, pitmode,
 * lowPowerDisarm, U16 pitModeFreq, band, channel, U16 freq.
 */
function vtxWrite(read: Uint8Array): Uint8Array {
  const band = getU8(read, 1);
  const channel = getU8(read, 2);
  const freq = getU16(read, 5);
  // Values up to 63 are read as a band/channel index, larger ones as MHz.
  const first = band > 0 && channel > 0 ? (band - 1) * 8 + (channel - 1) : freq;
  const pitModeFreq = getU16(read, 9);
  return Uint8Array.of(
    first & 0xff, (first >> 8) & 0xff,
    getU8(read, 3),
    getU8(read, 4),
    getU8(read, 8),
    pitModeFreq & 0xff, (pitModeFreq >> 8) & 0xff,
    band,
    channel,
    freq & 0xff, (freq >> 8) & 0xff,
  );
}

/** MSP_BLACKBOX_CONFIG read leads with a "supported" flag the write omits. */
function blackboxWrite(read: Uint8Array): Uint8Array {
  return read.slice(1);
}

/**
 * MSP_MOTOR_CONFIG read: U16 min throttle, U16 max throttle, U16 min command,
 * motor count, pole count, DShot telemetry, ESC sensor.
 * MSP_SET_MOTOR_CONFIG write: the three U16s, pole count, DShot telemetry.
 */
function motorWrite(read: Uint8Array): Uint8Array {
  const head = read.slice(0, 6);
  if (read.length < 9) return head;
  const out = new Uint8Array(8);
  out.set(head, 0);
  out[6] = read[7];
  out[7] = read[8];
  return out;
}

/** MSP_SENSOR_ALIGNMENT read reports which gyros answered between the compass and the gyro choice; the write has no such byte. */
function alignmentWrite(read: Uint8Array): Uint8Array {
  return Uint8Array.from(read.filter((_, i) => i !== 3));
}

const CONVERTERS: ReadonlyMap<number, (read: Uint8Array) => Uint8Array> = new Map([
  [MSP_VTX_CONFIG, vtxWrite],
  [MSP_BLACKBOX_CONFIG, blackboxWrite],
  [MSP_MOTOR_CONFIG, motorWrite],
  [MSP_SENSOR_ALIGNMENT, alignmentWrite],
]);

/** Build the payload the write command expects from a read response. */
function toWritePayload(readCmd: number, read: Uint8Array): Uint8Array {
  const convert = CONVERTERS.get(readCmd);
  return convert ? convert(read) : new Uint8Array(read);
}

const differ = (a: Uint8Array, b: Uint8Array) => a.length !== b.length || a.some((byte, i) => byte !== b[i]);

/** U8 mode, U16 pulse per channel; the write takes one channel: U8 index, U8 mode, U16 pulse. */
const RXFAIL_BYTES = 3;
function rxfailFrames(before: Uint8Array, after: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let at = 0; at + RXFAIL_BYTES <= after.length; at += RXFAIL_BYTES) {
    const channel = after.subarray(at, at + RXFAIL_BYTES);
    if (differ(before.subarray(at, at + RXFAIL_BYTES), channel)) frames.push(Uint8Array.of(at / RXFAIL_BYTES, ...channel));
  }
  return frames;
}

/** A count, then per meter its length, id, type and values; the write takes one meter: its id and values. */
function meterFrames(before: Uint8Array, after: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let at = 1; at < after.length; at += 1 + after[at]) {
    const meter = after.subarray(at + 1, at + 1 + after[at]);
    if (differ(before.subarray(at + 1, at + 1 + after[at]), meter)) frames.push(Uint8Array.of(meter[0], ...meter.subarray(2)));
  }
  return frames;
}

/** Replies that hold a list whose write takes one entry at a time. */
const SPLITTERS: ReadonlyMap<number, (before: Uint8Array, after: Uint8Array) => Uint8Array[]> = new Map([
  [MSP_RXFAIL_CONFIG, rxfailFrames],
  [MSP_VOLTAGE_METER_CONFIG, meterFrames],
  [MSP_CURRENT_METER_CONFIG, meterFrames],
  [MSP_OSD_CONFIG, osdFrames],
]);

/**
 * The write frames that change a reply the way `patch` does. A message that is
 * written whole is patched in its write layout; a list is patched as it was
 * read and sent as the entries that changed.
 */
export function toWriteFrames(readCmd: number, read: Uint8Array, patch: (payload: Uint8Array) => Uint8Array): Uint8Array[] {
  const split = SPLITTERS.get(readCmd);
  return split ? split(read, patch(new Uint8Array(read))) : [patch(toWritePayload(readCmd, read))];
}
