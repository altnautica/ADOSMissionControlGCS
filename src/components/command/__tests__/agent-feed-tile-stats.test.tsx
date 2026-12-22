/**
 * @module command/agent-feed-tile-stats.test
 * @description Fleet grid tiles: every node kind shows its four readings, and
 * one nobody reported is a dash.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import messages from "../../../../locales/en.json";

vi.mock("@/hooks/use-agent-video-session", () => ({
  useAgentVideoSession: () => ({ state: "idle" }),
}));
vi.mock("@/hooks/use-whep-key", () => ({ usePairedWhepKey: () => null }));
vi.mock("../AgentFeedTileActions", () => ({ TileActions: () => null }));
vi.mock("../AgentFeedTileBadges", () => ({ TileBadges: () => null }));

import { AgentFeedTile } from "../AgentFeedTile";

function agent(profile: string, over: Record<string, unknown> = {}) {
  return {
    identity: { deviceId: "d1", name: "Bravo-02" },
    profile,
    liveness: "live",
    lastSeen: Date.now() - 12_000,
    telemetry: { armed: true, mode: "AUTO", gpsSatellites: 15, batteryRemaining: 80, altitudeRel: 10 },
    system: { cpuPercent: null, memoryPercent: null, temperature: null, diskPercent: null, fcReachable: true },
    video: { state: "unavailable", whepUrl: null, active: false },
    radio: null,
    ...over,
  } as never;
}

function renderTile(a: never) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AgentFeedTile
        agent={a}
        pinned={false}
        paused={false}
        onOpen={() => {}}
        onTogglePin={() => {}}
        onTogglePause={() => {}}
      />
    </NextIntlClientProvider>,
  );
}

const cf = messages.commandFleet;
afterEach(cleanup);

describe("AgentFeedTile stats", () => {
  it("shows a flight node's battery, satellites, height and mode, and when it was heard", () => {
    renderTile(agent("drone"));
    const stats = screen.getByTestId("agent-feed-stats").textContent ?? "";
    expect(stats).toContain(`${cf.battery}80%`);
    expect(stats).toContain(`${cf.gps}15`);
    expect(stats).toContain(`${cf.alt}10m`);
    expect(stats).toContain(`${cf.mode}AUTO`);
    expect(screen.getByTestId("agent-feed-tile").textContent).toContain("12s");
  });

  it("shows an unreported reading as a dash, never as zero", () => {
    renderTile(
      agent("drone", {
        telemetry: { armed: null, mode: null, gpsSatellites: null, batteryRemaining: null, altitudeRel: null },
      }),
    );
    const stats = screen.getByTestId("agent-feed-stats").textContent ?? "";
    expect(stats.match(/—/g)).toHaveLength(4);
    expect(stats).not.toMatch(/\d/);
  });

  it("shows the radio link on a ground station", () => {
    renderTile(agent("ground-station", { radio: { rssiDbm: -58, snrDb: 21, lossPercent: 0.4, bitrateKbps: 18_500 } }));
    const stats = screen.getByTestId("agent-feed-stats").textContent ?? "";
    expect(stats).toContain(`${cf.rssi}-58dBm`);
    expect(stats).toContain(`${cf.link}18.5Mbps`);
  });
});
