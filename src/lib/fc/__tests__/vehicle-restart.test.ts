/**
 * @license GPL-3.0-only
 *
 * A drone's write records clear when that drone restarted: its boot clock went
 * back, it answered on a new session after the reboot that was sent, or an MSP
 * board accepted the reboot. A dropped link alone clears nothing.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DroneProtocol, SystemTimeCallback } from "@/lib/protocol/types";
import { isParamListStale, refreshParamList } from "@/stores/param-list-cache";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { selectTestProtocol } from "../../../../tests/helpers/selected-drone";
import { noteRestartNeeded, rebootVehicle, watchVehicleRestarts } from "../vehicle-restart";

const needing = (id: string) => [...paramRecordsOf(useParamSafetyStore.getState(), id).rebootRequired];

function vehicle(facets: object = {}, success = true) {
  let onTime: SystemTimeCallback = () => {};
  const protocol = {
    facets,
    reboot: vi.fn(async () => ({ success, resultCode: success ? 0 : 4, message: "" })),
    onSystemTime: (cb: SystemTimeCallback) => {
      onTime = cb;
      return () => {};
    },
  } as Partial<DroneProtocol> as DroneProtocol;
  return { protocol, clock: (timeBootMs: number) => onTime({ timestamp: 0, timeUnixUsec: 0, timeBootMs }) };
}

/** Each test is another drone: the clock seen last outlives a session. */
let n = 0;
let id = "";
beforeEach(() => {
  vi.useFakeTimers();
  id = `drone-${n++}`;
  useParamSafetyStore.getState().clear();
});
afterEach(() => {
  vi.useRealTimers();
  selectTestProtocol(null);
});

describe("vehicle restart", () => {
  it("makes the parameter list be read again", async () => {
    const { protocol, clock } = vehicle();
    protocol.getAllParameters = async () => [];
    selectTestProtocol(protocol, {}, id);
    watchVehicleRestarts(id, protocol);
    await refreshParamList(id, protocol);
    clock(600_000);
    expect(isParamListStale(protocol)).toBe(false);
    clock(1_200);
    expect(isParamListStale(protocol)).toBe(true);
  });

  it("is seen when the boot clock goes back, not when it pauses", () => {
    const { protocol, clock } = vehicle();
    selectTestProtocol(protocol, {}, id);
    watchVehicleRestarts(id, protocol);
    noteRestartNeeded(protocol, "SERIAL1_PROTOCOL");
    clock(600_000);
    vi.advanceTimersByTime(10_000);
    clock(610_000);
    expect(needing(id)).toEqual(["SERIAL1_PROTOCOL"]);
    clock(1_200);
    expect(needing(id)).toEqual([]);
  });

  it("is seen by the session that opens after a reboot dropped the link", async () => {
    const before = vehicle();
    selectTestProtocol(before.protocol, {}, id);
    noteRestartNeeded(before.protocol, "SERIAL1_PROTOCOL");
    await rebootVehicle(before.protocol);
    // Accepted is not restarted.
    expect(needing(id)).toEqual(["SERIAL1_PROTOCOL"]);
    watchVehicleRestarts(id, vehicle().protocol);
    expect(needing(id)).toEqual([]);
  });

  it("is not read into a reconnect no reboot came before", async () => {
    const refused = vehicle({}, false);
    selectTestProtocol(refused.protocol, {}, id);
    noteRestartNeeded(refused.protocol, "SERIAL1_PROTOCOL");
    await rebootVehicle(refused.protocol);
    watchVehicleRestarts(id, vehicle().protocol);
    expect(needing(id)).toEqual(["SERIAL1_PROTOCOL"]);
  });

  it("is the accepted command on a board without a boot clock", async () => {
    const { protocol } = vehicle({ msp: {} });
    selectTestProtocol(protocol, {}, id);
    noteRestartNeeded(protocol, "motor_pwm_protocol");
    await rebootVehicle(protocol);
    expect(needing(id)).toEqual([]);
  });
});
