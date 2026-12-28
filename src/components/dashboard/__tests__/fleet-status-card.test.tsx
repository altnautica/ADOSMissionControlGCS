/**
 * @module dashboard/fleet-status-card.test
 * @description The GPS-denied count is a claim about the fleet now, so an
 * offline node's last-reported navigation flag must not be counted.
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next-intl", () => ({
  useTranslations: () => (k: string) => k,
}));

import { FleetStatusCard } from "../FleetStatusCard";
import { setFixtureFleet } from "../../../../tests/helpers/fleet-drones";

vi.mock("@/stores/node-registry/use-fleet-drones", async (importOriginal) =>
  (await import("../../../../tests/helpers/fleet-drones")).fleetDronesModuleMock(await importOriginal()),
);
import type { FleetDrone } from "@/lib/types";

function row(id: string, status: string, navigationGpsDenied: boolean, profile = "drone"): FleetDrone {
  return { id, name: id, status, navigationGpsDenied, profile } as unknown as FleetDrone;
}

afterEach(() => {
  cleanup();
  setFixtureFleet({ drones: [] });
});

describe("FleetStatusCard GPS-denied count", () => {
  it("counts only nodes that are not offline", () => {
    setFixtureFleet({
      drones: [
        row("a", "online", true),
        row("b", "offline", true),
        row("c", "offline", true),
      ],
    });
    render(<FleetStatusCard />);
    // The row reads "<label><count>"; the fleet has three GPS-denied nodes.
    const group = screen.getByRole("group", { name: "fleetStatus.title" });
    expect(group.textContent).toMatch(/gpsDenied1$/);
  });

  it("hides the row when every GPS-denied node is offline", () => {
    setFixtureFleet({ drones: [row("b", "offline", true)] });
    render(<FleetStatusCard />);
    expect(screen.queryByText("gpsDenied")).toBeNull();
  });

  it("does not count a ground station as a drone", () => {
    setFixtureFleet({ drones: [row("a", "online", false), row("g", "online", false, "ground-station")] });
    render(<FleetStatusCard />);
    const group = screen.getByRole("group", { name: "fleetStatus.title" });
    expect(group.textContent).toMatch(/totalDrones 1/);
    expect(group.textContent).toMatch(/online1$/);
  });
});
