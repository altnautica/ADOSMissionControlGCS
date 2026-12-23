/**
 * @module protocol/hardware-uid
 * @description The unique id burnt into a flight controller's processor, as
 * hex. Read byte by byte: as a number it would lose digits past 2^53. The same
 * board gives the same text over MAVLink and MSP, because both send the bytes
 * in memory order and the unused tail is dropped.
 * @license GPL-3.0-only
 */

/** AUTOPILOT_VERSION fields: the 8-byte `uid`, and the longer `uid2` extension. */
const UID = { offset: 8, length: 8 };
const UID2 = { offset: 60, length: 18 };

/** `bytes` as hex without trailing zero bytes, or undefined when all are zero (not reported). */
export function hardwareUidHex(bytes: Uint8Array): string | undefined {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  if (end === 0) return undefined;
  return Array.from(bytes.subarray(0, end), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The id in an AUTOPILOT_VERSION payload: `uid2`, else `uid`. A payload that
 * ends before `uid2` comes from firmware that does not send it. */
export function autopilotVersionUid(dv: DataView): string | undefined {
  const field = ({ offset, length }: typeof UID) => {
    const available = Math.max(0, Math.min(length, dv.byteLength - offset));
    return available === 0
      ? undefined
      : hardwareUidHex(new Uint8Array(dv.buffer, dv.byteOffset + offset, available));
  };
  return field(UID2) ?? field(UID);
}
