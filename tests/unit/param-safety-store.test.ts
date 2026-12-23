/**
 * Pending flash writes and the flight-safety rule the write dialog, the
 * disconnect guard and the flash banner share.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach } from "vitest";
import { hasCriticalPending, paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { isCriticalParam } from "@/lib/protocol/critical-params";

beforeEach(() => useParamSafetyStore.getState().clear());

const recordsOf = (droneId: string) => paramRecordsOf(useParamSafetyStore.getState(), droneId);

describe("one drone's records", () => {
  it("are neither shown for nor cleared with another drone", () => {
    const store = useParamSafetyStore.getState();
    store.trackWrites("a", [{ paramName: "SR0_EXTRA1", oldValue: 2, newValue: 4, panel: "streams" }]);
    store.trackRebootParam("a", "SERIAL1_PROTOCOL");
    expect(recordsOf("b").pendingWrites.size).toBe(0);
    expect(recordsOf("b").rebootRequired.size).toBe(0);

    store.commitFlash("b");
    store.clearDrone("b");
    expect([...recordsOf("a").pendingWrites.keys()]).toEqual(["SR0_EXTRA1"]);

    store.commitFlash("a");
    expect(recordsOf("a").pendingWrites.size).toBe(0);
    // A flash write does not restart the vehicle.
    expect([...recordsOf("a").rebootRequired]).toEqual(["SERIAL1_PROTOCOL"]);
  });

  it("wait for a restart only while a value differs from the one in effect", () => {
    const store = useParamSafetyStore.getState();
    const write = (before: number, now: number) => store.trackRebootParam("a", "SERIAL2_BAUD", { before, now });
    write(57, 115);
    write(115, 230);
    expect(recordsOf("a").rebootRequired.has("SERIAL2_BAUD")).toBe(true);
    write(230, 57);
    expect(recordsOf("a").rebootRequired.size).toBe(0);
  });
});

describe("isCriticalParam", () => {
  it.each([
    "FS_THR_ENABLE", "BATT_FS_LOW_ACT", "BATT_CAPACITY", "ATC_RAT_RLL_P", "BRD_SAFETY_DEFLT",
    "RC7_OPTION", "THR_FAILSAFE", "COM_RC_LOSS_T", "GF_ACTION", "NAV_RCL_ACT",
  ])("flags %s", (name) => {
    expect(isCriticalParam(name)).toBe(true);
  });

  it.each(["RC7_MIN", "SR0_EXTRA1", "NTF_LED_BRIGHT"])("does not flag %s", (name) => {
    expect(isCriticalParam(name)).toBe(false);
  });

  it("drives the pending-critical check", () => {
    useParamSafetyStore.getState().trackWrites("a", [{ paramName: "RC8_OPTION", oldValue: 0, newValue: 31, panel: "rc" }]);
    expect(hasCriticalPending(recordsOf("a"))).toBe(true);
  });
});
