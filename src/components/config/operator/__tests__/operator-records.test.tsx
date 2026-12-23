/**
 * The operator's records: amounts are never negative, a record opens from the
 * keyboard and names its own buttons, an inspection date restarts the interval,
 * and an aircraft can be linked to the flight controller it carries.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

vi.mock("idb-keyval", () => ({ get: async () => undefined, set: async () => {} }));

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import messages from "../../../../../locales/en.json";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useEquipmentRegistryStore } from "@/stores/equipment-registry-store";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { AircraftRegistryEditor } from "../AircraftRegistryEditor";
import { EquipmentRegistryEditor } from "../EquipmentRegistryEditor";
import { OperatorProfileEditor } from "../OperatorProfileEditor";

const text = messages.operatorRegistry;

beforeEach(() => {
  useAircraftRegistryStore.setState({
    aircraft: { a: { id: "a", name: "Survey one" }, b: { id: "b", name: "Survey two", hardwareUids: ["beef"] } },
  });
  useEquipmentRegistryStore.setState({
    items: { e: { id: "e", type: "prop_set", label: "Props A", totalFlightHours: 30, inspectionIntervalHours: 25 } },
  });
});
afterEach(() => {
  cleanup();
  useDroneManager.setState({ drones: new Map() });
});

describe("amounts", () => {
  it("a negative number of hours stays in the field with the reason and is not saved", () => {
    renderWithIntl(<OperatorProfileEditor />);
    const hours = screen.getByLabelText(text.profile.priorPicHours);
    fireEvent.change(hours, { target: { value: "-5" } });
    expect(screen.getByText(text.notNegative)).toBeInTheDocument();
    fireEvent.blur(hours);
    expect(useOperatorProfileStore.getState().profile.pilotTotalHoursPriorPic).toBeUndefined();
    fireEvent.change(hours, { target: { value: "5" } });
    fireEvent.blur(hours);
    expect(useOperatorProfileStore.getState().profile.pilotTotalHoursPriorPic).toBe(5);
  });

  it("a count takes whole numbers only", () => {
    renderWithIntl(<EquipmentRegistryEditor />);
    fireEvent.click(screen.getByRole("button", { name: "Props A" }));
    fireEvent.change(screen.getByLabelText(text.equipment.totalFlights), { target: { value: "1.5" } });
    expect(screen.getByText(text.wholeNumber)).toBeInTheDocument();
    expect(useEquipmentRegistryStore.getState().items.e.totalFlights).toBeUndefined();
  });
});

describe("table rows", () => {
  it("open from the name's own button, and Delete says what it deletes", () => {
    renderWithIntl(<AircraftRegistryEditor />);
    const open = screen.getByRole("button", { name: "Survey one" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Delete Survey one" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Survey two" })).toBeInTheDocument();
  });

  it("an aircraft with no category reads Not set", () => {
    renderWithIntl(<AircraftRegistryEditor />);
    fireEvent.click(screen.getByRole("button", { name: "Survey one" }));
    expect(screen.getByLabelText(text.aircraft.categoryLabel)).toHaveTextContent(text.aircraft.notSet);
  });
});

it("a typed inspection date restarts the interval", () => {
  renderWithIntl(<EquipmentRegistryEditor />);
  expect(useEquipmentRegistryStore.getState().isInspectionDue("e")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Props A" }));
  fireEvent.change(screen.getByLabelText(text.equipment.lastInspected), { target: { value: "2026-01-02" } });
  expect(useEquipmentRegistryStore.getState().items.e).toMatchObject({ lastInspectedAt: "2026-01-02", hoursAtLastInspection: 30 });
  expect(useEquipmentRegistryStore.getState().isInspectionDue("e")).toBe(false);
});

it("linking a connected flight controller takes it from the aircraft that had it", () => {
  const drone = { id: "random-id", name: "On the bench", protocol: { getVehicleInfo: () => ({ hardwareUid: "beef" }) } };
  useDroneManager.setState({ drones: new Map([["random-id", drone as unknown as ManagedDrone]]) });
  renderWithIntl(<AircraftRegistryEditor />);
  fireEvent.click(screen.getByRole("button", { name: "Survey one" }));
  const select = screen.getByLabelText(text.aircraft.controllerLabel);
  expect(select).toHaveTextContent(text.aircraft.controllerNone);
  fireEvent.click(select);
  fireEvent.click(screen.getByRole("option", { name: /On the bench/ }));
  const { aircraft } = useAircraftRegistryStore.getState();
  expect(aircraft.a.hardwareUids).toEqual(["beef"]);
  expect(aircraft.b.hardwareUids).toEqual([]);
});
