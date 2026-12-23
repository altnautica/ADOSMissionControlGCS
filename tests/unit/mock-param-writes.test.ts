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
