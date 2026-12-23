/**
 * CAN forwarding is a MAVLink service. The demo offers it only on the vehicles
 * whose flight controller has it.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { MockProtocol } from "../mock-protocol";

describe("demo CAN forwarding", () => {
  it("is not there on Betaflight, which speaks MSP", () => {
    const protocol = new MockProtocol("betaflight");
    expect(protocol.enableCanForward).toBeUndefined();
    expect(protocol.sendCanFrame).toBeUndefined();
  });

  it("answers on ArduPilot", async () => {
    expect(await new MockProtocol().enableCanForward?.(1)).toMatchObject({ success: true });
  });
});
