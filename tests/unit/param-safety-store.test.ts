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
    store.trackWrite("a", "SR0_EXTRA1", 2, 4, "streams");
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
    useParamSafetyStore.getState().trackWrite("a", "RC8_OPTION", 0, 31, "rc");
    expect(hasCriticalPending(recordsOf("a"))).toBe(true);
  });
});
