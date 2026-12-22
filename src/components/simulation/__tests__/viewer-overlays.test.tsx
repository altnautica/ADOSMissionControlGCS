/**
 * @license GPL-3.0-only
 *
 * Simulate's mission warning names the first issue and docks with the playback
 * bar.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  result: { valid: true, errors: [] as unknown[], warnings: [] as unknown[] },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/hooks/use-validation-options", () => ({ useValidationOptions: () => ({}) }));
vi.mock("@/lib/validation/mission-validator", () => ({ validateMission: () => mocks.result }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { MissionWarningBanner } from "../MissionWarningBanner";
import { SimBottomDock } from "../SimBottomDock";
import type { Waypoint } from "@/lib/types";

const WAYPOINTS: Waypoint[] = [{ id: "a", lat: 1, lon: 1, alt: 30 }];
const issue = (key: string, params?: Record<string, number>) => ({ severity: "warning", code: "x", message: "", text: { key, params } });

afterEach(() => {
  cleanup();
  mocks.push.mockReset();
});

describe("MissionWarningBanner", () => {
  it("names the first warning and how many more there are", () => {
    mocks.result = { valid: true, errors: [], warnings: [issue("wpOutsideGeofencePolygon", { v0: 3 }), issue("homeNotSet")] };
    renderWithIntl(<MissionWarningBanner waypoints={WAYPOINTS} />);
    expect(screen.getByText("Mission has 2 warnings")).toBeInTheDocument();
    expect(screen.getByText("WP3: Outside geofence polygon +1 more")).toBeInTheDocument();
  });

  it("sits over the playback bar in the bottom dock, clear of the map options and the readout", () => {
    mocks.result = { valid: true, errors: [], warnings: [issue("wpOutsideGeofencePolygon", { v0: 1 })] };
    renderWithIntl(<SimBottomDock notice={<MissionWarningBanner waypoints={WAYPOINTS} />} bar={<div>bar</div>} />);
    const column = screen.getByTestId("sim-bottom-dock-bar");
    expect(column.contains(screen.getByText("WP1: Outside geofence polygon"))).toBe(true);
    expect(column.lastElementChild?.textContent).toBe("bar");
  });

  it("dismisses from a labelled button", () => {
    mocks.result = { valid: true, errors: [], warnings: [issue("wpOutsideGeofencePolygon", { v0: 1 })] };
    renderWithIntl(<MissionWarningBanner waypoints={WAYPOINTS} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss warning" }));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
