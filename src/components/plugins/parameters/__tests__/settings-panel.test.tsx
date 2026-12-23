/**
 * The settings panel over an in-memory vehicle: words, staging, saving, the
 * unread note, presets, conditions, crossed pairs, warnings and the drawer.
 * @license GPL-3.0-only
 */

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { guardLeave, useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useSettingsStore } from "@/stores/settings-store";

import { renderPanel } from "./panel-harness";

vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));

const DISTANCE = {
  key: "follow_distance_m",
  schema: { type: "number", minimum: 3, maximum: 30, step: 0.5, default: 6 },
  ui: { widget: "range", label: "settings.followDistance", group: "position", unit: "m" },
};
const MODE = {
  key: "follow_mode",
  schema: { type: "string", enum: ["follow", "orbit"], default: "follow" },
  ui: { label: "settings.followMode", group: "position" },
};
const FOV = {
  key: "camera_hfov_deg",
  schema: { type: "number", minimum: 30, maximum: 160, step: 1 },
  ui: { label: "settings.cameraHfov", group: "position" },
};
const RAW_KEY = /^[a-z_]+(\.[A-Za-z_]+)+$/;

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  useSettingsStore.setState({ units: "metric" });
  useDirtyPanelsStore.setState({ panels: new Map(), pendingLeave: null, saving: false, saveError: null });
});

describe("words", () => {
  it("never shows a raw key, whether or not the plugin has the string", () => {
    const { container } = renderPanel({ parameters: [DISTANCE, MODE, FOV] });
    const texts = [...container.querySelectorAll("*")].map((el) => el.textContent ?? "");
    expect(texts.filter((text) => RAW_KEY.test(text))).toEqual([]);
    expect(screen.getByText("Follow mode")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Follow mode" }).textContent).toContain("Follow");
  });

  it("uses the plugin's own words where it has them", () => {
    renderPanel(
      { parameters: [MODE], settings: [{ id: "position", title: "settings.position", description: "settings.position.help" }] },
      { strings: { "settings.followMode": "Mode", "follow_mode.follow": "Behind the subject", "settings.position": "Position", "settings.position.help": "Where it flies" } },
    );
    expect(screen.getByRole("combobox", { name: "Mode" }).textContent).toContain("Behind the subject");
    expect(screen.getByRole("region", { name: "Position" }).textContent).toContain("Where it flies");
  });
});

describe("a setting with no default", () => {
  it("says it is not set, never its minimum", () => {
    const { row } = renderPanel({ parameters: [FOV] });
    expect(row("camera_hfov_deg").textContent).toContain("Not set");
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("");
  });

  it("says what applies, and goes back to it", async () => {
    const unset = { ...FOV, ui: { ...FOV.ui, unset: "Use what the camera reports" } };
    const { row, written } = renderPanel({ parameters: [unset] }, { stored: { camera_hfov_deg: 70 } });
    expect(row("camera_hfov_deg").textContent).not.toContain("Use what the camera reports");
    fireEvent.click(within(row("camera_hfov_deg")).getByRole("button", { name: /Reset .* to Use what the camera reports/ }));
    expect(row("camera_hfov_deg").textContent).toContain("Use what the camera reports");
    save();
    await waitFor(() => expect(written).toEqual([["camera_hfov_deg", null]]));
  });
});

describe("staging and saving", () => {
  it("writes nothing until Save, then each change once", async () => {
    const { written } = renderPanel({ parameters: [DISTANCE, MODE] }, { stored: { follow_distance_m: 6 } });
    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "10" } });
    fireEvent.blur(field);
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("10");
    expect(screen.getByText("1 change")).toBeTruthy();
    expect(written).toEqual([]);
    save();
    await waitFor(() => expect(written).toEqual([["follow_distance_m", 10]]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });

  it("writes nothing when a field is focused and left", () => {
    renderPanel({ parameters: [DISTANCE] }, { readState: "unread" });
    const field = screen.getByRole("spinbutton");
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("keeps what the vehicle refused staged, and names the reason", async () => {
    renderPanel({ parameters: [DISTANCE] }, { refuse: { follow_distance_m: "The drone did not take this change: too far" } });
    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "20" } });
    fireEvent.blur(field);
    save();
    expect(await screen.findByText(/too far/)).toBeTruthy();
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("20");
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("holds a value inside its range and says so", () => {
    const { row } = renderPanel({ parameters: [DISTANCE] });
    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "90" } });
    fireEvent.blur(field);
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("30");
    expect(within(row("follow_distance_m")).getByRole("alert").textContent).toBe("Kept between 3 m and 30 m");
  });

  it("asks before the page is left with unsaved changes", () => {
    renderPanel({ parameters: [DISTANCE] });
    const leave = vi.fn();
    act(() => guardLeave(leave));
    expect(leave).toHaveBeenCalledOnce();
    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "9" } });
    fireEvent.blur(field);
    act(() => guardLeave(leave));
    expect(leave).toHaveBeenCalledOnce();
  });

  it("lets go of a number field when the wheel turns over it", () => {
    renderPanel({ parameters: [DISTANCE] });
    const field = screen.getByRole("spinbutton");
    field.focus();
    fireEvent.wheel(field, { deltaY: 100 });
    expect(document.activeElement).not.toBe(field);
  });

  it("shows and takes metres in feet for an operator who works in feet", async () => {
    useSettingsStore.setState({ units: "imperial" });
    const { written } = renderPanel({ parameters: [DISTANCE] });
    const field = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(field.value).toBe("19.7");
    fireEvent.change(field, { target: { value: "32.8" } });
    fireEvent.blur(field);
    save();
    await waitFor(() => expect(written).toEqual([["follow_distance_m", 10]]));
  });
});

describe("what the vehicle holds", () => {
  it("says once that nothing could be read, and offers a retry", () => {
    const { reload, container } = renderPanel({ parameters: [DISTANCE, MODE] }, { readState: "unread" });
    expect(screen.getAllByText("These are defaults. The drone's own values could not be read.")).toHaveLength(1);
    expect(within(container).queryByText("Default")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("says once that nothing is stored, not on every row", () => {
    const { container } = renderPanel({ parameters: [DISTANCE, MODE] });
    expect(screen.getByText(/^Nothing is stored on this drone yet/)).toBeTruthy();
    expect(within(container).queryByText("Default")).toBeNull();
  });

  it("marks only the settings the vehicle does not hold", () => {
    const { row } = renderPanel({ parameters: [DISTANCE, MODE] }, { stored: { follow_distance_m: 12 } });
    expect(row("follow_mode").textContent).toContain("Default");
    expect(row("follow_distance_m").textContent).not.toContain("Default");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});

describe("sections", () => {
  it("stages a preset without writing it", () => {
    const { written } = renderPanel({
      parameters: [DISTANCE],
      settings: [{ id: "position", title: "Position", presets: [{ id: "close", label: "Close", values: { follow_distance_m: 4 } }] }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("4");
    expect(screen.getByRole("button", { name: "Close" }).getAttribute("aria-pressed")).toBe("true");
    expect(written).toEqual([]);
  });

  it("folds a section and counts what differs from default", () => {
    renderPanel(
      { parameters: [DISTANCE, MODE], settings: [{ id: "position", title: "Position", collapsed: true }] },
      { stored: { follow_distance_m: 9 } },
    );
    const header = screen.getByRole("button", { name: /Position/ });
    expect(header.textContent).toContain("1 changed from default");
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(header);
    expect(screen.getByRole("spinbutton")).toBeTruthy();
  });

  it("shows and locks a control by its conditions, with the reason", () => {
    const { container, row } = renderPanel({
      parameters: [
        MODE,
        { ...DISTANCE, ui: { ...DISTANCE.ui, visible_if: { key: "follow_mode", in: ["orbit"] } } },
        { key: "rate", schema: { type: "number", default: 5 }, ui: { enabled_if: { key: "follow_mode", equals: "orbit" }, disabled_reason: "Only while circling" } },
      ],
    });
    expect(container.querySelector('[data-param="follow_distance_m"]')).toBeNull();
    expect(row("rate").textContent).toContain("Only while circling");
    expect((within(row("rate")).getByRole("spinbutton") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("combobox", { name: "Follow mode" }));
    fireEvent.click(screen.getByRole("option", { name: "Orbit" }));
    expect(row("follow_distance_m")).toBeTruthy();
    expect(row("rate").textContent).not.toContain("Only while circling");
  });
});

const PAIR = [
  { key: "low", schema: { type: "number", minimum: 0, maximum: 100, default: 20 }, ui: { label: "Lower bound", order_with: { below: "high" } } },
  { key: "high", schema: { type: "number", minimum: 0, maximum: 100, default: 60 }, ui: { label: "Upper bound" } },
];

describe("a pair in order", () => {
  it("refuses a crossed pair with the reason under both rows", () => {
    const { row, written } = renderPanel({ parameters: PAIR });
    const field = within(row("low")).getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "80" } });
    fireEvent.blur(field);
    for (const key of ["low", "high"]) {
      expect(within(row(key)).getByRole("alert").textContent).toBe("Lower bound must be below Upper bound");
    }
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect(written).toEqual([]);
  });

  it("does not hold back another change when the vehicle came with a crossed pair", () => {
    renderPanel({ parameters: [...PAIR, DISTANCE] }, { stored: { low: 90 } });
    fireEvent.change(screen.getByRole("slider"), { target: { value: "12" } });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

const LASER = {
  key: "laser_enabled",
  schema: { type: "boolean", default: false },
  ui: { label: "Laser", confirm: "The laser can harm eyes. Arm it?" },
};

describe("a value with a warning", () => {
  it("is written only after the operator agrees", async () => {
    const { written } = renderPanel({ parameters: [LASER] });
    fireEvent.click(screen.getByRole("switch"));
    save();
    expect(await screen.findByText("The laser can harm eyes. Arm it?")).toBeTruthy();
    expect(written).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(written).toEqual([["laser_enabled", true]]));
  });

  it("asks nothing when the switch is turned off", async () => {
    const { written } = renderPanel({ parameters: [LASER] }, { stored: { laser_enabled: true } });
    fireEvent.click(screen.getByRole("switch"));
    save();
    await waitFor(() => expect(written).toEqual([["laser_enabled", false]]));
  });
});

describe("written on release", () => {
  it("writes once when the slider is let go, never while it moves, in the cockpit drawer", async () => {
    const { written } = renderPanel({ parameters: [DISTANCE] }, { variant: "drawer" });
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "8" } });
    fireEvent.change(slider, { target: { value: "9" } });
    expect(written).toEqual([]);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    fireEvent.pointerUp(slider);
    await waitFor(() => expect(written).toEqual([["follow_distance_m", 9]]));
  });

  it("goes back to what the vehicle holds when the write is refused", async () => {
    renderPanel({ parameters: [DISTANCE] }, { variant: "drawer", stored: { follow_distance_m: 7 }, refuse: { follow_distance_m: "No answer" } });
    const slider = screen.getByRole("slider") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "9" } });
    fireEvent.pointerUp(slider);
    expect(await screen.findByText("No answer")).toBeTruthy();
    await waitFor(() => expect(slider.value).toBe("7"));
  });

  it("writes a live setting of the page at once and leaves the others to Save", async () => {
    const zoom = { key: "zoom", schema: { type: "number", minimum: 1, maximum: 30, default: 1 }, ui: { widget: "range", apply: "live" } };
    const { written, row } = renderPanel({ parameters: [zoom, DISTANCE] });
    const slider = within(row("zoom")).getByRole("slider");
    fireEvent.change(slider, { target: { value: "4" } });
    fireEvent.pointerUp(slider);
    await waitFor(() => expect(written).toEqual([["zoom", 4]]));
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});
