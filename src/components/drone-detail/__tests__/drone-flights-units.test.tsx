/**
 * A drone's flight list reads in the operator's units, as Flight logs does.
 *
 * @license GPL-3.0-only
 */

import { afterEach, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import type { FlightRecord } from "@/lib/types";
import { useHistoryStore } from "@/stores/history-store";
import { useSettingsStore } from "@/stores/settings-store";
import { DroneFlightsTab } from "../DroneFlightsTab";

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ units: "metric" });
  useHistoryStore.setState({ records: [] });
});

it.each([
  ["metric", "3.22 km", "100 m"],
  ["imperial", "2.00 mi", "328 ft"],
] as const)("%s", (units, distance, altitude) => {
  useSettingsStore.setState({ units });
  const flight = { id: "f", droneId: "d", droneName: "D", date: 0, startTime: 0, endTime: 60, duration: 60, distance: 3218.7, maxAlt: 100, waypointCount: 0, status: "completed" };
  useHistoryStore.setState({ records: [flight as FlightRecord] });
  renderWithIntl(<DroneFlightsTab droneId="d" />);
  expect(screen.getByText(distance)).toBeInTheDocument();
  expect(screen.getByText(altitude)).toBeInTheDocument();
});
