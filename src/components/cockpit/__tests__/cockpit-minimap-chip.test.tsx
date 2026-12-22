/**
 * @license GPL-3.0-only
 *
 * The compact cockpit's round map chip carries the map and its expand button
 * only, and a swipe on it turns the card.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="overview-map" /> }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { useCockpitViewStore } from "@/lib/cockpit/views";
import { useMinimapModeStore } from "@/stores/minimap-mode-store";
import { BottomLeftCard } from "../flight/BottomLeftCard";
import { FlightGridContext } from "../flight/flight-context";
import { flightGrid } from "../flight/flight-grid";

const DRONE = "node:map-chip";
const compact = flightGrid({ width: 580, height: 360, widthClass: "compact" });

afterEach(() => {
  cleanup();
  useMinimapModeStore.setState({ pinByVehicle: {} });
  useCockpitViewStore.setState({ byDrone: {}, splitByDrone: {} });
});

describe("compact map chip", () => {
  it.each(["map", "local"] as const)("shows only the expand button over the %s frame", (pin) => {
    useMinimapModeStore.setState({ pinByVehicle: { [DRONE]: pin } });
    renderWithIntl(
      <FlightGridContext.Provider value={compact}>
        <BottomLeftCard droneId={DRONE} />
      </FlightGridContext.Provider>,
    );
    expect(document.querySelector(".mmap-seg")).toBeNull();
    expect(screen.queryByTestId("minimap-layers")).toBeNull();
    fireEvent.click(screen.getByTestId("minimap-open-map"));
    expect(useCockpitViewStore.getState().byDrone[DRONE]).toBe("map");
  });

  it("turns the card on a swipe over its map", () => {
    renderWithIntl(
      <FlightGridContext.Provider value={compact}>
        <BottomLeftCard droneId={DRONE} />
      </FlightGridContext.Provider>,
    );
    const map = screen.getByTestId("cockpit-minimap");
    fireEvent.pointerDown(map, { clientX: 80 });
    fireEvent.pointerUp(map, { clientX: 20 });
    expect(document.querySelector("[data-zone='bottom_left_card']")?.getAttribute("data-face")).toBe("attitude_radar");
  });
});
