/**
 * Component tests for the Command multi-agent overview.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";

const videoEnabledCalls: boolean[] = [];

vi.mock("@/hooks/use-agent-video-session", () => ({
  useAgentVideoSession: ({ enabled }: { enabled: boolean }) => {
    videoEnabledCalls.push(enabled);
    return {
      state: enabled ? "connected" : "idle",
      error: null,
      stats: { fps: enabled ? 30 : 0, bitrateKbps: enabled ? 4200 : 0 },
    };
  },
}));

import { CommandFleetOverview } from "@/components/command/CommandFleetOverview";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

function drone(i: number): FleetNodeEntry {
  return {
    _id: `drone-${i}`,
    deviceId: `device-${i}`,
    name: `Agent ${i}`,
    apiKey: "secret",
    board: "Reference",
    tier: 2,
    lastIp: `192.168.1.${10 + i}`,
    lastSeen: Date.now(),
    fcConnected: true,
    pairedAt: Date.now() - i,
    profile: "drone",
    isLocal: false,
  };
}

describe("CommandFleetOverview", () => {
  beforeEach(() => {
    videoEnabledCalls.length = 0;
    useCommandFleetStore.getState().clear();
  });

  it("renders paired agents with quick telemetry and opens focused details", () => {
    const paired = [drone(1), drone(2)];
    useCommandFleetStore.getState().setNodeStatuses([
      {
        deviceId: "device-1",
        version: "0.9.10",
        boardName: "Reference",
        cpuPercent: 21,
        memoryPercent: 42,
        fcConnected: true,
        services: [{ name: "ados-api", status: "running" }],
        videoState: "stopped",
        updatedAt: Date.now(),
      },
      {
        deviceId: "device-2",
        version: "0.9.10",
        boardName: "Reference",
        cpuPercent: 33,
        memoryPercent: 55,
        fcConnected: false,
        services: [],
        videoState: "stopped",
        updatedAt: Date.now() - 30_000,
      },
    ]);
    useCommandFleetStore.getState().setTelemetry("device-1", {
      mode: "LOITER",
      armed: false,
      battery: { remaining: 84, voltage: 15.8 },
      gps: { satellites: 14, fix_type: 3 },
      position: { alt_rel: 42 },
    });

    const onOpenAgent = vi.fn();
    const { getByText } = renderWithIntl(
      <CommandFleetOverview
        fleetNodes={paired}
        onOpenAgent={onOpenAgent}
        onOpenPairing={() => {}}
      />,
    );

    expect(getByText("Agent overview")).toBeTruthy();
    expect(getByText("Agent 1")).toBeTruthy();
    expect(getByText("Agent 2")).toBeTruthy();
    expect(getByText("LOITER")).toBeTruthy();

    fireEvent.click(getByText("Agent 1"));
    expect(onOpenAgent).toHaveBeenCalledWith("device-1");
  });

  it("caps active overview video sessions at four", () => {
    const paired = Array.from({ length: 5 }, (_, i) => drone(i + 1));
    // Video plays from each node's stored base, so the nodes are paired here.
    useLocalNodesStore.setState({
      nodes: paired.map((d) => ({
        deviceId: d.deviceId,
        name: d.name,
        hostname: `http://${d.lastIp}:8080`,
        apiKey: "secret",
      })) as never,
    });
    useCommandFleetStore.getState().setNodeStatuses(
      paired.map((d) => ({
        deviceId: d.deviceId,
        version: "0.9.10",
        boardName: "Reference",
        cpuPercent: 20,
        memoryPercent: 40,
        fcConnected: true,
        services: [{ name: "ados-video", status: "running" }],
        lastIp: d.lastIp,
        videoState: "running",
        videoWhepUrl: "/whep",
        updatedAt: Date.now(),
      })),
    );

    renderWithIntl(
      <CommandFleetOverview
        fleetNodes={paired}
        onOpenAgent={() => {}}
        onOpenPairing={() => {}}
      />,
    );

    expect(videoEnabledCalls.slice(-paired.length).filter(Boolean)).toHaveLength(4);
  });
});
