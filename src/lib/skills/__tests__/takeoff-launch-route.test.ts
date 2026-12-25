/**
 * Take-off goes to the drone's pilot as `launch {after: "hold", alt_m}`
 * whenever a live pilot is on the stream, in every control mode, so the
 * pilot's supervised lift-off flies it. Arm and NAV_TAKEOFF reach the flight
 * controller only without a pilot.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { takeoffSkill } from "../builtins/takeoff";
import { handlePilotServerFrame, setPilotSender, usePilotLinkStore } from "@/lib/input/pilot-stream";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import type { SkillContext } from "../types";

const OK = { success: true, resultCode: 0, message: "" };

function ctx() {
  const arm = vi.fn(async () => OK);
  const takeoff = vi.fn(async (_altitude: number) => OK);
  const disarm = vi.fn(async () => OK);
  const c = {
    droneId: "d1",
    protocol: { arm, takeoff, disarm } as never,
    armState: "disarmed",
    flightMode: "LOITER",
    availableModes: [],
    missionState: "none",
    supports: () => true,
    autonomousNav: "yes",
    checklistReady: true,
    confirm: async () => ({ approved: true }) as never,
    notify: () => undefined,
  } as unknown as SkillContext;
  return { c, arm, takeoff, disarm };
}

let sent: Array<{ name: string; id: string; args?: Record<string, unknown> }> = [];

/** The pilot's state as far as the take-off route reads it. */
const flies = (ok: boolean) => ({ readiness: [{ id: "position", ok: true }, { id: "firmware", ok }] });

function pilotOn(controlMode: "ados" | "fc_manual" | "elrs", data: unknown = flies(true)) {
  setPilotSender(((f: { op: string; name: string; id: string; args?: Record<string, unknown> }) => {
    if (f.op !== "action") return true;
    sent.push({ name: f.name, id: f.id, args: f.args });
    queueMicrotask(() => handlePilotServerFrame("d1", { kind: "action_result", name: f.name, id: f.id, ok: true }));
    return true;
  }) as never, "d1");
  usePilotLinkStore.getState().set({ controlMode });
  useNavStreamStore.setState({ byDrone: { d1: { pilot: { data, receivedAt: Date.now() } } } as never });
}

describe("take-off route", () => {
  beforeEach(() => {
    sent = [];
  });
  afterEach(() => {
    setPilotSender(null);
    useNavStreamStore.setState({ byDrone: {} });
  });

  it.each(["ados", "fc_manual", "elrs"] as const)("sends the pilot's launch in %s mode", async (mode) => {
    pilotOn(mode);
    const { c, arm, takeoff } = ctx();
    const r = await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(sent).toEqual([{ name: "launch", id: expect.any(String), args: { after: "hold", alt_m: 7 } }]);
    expect(r).toMatchObject({ success: true });
    expect(arm).not.toHaveBeenCalled();
    expect(takeoff).not.toHaveBeenCalled();
  });

  it.each([
    ["does not fly the firmware", flies(false)],
    ["does not report the firmware item", { readiness: [{ id: "position", ok: true }] }],
    ["has sent no state", null],
  ])("arms and takes off on the flight controller when the pilot %s", async (_why, data) => {
    pilotOn("fc_manual", data);
    const { c, arm, takeoff } = ctx();
    await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(sent).toEqual([]);
    expect(arm).toHaveBeenCalledOnce();
    expect(takeoff).toHaveBeenCalledWith(7);
  });

  it("arms and takes off on the flight controller without a pilot", async () => {
    const { c, arm, takeoff } = ctx();
    await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(arm).toHaveBeenCalledOnce();
    expect(takeoff).toHaveBeenCalledWith(7);
    expect(sent).toEqual([]);
  });

  it("puts ArduCopter in GUIDED before arming, and does not arm when that is refused", async () => {
    const { c, arm, takeoff } = ctx();
    const setFlightMode = vi.fn(async () => OK);
    Object.assign(c.protocol!, { setFlightMode });
    Object.assign(c, { availableModes: ["RTL", "GUIDED", "BRAKE"], flightMode: "RTL" });
    await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(setFlightMode).toHaveBeenCalledWith("GUIDED");
    expect(setFlightMode.mock.invocationCallOrder[0]).toBeLessThan(arm.mock.invocationCallOrder[0]);
    expect(takeoff).toHaveBeenCalledWith(7);

    arm.mockClear();
    setFlightMode.mockResolvedValueOnce({ success: false, resultCode: 4, message: "Failed" });
    expect(await takeoffSkill.activate(c, { altitudeM: 7 })).toMatchObject({ success: false });
    expect(arm).not.toHaveBeenCalled();
  });

  it("disarms a vehicle that armed but refused to climb", async () => {
    const { c, takeoff, disarm } = ctx();
    takeoff.mockResolvedValueOnce({ success: false, resultCode: 4, message: "Failed" });
    expect(await takeoffSkill.activate(c, { altitudeM: 7 })).toMatchObject({ success: false, message: "Failed" });
    expect(disarm).toHaveBeenCalledOnce();
  });

  it("does not disarm after a newer command replaced the climb", async () => {
    const { c, takeoff, disarm } = ctx();
    takeoff.mockResolvedValueOnce({ success: false, resultCode: -1, message: "superseded" });
    await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(disarm).not.toHaveBeenCalled();
  });

  it("falls back to the flight controller when the pilot stopped answering", async () => {
    pilotOn("fc_manual");
    useNavStreamStore.setState({ byDrone: { d1: { pilot: { data: flies(true), receivedAt: Date.now() - 60_000 } } } as never });
    const { c, arm, takeoff } = ctx();
    await takeoffSkill.activate(c, { altitudeM: 7 });
    expect(sent).toEqual([]);
    expect(arm).toHaveBeenCalledOnce();
    expect(takeoff).toHaveBeenCalledWith(7);
  });
});
