/**
 * The serial port tables Betaflight and iNav store, and the ones they throw
 * away: `isSerialConfigValid` in each firmware's io/serial.c.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { portProblem, type PortTable } from "../port-rules";

const MSP = 1 << 0;
const GPS = 1 << 1;
const FRSKY_HUB = 1 << 2;
const LTM = 1 << 4;
const SMARTPORT = 1 << 5;
const RX = 1 << 6;
const BLACKBOX = 1 << 7;
const BF_IBUS = 1 << 12;
const BF_VTX_MSP = 1 << 17;
const INAV_MAVLINK = 1 << 8;
const INAV_IBUS = 1 << 9;

const SBUS = 2;
const IBUS = 7;
const CRSF = 9;

const VCP = 20;
const port = (identifier: number, functions: number) => ({ identifier, functions, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 });

/** A table with MSP on USB, as a board leaves the factory, and `functions` on its first UART. */
const table = (firmware: PortTable["firmware"], functions: number, more: Partial<PortTable> = {}): PortTable => ({
  firmware, ports: [port(VCP, MSP), port(0, functions)], receiver: null, perFeature: false, ...more,
});
const key = (t: PortTable) => portProblem(t)?.key ?? null;

describe("iNav serial ports", () => {
  it("name the port and the functions that cannot share it", () => {
    expect(portProblem(table("inav", GPS | RX))).toEqual({ key: "sharing", port: 0, functions: GPS | RX });
  });
  it.each([
    [MSP | BLACKBOX, null], [MSP | SMARTPORT, null], [MSP | INAV_MAVLINK, null], [RX | LTM, null], [RX | INAV_IBUS, null],
    [MSP | GPS, "sharing"], [MSP | RX, "sharing"], [RX | SMARTPORT, "sharing"], [RX | INAV_MAVLINK, "sharing"],
    // Two functions at most, whichever they are.
    [MSP | BLACKBOX | LTM, "sharing"],
  ])("functions %i: %s", (functions, expected) => {
    expect(key(table("inav", functions))).toBe(expected);
  });
  it("do not need MSP on USB", () => {
    expect(key(table("inav", MSP, { ports: [port(VCP, 0), port(0, MSP)] }))).toBeNull();
  });
});

describe("Betaflight serial ports", () => {
  it.each([
    [GPS | RX, SBUS, "sharing"],
    [MSP | BLACKBOX | SMARTPORT, null, null], [MSP | BF_IBUS, null, "sharing"], [MSP | GPS, null, "sharing"],
    // What shares the receiver's port depends on the receiver.
    [RX | FRSKY_HUB, SBUS, null], [RX | LTM, CRSF, "sharing"], [RX | LTM, null, "sharing"],
    [RX | BF_IBUS, IBUS, null], [RX | BF_IBUS, SBUS, "sharing"],
    [RX | BF_VTX_MSP, CRSF, null], [MSP | RX | BF_VTX_MSP, CRSF, null], [MSP | BF_VTX_MSP, null, null], [BF_VTX_MSP, null, "vtxAlone"],
  ])("functions %i with receiver %s: %s", (functions, receiver, expected) => {
    expect(key(table("betaflight", functions, { receiver }))).toBe(expected);
  });
  it("need MSP on USB", () => {
    expect(portProblem(table("betaflight", MSP, { ports: [port(VCP, 0), port(0, MSP)] }))).toMatchObject({ key: "mspUsb", port: VCP });
  });
  it("carry neither MSP nor the receiver on a software port", () => {
    expect(portProblem(table("betaflight", 0, { ports: [port(VCP, MSP), port(30, RX)] }))).toEqual({ key: "softSerial", port: 30, functions: RX });
    expect(key(table("betaflight", 0, { ports: [port(VCP, MSP), port(30, SMARTPORT)] }))).toBeNull();
  });
});

describe("MSP in the table", () => {
  const mspOn = (count: number) => Array.from({ length: count }, (_, i) => port(i, MSP));
  it("is on one port at least and three at most", () => {
    expect(key(table("inav", 0, { ports: [port(0, GPS)] }))).toBe("mspMissing");
    expect(key(table("inav", 0, { ports: mspOn(3) }))).toBeNull();
    expect(key(table("inav", 0, { ports: mspOn(4) }))).toBe("mspTooMany");
  });
  it("does not count a video transmitter's port where the firmware keeps a port per feature", () => {
    const ports = [port(51, MSP | BF_VTX_MSP)];
    expect(key(table("betaflight", 0, { ports, perFeature: true }))).toBe("mspMissing");
    expect(key(table("betaflight", 0, { ports }))).toBeNull();
  });
});
