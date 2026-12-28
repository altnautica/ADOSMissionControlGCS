/**
 * @module command/agent-feed-tile-stats.test
 * @description Wall tile readings: every node kind shows its own, and one
 * nobody reported is a dash.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import type { EffProfile } from "@/lib/nodes/node-profile";
import type { GpsData, PositionData } from "@/lib/types";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useTelemetryStore } from "@/stores/telemetry-store";

import messages from "../../../../locales/en.json";
import { formatFrameAge, formatKbps, tileModel } from "../agent-feed-tile-format";
import { TileReadings } from "../AgentFeedTileReadings";

const NOTHING = {
  armed: null,
  mode: null,
  batteryRemaining: null,
  batteryVoltage: null,
  gpsSatellites: null,
  gpsFixType: null,
  altitudeRel: null,
  groundspeed: null,
};

function agent(over: Partial<CommandAgentSummary> = {}): CommandAgentSummary {
  return {
    identity: { id: "node:d1", deviceId: "d1", name: "Bravo-02" },
    profile: "drone",
    role: null,
    radio: null,
    liveness: "live",
    lastSeen: Date.now() - 12_000,
    system: {
      cpuPercent: null,
      memoryPercent: null,
      diskPercent: null,
      temperature: null,
      fcReachable: true,
      serviceCount: 0,
      runningServiceCount: 0,
    },
    video: { state: "unavailable", whepUrl: null },
    telemetry: { ...NOTHING, armed: true, mode: "AUTO", gpsSatellites: 15, batteryRemaining: 80, altitudeRel: 10 },
    ...over,
  };
}

function readings(a: CommandAgentSummary, profile: EffProfile): string {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <TileReadings readAgent={() => a} profile={profile} />
    </NextIntlClientProvider>,
  );
  return screen.getByTestId("agent-feed-stats").textContent ?? "";
}

const cf = messages.commandFleet;

describe("tile readings", () => {
  it("shows a flight node's mode, height and satellites", () => {
    const text = readings(agent(), "drone");
    expect(text).toContain(`${cf.mode}AUTO`);
    expect(text).toContain(`${cf.alt}10 m`);
    expect(text).toContain(`${cf.gps}15`);
  });

  it("shows an unreported reading as a dash, never as zero", () => {
    const text = readings(agent({ telemetry: NOTHING }), "drone");
    expect(text.match(/—/g)).toHaveLength(3);
    expect(text).not.toMatch(/\d/);
  });

  it("shows the radio link on a ground station", () => {
    const radio = { rssiDbm: -58, snrDb: 21, lossPercent: 0.4, bitrateKbps: 18_500 } as CommandAgentSummary["radio"];
    const text = readings(agent({ profile: "ground-station", radio }), "ground-station");
    expect(text).toContain(`${cf.rssi}-58 dBm`);
    expect(text).toContain(`${cf.loss}0.4%`);
    expect(text).toContain(`${cf.link}18.5 Mbps`);
  });

  describe("over the drone's own session", () => {
    const NODE = "node:drone-0001";
    /** A drone behind a ground station: its row holds armed and battery only. */
    const behindStation = agent({
      identity: { ...agent().identity, id: NODE },
      telemetry: { ...NOTHING, armed: true, batteryRemaining: 80 },
    });
    function fly(at: number) {
      const registry = useNodeRegistryStore.getState();
      registry.attachFc(NODE, NODE);
      registry.updateFcTelemetry(NODE, { flightMode: "LOITER", lastHeartbeat: at });
      const { rings } = useTelemetryStore.getState().byDrone.get(NODE)!;
      rings.position.push({ timestamp: at, relativeAlt: 42.4 } as PositionData);
      rings.gps.push({ timestamp: at, satellites: 17 } as GpsData);
    }
    beforeEach(() => {
      useNodeRegistryStore.setState({ nodes: {} });
      useTelemetryStore.getState().addDrone(NODE);
    });
    afterEach(() => useTelemetryStore.getState().removeDrone(NODE));

    it("shows mode, height and satellites of a drone behind a station", () => {
      fly(Date.now());
      expect(readings(behindStation, "drone")).toBe(`${cf.mode}LOITER${cf.alt}42 m${cf.gps}17`);
    });

    it("drops them when the session has gone quiet", () => {
      fly(Date.now() - 10_000);
      expect(readings(behindStation, "drone").match(/—/g)).toHaveLength(3);
    });
  });
});

describe("tileModel", () => {
  it("never calls a silent drone armed, and dates it", () => {
    const silent = tileModel(agent({ liveness: "stale" }), false, null, false);
    expect(silent.armed).toBe(false);
    expect(silent.heard).toBe("12s");
    expect(tileModel(agent(), false, null, false)).toMatchObject({ armed: true, heard: null, battery: 80 });
  });

  it("prefers the node's own address only for a drone paired with this browser", () => {
    const own = agent({ video: { state: "live", whepUrl: "http://192.168.1.50:8080/whep" } });
    expect(tileModel(own, false, null, true).source).toBe("node");
    expect(tileModel(own, true, null, true).source).toBe("station");
    expect(tileModel(agent(), false, null, true).source).toBe("station");
    expect(tileModel(agent(), false, null, false).source).toBeNull();
  });
});

describe("figures", () => {
  it("keeps rate and age short", () => {
    expect(formatKbps(812.4)).toBe("812 kbps");
    expect(formatKbps(4_012)).toBe("4.0 Mbps");
    expect(formatFrameAge(43)).toBe("40 ms");
    expect(formatFrameAge(1_240)).toBe("1.2 s");
  });
});
