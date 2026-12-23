/**
 * @license GPL-3.0-only
 *
 * The reboot banner names the selected drone's parameters only, and a dismissal
 * does not hide a later parameter that also needs a reboot.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { RebootRequiredBanner } from "@/components/indicators/RebootRequiredBanner";
import { useDroneManager } from "@/stores/drone-manager";
import { useParamSafetyStore } from "@/stores/param-safety-store";

const needs = (droneId: string, name: string) => act(() => useParamSafetyStore.getState().trackRebootParam(droneId, name));

beforeEach(() => {
  useParamSafetyStore.getState().clear();
  useDroneManager.setState({ selectedDroneId: "a" });
});
afterEach(() => {
  cleanup();
  useDroneManager.setState({ selectedDroneId: null });
});

describe("RebootRequiredBanner", () => {
  it("is not shown for another drone's parameters", () => {
    needs("a", "SERIAL1_PROTOCOL");
    renderWithIntl(<RebootRequiredBanner />);
    expect(screen.getByText("SERIAL1_PROTOCOL")).toBeTruthy();
    act(() => useDroneManager.setState({ selectedDroneId: "b" }));
    expect(screen.queryByText("SERIAL1_PROTOCOL")).toBeNull();
  });

  it("shows again for a new parameter after a dismissal", () => {
    needs("a", "SERIAL1_PROTOCOL");
    renderWithIntl(<RebootRequiredBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("SERIAL1_PROTOCOL")).toBeNull();
    needs("a", "GPS_TYPE");
    expect(screen.getByText("SERIAL1_PROTOCOL, GPS_TYPE")).toBeTruthy();
  });
});
