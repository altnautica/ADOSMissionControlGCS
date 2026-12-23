/**
 * Which telemetry makes a sound: a loss only after there was something to
 * lose, the battery at the warning level once, and a mission that finished
 * while this station watched.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/telemetry-recorder", () => ({ recordFrameFor: vi.fn() }));
vi.mock("@/lib/flight-lifecycle", () => ({ notifyArmed: vi.fn(), notifySessionStarted: vi.fn() }));

import { audioEngine } from "@/lib/audio-engine";
import { useMissionStateStore } from "@/lib/mission/mission-state";
import type { DroneProtocol } from "@/lib/protocol/types";
import { bridgeTelemetry } from "@/stores/drone-manager-bridge";
import { useSettingsStore } from "@/stores/settings-store";

type Handler = (data?: unknown) => void;

const play = vi.spyOn(audioEngine, "play").mockImplementation(() => {});
let h: Record<string, Handler>;

function connect(droneId: string): Record<string, Handler> {
  const handlers: Record<string, Handler> = {};
  const protocol = new Proxy({} as DroneProtocol, {
    get: (_t, key) =>
      typeof key === "string" && key.startsWith("on")
        ? (cb: Handler) => {
            handlers[key] = cb;
            return () => {};
          }
        : undefined,
  });
  bridgeTelemetry(droneId, "Alpha", protocol);
  return handlers;
}

const played = () => play.mock.calls.map(([name]) => name);
const gps = (fixType: number) => h.onGps({ fixType });
const rc = (rssi: number) => h.onRc({ rssi, channels: [] });
const battery = (batteryRemaining: number) => h.onSysStatus({ batteryRemaining });
const COMPLETE = 5;
const ACTIVE = 3;
const mission = (missionState: number, currentSeq = 2) => h.onMissionProgress({ currentSeq, total: 4, missionState });
const heartbeat = () =>
  h.onHeartbeat({ armed: true, mode: "AUTO", customMode: 3, systemStatus: 4, vehicleInfo: { firmwareType: "ardupilot-copter" } });

beforeEach(() => {
  play.mockClear();
  useMissionStateStore.getState().clear("d1");
  useSettingsStore.setState({
    audioEnabled: true, alertGpsLost: true, alertRcLost: true, alertLowBattery: true, alertWaypoint: true, alertArmDisarm: false,
    batteryWarningPct: 30, batteryCriticalPct: 20,
  });
  h = connect("d1");
});

describe("alert sounds", () => {
  it("GPS: silent without a first fix, once when the fix is lost", () => {
    gps(0);
    gps(1);
    expect(played()).toEqual([]);
    gps(3);
    gps(1);
    gps(1);
    expect(played()).toEqual(["gps_lost"]);
  });

  it("RC: silent for a receiver that reports 0 or unknown, once when a signal is lost", () => {
    rc(0);
    rc(255);
    rc(0);
    expect(played()).toEqual([]);
    rc(180);
    rc(255);
    rc(0);
    rc(0);
    expect(played()).toEqual(["rc_lost"]);
  });

  it("each drone keeps its own losses", () => {
    gps(3);
    const other = connect("d2");
    other.onGps({ fixType: 0 });
    expect(played()).toEqual([]);
  });

  it("battery: once at the warning level, repeating at the critical one", () => {
    battery(31);
    battery(29);
    battery(28);
    expect(played()).toEqual(["low_battery"]);
    battery(19);
    battery(18);
    expect(played()).toHaveLength(3);
  });

  it("mission complete sounds when the mission ends", () => {
    heartbeat();
    mission(ACTIVE);
    mission(COMPLETE);
    mission(COMPLETE);
    expect(played()).toEqual(["mission_complete"]);
  });

  it("a mission already complete at connect is silent", () => {
    heartbeat();
    mission(COMPLETE);
    expect(played()).toEqual([]);
  });

  it("nothing sounds with sounds off, and nothing old sounds when they return", () => {
    useSettingsStore.setState({ audioEnabled: false });
    gps(3);
    gps(0);
    battery(29);
    useSettingsStore.setState({ audioEnabled: true });
    gps(0);
    battery(28);
    expect(played()).toEqual([]);
  });
});
