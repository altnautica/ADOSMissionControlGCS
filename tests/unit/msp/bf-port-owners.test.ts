/**
 * @license GPL-3.0-only
 */
import { describe, expect, it } from "vitest";
import { planPortOwners, withPortOwners } from "@/lib/protocol/msp-adapter/bf-port-owners";
import { decodeMspAdjustmentRanges } from "@/lib/protocol/msp/msp-decoders-status";
import type { MspSerialPort } from "@/lib/protocol/types";

const MSP = 1, GPS = 2, SMARTPORT = 32, RX = 64, MAVLINK = 512, FRSKY_OSD = 1 << 16, VTX_MSP = 1 << 17;

const owners = () => new Map(Object.entries({
  msp_1_uart: "VCP", msp_1_baud: "115200", msp_2_uart: "NONE", msp_2_baud: "115200", msp_3_uart: "NONE", msp_3_baud: "115200",
  gps_uart: "UART2", gps_baud: "57600", rx_uart: "UART1",
  telemetry_1_uart: "NONE", telemetry_1_protocol: "NONE", telemetry_1_baud: "AUTO",
  vtx_uart: "NONE", vtx_type: "NONE", osd_uart: "UART3", osd_displayport_device: "MSP",
}));
const blank = [20, 51, 52, 53, 54].map((identifier): MspSerialPort => ({ identifier, functions: 0, mspBaudRate: 5, gpsBaudRate: 4, telemetryBaudRate: 0, blackboxBaudRate: 0 }));
const ports = (edit: Record<number, number> = {}) =>
  withPortOwners(blank, owners()).map((p) => ({ ...p, functions: edit[p.identifier] ?? p.functions }));

describe("ports kept with the feature that uses them", () => {
  it("shows each owner on its port, and an OSD on MSP as an MSP port", () => {
    expect(ports().map((p) => p.functions)).toEqual([MSP, RX, GPS, MSP, 0]);
  });

  it("keeps a port the board left out of its list while a feature is still on it", () => {
    const shown = withPortOwners(blank.filter((p) => p.identifier !== 52), owners());
    expect(shown.map((p) => [p.identifier, p.functions])).toContainEqual([52, GPS]);
    expect(planPortOwners(shown.map((p) => (p.identifier === 52 ? { ...p, functions: 0 } : p)), owners())).toEqual([["gps_uart", "NONE"]]);
  });

  it("changes nothing for an unedited table", () => {
    expect(planPortOwners(ports(), owners())).toEqual([]);
  });

  it("moves a feature with one write and frees a port before giving it away", () => {
    expect(planPortOwners(ports({ 52: 0, 54: GPS }), owners())).toEqual([["gps_uart", "UART4"]]);
    expect(planPortOwners(ports({ 51: SMARTPORT }), owners())[0]).toEqual(["rx_uart", "NONE"]);
  });

  it("gives telemetry a slot with its protocol, and refuses a second one with no slot left", () => {
    expect(planPortOwners(ports({ 54: SMARTPORT }), owners())).toEqual([["telemetry_1_uart", "UART4"], ["telemetry_1_protocol", "SMARTPORT"]]);
    expect(() => planPortOwners(ports({ 54: SMARTPORT | MAVLINK }), owners())).toThrow(/no room for UART4/);
  });

  it("refuses one feature on two ports", () => {
    expect(() => planPortOwners(ports({ 54: GPS }), owners())).toThrow(/UART2 and UART4/);
  });

  it("sets the device behind a video transmitter and an OSD", () => {
    expect(planPortOwners(ports({ 54: VTX_MSP | MSP }), owners())).toEqual([["vtx_uart", "UART4"], ["vtx_type", "MSP"]]);
    expect(planPortOwners(ports({ 53: 0, 54: FRSKY_OSD }), owners())).toEqual([["osd_uart", "UART4"], ["osd_displayport_device", "FRSKYOSD"]]);
  });
});

describe("adjustment slots", () => {
  it("reads ten-byte slots with their center and scale", () => {
    const reply = new Uint8Array(300);
    reply.set([0, 1, 4, 28, 3, 2, 0xdc, 0x05, 0x64, 0x00], 10);
    const ranges = decodeMspAdjustmentRanges(new DataView(reply.buffer));
    expect(ranges).toHaveLength(30);
    expect(ranges[1]).toEqual({ slotIndex: 0, auxChannelIndex: 1, rangeStart: 1000, rangeEnd: 1600, adjustmentFunction: 3, auxSwitchChannelIndex: 2, center: 1500, scale: 100 });
  });

  it("reads six-byte slots on every table size the older layout has", () => {
    for (const slots of [15, 20, 30]) expect(decodeMspAdjustmentRanges(new DataView(new ArrayBuffer(slots * 6)))).toHaveLength(slots);
  });
});
