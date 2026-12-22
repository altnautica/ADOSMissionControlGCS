/**
 * @license GPL-3.0-only
 *
 * Following MCP activity never navigates while a flight screen is open or a
 * vehicle is armed, and does not replay the missed jump afterwards.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { McpActivityRow } from "@/lib/mcp/activity";
import { MCP_NAVIGATE_EVENT } from "@/lib/mcp/navigate";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { useMcpActivityStore } from "@/stores/mcp-activity-store";
import { useMcpFollowStore } from "@/stores/mcp-follow-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { McpAutoNavBridge } from "../McpAutoNavBridge";

const ID = "node:mcp-guard";
const routes: string[] = [];
const onRoute = (e: Event) => routes.push((e as CustomEvent<string>).detail);
let seq = 0;

function toolCall() {
  act(() => {
    vi.advanceTimersByTime(10);
    useMcpActivityStore.setState({
      latestNav: {
        id: `r${++seq}`,
        tsUs: Date.now() * 1000,
        node: "",
        surface: { kind: "route", path: "/plan" },
      } as McpActivityRow,
    });
  });
}

const settle = () => act(() => void vi.advanceTimersByTime(1000));

function report(armState: "armed" | "disarmed") {
  act(() => {
    const registry = useNodeRegistryStore.getState();
    registry.upsertPresence(ID, { name: "Guard" }, "local");
    registry.attachFc(ID, ID);
    registry.updateFcTelemetry(ID, { armState, lastHeartbeat: Date.now() });
    vi.advanceTimersByTime(50);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  routes.length = 0;
  window.addEventListener(MCP_NAVIGATE_EVENT, onRoute);
  useMcpActivityStore.setState({ latestNav: null });
  useMcpFollowStore.setState({ followLock: true });
});

afterEach(() => {
  cleanup();
  window.removeEventListener(MCP_NAVIGATE_EVENT, onRoute);
  useMcpFollowStore.setState({ followLock: false });
  useFlightScreenStore.setState({ mounted: 0 });
  useNodeRegistryStore.getState().clear();
  vi.useRealTimers();
});

describe("MCP follow navigation", () => {
  it("follows with every vehicle disarmed and no flight screen", () => {
    report("disarmed");
    renderWithIntl(<McpAutoNavBridge />);
    toolCall();
    settle();
    expect(routes).toEqual(["/plan"]);
  });

  it("stays put while a vehicle is armed, and does not jump after it disarms", () => {
    report("armed");
    renderWithIntl(<McpAutoNavBridge />);
    toolCall();
    settle();
    expect(routes).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("paused");
    report("disarmed");
    settle();
    expect(routes).toEqual([]);
    toolCall();
    settle();
    expect(routes).toEqual(["/plan"]);
  });

  it("drops a jump already waiting when a flight screen opens", () => {
    renderWithIntl(<McpAutoNavBridge />);
    toolCall();
    act(() => useFlightScreenStore.getState().enter());
    settle();
    expect(routes).toEqual([]);
  });
});
