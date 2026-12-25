/**
 * @license GPL-3.0-only
 *
 * Two links to one place are one link: a connect to where a dropped drone was
 * supersedes dialling it again.
 */

import { describe, expect, it } from "vitest";
import { sameEndpoint } from "../connection-meta";

describe("sameEndpoint", () => {
  it("matches URL, serial VID:PID and proto/host/port", () => {
    const url = "ws://192.168.1.50:5760";
    const usb = { type: "serial", portVendorId: 0x1209, portProductId: 0x5740 } as const;
    const udp = { type: "udp-proxy", proto: "udp", host: "192.168.1.50", port: 14550 } as const;
    expect(sameEndpoint({ type: "websocket", url }, { type: "websocket", url })).toBe(true);
    expect(sameEndpoint(usb, { ...usb, baudRate: 57600 })).toBe(true);
    expect(sameEndpoint(udp, { ...udp })).toBe(true);
    expect(sameEndpoint(udp, { ...udp, port: 14551 })).toBe(false);
    expect(sameEndpoint({ type: "serial" }, { type: "serial" })).toBe(false);
  });
});
