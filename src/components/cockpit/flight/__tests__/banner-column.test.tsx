/**
 * @license GPL-3.0-only
 *
 * Every flight-screen banner sits in one column in one order, so a countdown
 * never hides a critical alert and neither hides the frozen picture.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { CockpitAlerts } from "@/components/cockpit/CockpitAlerts";
import { CockpitVideoStatusBanner } from "@/components/cockpit/CockpitVideoStatusBanner";
import { FlightFlowOverlays } from "@/components/cockpit/v2/FlightFlowOverlays";
import { parsePilotState } from "@/lib/hud/cockpit-frames";
import { demoPilotWire } from "@/mock/mock-pilot";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { useVideoStore } from "@/stores/video-store";
import { BannerColumn } from "../BannerColumn";

const DRONE = "node:banner-column";

afterEach(() => {
  cleanup();
  useDroneManager.setState({ selectedDroneId: null });
  useDroneStore.setState({ armState: "unknown", systemStatus: null, lastHeartbeat: 0 } as never);
  useVideoStore.setState({ isStreaming: false, degradedReason: null, degradedSince: null } as never);
  useNavStreamStore.getState().clear(DRONE);
});

describe("banner column", () => {
  it("lays out the frozen picture, the countdown and the alert one under the other", () => {
    const pilot = parsePilotState(demoPilotWire({ rth_countdown_s: 8 }));
    if (!pilot) throw new Error("demo pilot wire did not parse");
    useDroneManager.setState({ selectedDroneId: DRONE });
    useDroneStore.setState({ armState: "armed", armedAt: Date.now() - 60_000, systemStatus: 6, lastHeartbeat: Date.now() } as never);
    useVideoStore.setState({ isStreaming: true, degradedReason: "no_frames", degradedSince: Date.now() } as never);
    useNavStreamStore.getState().setPilot(DRONE, pilot);
    renderWithIntl(
      <BannerColumn>
        <CockpitVideoStatusBanner droneId={DRONE} />
        <CockpitAlerts droneId={DRONE} />
        <FlightFlowOverlays droneId={DRONE} pilot={pilot} />
      </BannerColumn>,
    );
    const column = screen.getByTestId("banner-column");
    const slotOf = (el: HTMLElement) => {
      let at = el;
      while (at.parentElement !== column) at = at.parentElement as HTMLElement;
      // In the flow: nothing in the column is placed on its own.
      expect(at.className).not.toMatch(/\b(absolute|fixed)\b/);
      return Number(/\border-(\d)/.exec(at.className)?.[1]);
    };
    const order = [
      slotOf(screen.getByTestId("cockpit-video-frozen")),
      slotOf(screen.getByTestId("low-battery-rth")),
      slotOf(screen.getByTestId("cockpit-alert-fcState")),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
});
