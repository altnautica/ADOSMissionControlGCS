/**
 * The demo stores a parameter as a vehicle does: under the vehicle's own
 * name, and only when it has it.
 * @license GPL-3.0-only
 */

import { expect, it, vi } from "vitest";
import { MockProtocol } from "@/mock/mock-protocol";

it("answers a write with what it stored, and refuses a name it does not have", async () => {
  const protocol = new MockProtocol("px4");
  const heard = vi.fn();
  protocol.onParameter(heard);
  expect(await protocol.setParameter("FENCE_ENABLE", 2)).toMatchObject({ success: true, value: 2 });
  expect(heard).toHaveBeenCalledWith(expect.objectContaining({ name: "GF_ACTION", value: 2 }));
  const names = protocol.getCachedParameterNames();
  expect(await protocol.setParameter("NOT_A_PARAMETER", 1)).toMatchObject({ success: false, message: "not on this vehicle" });
  expect(protocol.getCachedParameterNames()).toEqual(names);
});

it("keeps the Betaflight ports, VTX table and profile names that were saved", async () => {
  const protocol = new MockProtocol("betaflight");
  const msp = protocol.facets.msp!;
  const ports = (await msp.getSerialConfig()).map((port, i) => (i === 1 ? { ...port, functions: 2 } : port));
  await msp.setSerialConfig(ports);
  expect(await msp.getSerialConfig()).toEqual(ports);
  const table = (await msp.getVtxTable())!;
  const next = { ...table, powerLevels: table.powerLevels.slice(1) };
  await msp.setVtxTable(next, table);
  expect(await msp.getVtxPowerLevels()).toEqual(next.powerLevels);
  await msp.setProfileName("pid", "CALM");
  await msp.copyProfile("pid", 0, 2);
  await msp.selectProfile("pid", 2);
  expect(await msp.getProfileName("pid")).toBe("CALM");
});
