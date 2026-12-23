/**
 * The app settings pages say what is true: event switches read off while the
 * sounds are off, a map zoom the map cannot use is refused, a page can be put
 * back to its defaults, and a region leaves units the operator picked alone.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import messages from "../../../../locales/en.json";
import NotificationsPage from "@/app/config/notifications/page";
import ThemePage from "@/app/config/theme/page";
import ConfigurationPage from "@/app/config/page";
import { ControllersSection } from "@/components/hardware/ControllersSection";
import { CustomTileSourceEditor } from "@/components/map/CustomTileSourceEditor";
import { useCockpitPrefsStore } from "@/stores/cockpit-prefs-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { DEADZONE_MIN } from "@/stores/input-store";
import { useSettingsStore } from "@/stores/settings-store";
import { LocationCard, RegionalCard } from "../GeneralSection";
import { NotificationsSection } from "../NotificationsSection";

const initial = useSettingsStore.getState();
const settings = () => useSettingsStore.getState();
const custom = messages.basemap.custom;
const URL_TEMPLATE = "https://tiles.example/{z}/{x}/{y}.png";

beforeEach(() => {
  useSettingsStore.setState(initial, true);
  toast.mockClear();
});
afterEach(cleanup);

function resetPage() {
  fireEvent.click(screen.getByRole("button", { name: messages.settings.resetPage.button }));
  const dialog = screen.getByRole("alertdialog");
  return within(dialog).getByRole("button", { name: messages.settings.resetPage.confirm });
}

describe("event sounds while the sounds are off", () => {
  it("read off, and come back as they were", () => {
    useSettingsStore.setState({ audioEnabled: false, alertGpsLost: true });
    renderWithIntl(<NotificationsSection />);
    const gps = screen.getByRole("switch", { name: messages.notifications.gpsLost });
    expect(gps).toHaveAttribute("aria-checked", "false");
    expect(settings().alertGpsLost).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: messages.notifications.enableAudio }));
    expect(gps).toHaveAttribute("aria-checked", "true");
  });
});

describe("custom map", () => {
  const zoom = () => screen.getByLabelText(custom.maxZoom);
  const use = () => screen.getByRole("button", { name: custom.use });

  it("refuses a zoom the map cannot use instead of changing it", () => {
    renderWithIntl(<CustomTileSourceEditor />);
    fireEvent.change(screen.getByLabelText(custom.url), { target: { value: URL_TEMPLATE } });
    for (const bad of ["99", "0", "", "4.5"]) {
      fireEvent.change(zoom(), { target: { value: bad } });
      expect(screen.getByText("Enter a whole number from 1 to 24.")).toBeInTheDocument();
      expect(use()).toBeDisabled();
    }
    fireEvent.change(zoom(), { target: { value: "24" } });
    fireEvent.click(use());
    expect(settings()).toMatchObject({ customTileUrl: URL_TEMPLATE, customTileMaxZoom: 24, mapTileSource: "custom" });
    expect(toast).toHaveBeenCalledWith(custom.inUse, "success");
  });

  it("can be removed, and Undo brings it back", () => {
    useSettingsStore.setState({ customTileUrl: URL_TEMPLATE, customTileMaxZoom: 12, mapTileSource: "custom" });
    renderWithIntl(<CustomTileSourceEditor />);
    fireEvent.click(screen.getByRole("button", { name: custom.remove }));
    expect(settings()).toMatchObject({ customTileUrl: "", mapTileSource: "satellite" });
    act(() => toast.mock.lastCall![2].action.onClick());
    expect(settings()).toMatchObject({ customTileUrl: URL_TEMPLATE, customTileMaxZoom: 12, mapTileSource: "custom" });
  });
});

describe("Reset this page", () => {
  it("asks, then puts only this page back", () => {
    useSettingsStore.setState({ audioEnabled: true, batteryWarningPct: 45, units: "imperial" });
    useCockpitPrefsStore.setState({ voicePrompts: false });
    renderWithIntl(<NotificationsPage />);
    const confirm = resetPage();
    expect(settings().batteryWarningPct).toBe(45);
    fireEvent.click(confirm);
    expect(settings()).toMatchObject({ audioEnabled: false, batteryWarningPct: 30, units: "imperial" });
    expect(useCockpitPrefsStore.getState().voicePrompts).toBe(true);
  });

  it("resets the theme page", () => {
    useSettingsStore.setState({ themeMode: "nord", accentColor: "red", pushThemeToAgents: false });
    renderWithIntl(<ThemePage />);
    fireEvent.click(resetPage());
    expect(settings()).toMatchObject({ themeMode: "dark", accentColor: "blue", pushThemeToAgents: true });
  });

  it("resets General but keeps the language", () => {
    useSettingsStore.setState({ units: "imperial", jurisdiction: "faa", autoReconnect: false, locale: "de" });
    renderWithIntl(<ConfigurationPage />);
    fireEvent.click(resetPage());
    expect(settings()).toMatchObject({ units: "metric", jurisdiction: null, autoReconnect: true, locale: "de" });
  });
});

describe("General", () => {
  const pickRegion = (name: RegExp) => {
    fireEvent.click(screen.getAllByRole("combobox")[0]);
    fireEvent.click(screen.getByRole("option", { name }));
  };

  it("a region sets the units only while they follow the region", () => {
    renderWithIntl(<RegionalCard />);
    pickRegion(/FAA/);
    expect(settings().units).toBe("imperial");
    act(() => settings().setUnits("metric"));
    pickRegion(/DGCA/);
    act(() => settings().setUnits("imperial"));
    pickRegion(/CASA/);
    expect(settings().units).toBe("imperial");
  });

  it("says when no position arrived", async () => {
    useGcsLocationStore.setState({ permission: "prompt", requestPermission: async () => "prompt" });
    renderWithIntl(<LocationCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: messages.general.showPosition }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(messages.general.noPositionYet);
    expect(settings().locationEnabled).toBe(false);
  });
});

it("the deadzone slider starts where the store does", () => {
  renderWithIntl(<ControllersSection />);
  const slider = screen.getByRole("slider", { name: messages.inputDevices.deadzone });
  expect(Number(slider.getAttribute("min") ?? slider.getAttribute("aria-valuemin"))).toBe(DEADZONE_MIN);
});
