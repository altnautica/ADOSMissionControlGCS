/**
 * @license GPL-3.0-only
 *
 * SERVO_OUTPUT_RAW (msg 36) from wire bytes: all sixteen outputs of a full
 * frame, a frame whose trailing zeros or extension fields the sender left out,
 * and the second bank of outputs.
 */

import { describe, expect, it } from "vitest";
import type { ServoOutputData } from "@/lib/types";
import { buildFrame } from "../encoders/frame";
import { handleServoOutput } from "../handlers/nav-safety-handlers";
import { MAVLinkParser } from "../mavlink-parser";

const BASE_LENGTH = 21;
const FULL_LENGTH = 37;

/** A frame with outputs 1 to 16 at 1001 to 1016 µs, cut to `length` payload bytes. */
function receive(port: number, length: number): Pick<ServoOutputData, "port" | "servos"> {
  const bytes = new Uint8Array(FULL_LENGTH);
  const dv = new DataView(bytes.buffer);
  dv.setUint32(0, 123456, true);
  dv.setUint8(20, port);
  for (let n = 1; n <= 16; n++) dv.setUint16(n <= 8 ? 2 + n * 2 : 3 + n * 2, 1000 + n, true);
  const seen: ServoOutputData[] = [];
  const parser = new MAVLinkParser();
  parser.onFrame((frame) => handleServoOutput(frame.payload, [(data) => seen.push(data)]));
  parser.feed(buildFrame(36, bytes.slice(0, length), 1, 1));
  expect(seen).toHaveLength(1);
  return { port: seen[0].port, servos: seen[0].servos };
}

const pulses = (sent: number) => Array.from({ length: 16 }, (_, i) => (i < sent ? 1001 + i : 0));

describe("SERVO_OUTPUT_RAW", () => {
  it("reads all sixteen outputs of a full frame", () => {
    expect(receive(0, FULL_LENGTH)).toEqual({ port: 0, servos: pulses(16) });
  });

  it("reads outputs a shorter frame leaves out as not driven", () => {
    expect(receive(0, BASE_LENGTH)).toEqual({ port: 0, servos: pulses(8) });
    // Outputs 9 and 10 sent, the zeros after them trimmed.
    expect(receive(0, BASE_LENGTH + 4)).toEqual({ port: 0, servos: pulses(10) });
  });

  it("keeps the second bank apart, numbered from its own first output", () => {
    expect(receive(1, FULL_LENGTH)).toEqual({ port: 1, servos: pulses(16) });
  });
});
