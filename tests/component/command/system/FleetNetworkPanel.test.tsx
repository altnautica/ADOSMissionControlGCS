/**
 * FleetNetworkPanel lists the radio peers the node's own status reports, for
 * that node only, and leaves an unreported signal without a figure.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../helpers/intl-wrapper";

import { FleetNetworkPanel } from "@/components/command/system/FleetNetworkPanel";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { useClockStore } from "@/stores/clock-store";
import { useCommandFleetStore, type CommandNodeStatus } from "@/stores/command-fleet-store";

function status(deviceId: string, linkedPeers: CommandNodeStatus["linkedPeers"]): CommandNodeStatus {
  return { deviceId, updatedAt: Date.now(), linkedPeers } as CommandNodeStatus;
}

afterEach(() => {
  cleanup();
  useCommandFleetStore.setState({ nodeStatuses: {} });
});

describe("FleetNetworkPanel", () => {
  it("says no peer was reported when the node lists none", () => {
    renderWithIntl(<FleetNetworkPanel nodeDeviceId="gs-1" />);
    expect(screen.getByText("No peers detected")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("lists this node's linked peers with their radio readings", () => {
    const now = useClockStore.getState().now;
    useCommandFleetStore.setState({
      nodeStatuses: {
        "gs-1": status("gs-1", [
          { deviceId: "drone-a", role: "drone", rssiDbm: -55, channel: 149, seenAtUnix: Math.floor(now / 1000) - 120 },
          { deviceId: "drone-b" },
        ]),
        "gs-2": status("gs-2", [{ deviceId: "drone-c", rssiDbm: -40 }]),
      },
    });
    renderWithIntl(<FleetNetworkPanel nodeDeviceId="gs-1" />);

    const row = (id: string) => screen.getByText(id).closest("tr")!;
    expect(row("drone-a").textContent).toContain("-55 dBm");
    expect(row("drone-a").textContent).toContain("149");
    expect(row("drone-a").textContent).toContain("heard 2m ago");
    expect(row("drone-b").textContent).toContain(NO_DATA_GLYPH);
    expect(row("drone-b").textContent).not.toContain("dBm");
    expect(row("drone-b").textContent).toContain("never heard");
    expect(screen.queryByText("drone-c")).toBeNull();
  });
});
