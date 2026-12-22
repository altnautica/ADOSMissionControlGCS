/**
 * iNav frames MSP2_COMMON_SERIAL_CONFIG as nine bytes per port with no count
 * in front, unlike Betaflight. Reading it as Betaflight's would take the first
 * port's identifier for the count.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { decodeINavSerialConfig } from "@/lib/protocol/msp/decoders/config/serial";
import { encodeINavSetSerialConfig } from "@/lib/protocol/msp/encoders/config";

const WIRE = new Uint8Array([
  20, 1, 0, 0, 0, 8, 7, 0, 8, // USB VCP: MSP at 115200
  1, 0, 0, 0, 2, 8, 7, 0, 8, // UART2: MSP DisplayPort, bit 25
]);

describe("iNav serial config", () => {
  it("decodes ports from the payload length and keeps bits above 16", () => {
    const { ports } = decodeINavSerialConfig(new DataView(WIRE.buffer));
    expect(ports.map((p) => [p.identifier, p.functions, p.mspBaudRate])).toEqual([[20, 1, 8], [1, 1 << 25, 8]]);
  });

  it("writes back exactly what it read", () => {
    const { ports } = decodeINavSerialConfig(new DataView(WIRE.buffer));
    expect([...encodeINavSetSerialConfig(ports)]).toEqual([...WIRE]);
  });
});
