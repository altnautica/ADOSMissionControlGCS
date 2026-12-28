/**
 * @license GPL-3.0-only
 *
 * The router card over the body the station serves: the passphrase is never
 * shown, name and passphrase go out in one write, and a port is asked for only
 * when there are several.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import type { FleetRouterView } from "@/lib/api/ground-station/types";
import { FleetRouterCard } from "../FleetRouterCard";

const PORT = { addr: "192.168.50.10", mac: "02:00:00:00:00:0a", name: "eno1" };
const SECOND = { addr: null, mac: "02:00:00:00:00:0b", name: "enp3s0" };

const OFF: FleetRouterView = {
  addr: null,
  enabled: false,
  iface: null,
  interface: "",
  passphrase_set: false,
  ports: [PORT],
  problem: null,
  ssid: "",
  warnings: [],
};
const ON: FleetRouterView = { ...OFF, addr: PORT.addr, enabled: true, iface: PORT.name, passphrase_set: true, ssid: "Field" };

const show = (router: FleetRouterView, onSave = vi.fn(async () => {})) => {
  renderSettingsPage(<FleetRouterCard router={router} onSave={onSave} />);
  return onSave;
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveButton = () => screen.queryByRole<HTMLButtonElement>("button", { name: "Save" });

afterEach(cleanup);

describe("FleetRouterCard", () => {
  it("sets a new router up in one write, without a question", async () => {
    const onSave = show(OFF);
    type("Wi-Fi name", "Field");
    type("Passphrase", " spaced-out");
    expect(saveButton()?.disabled).toBe(true);
    type("Passphrase", "long-enough");
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    fireEvent.click(saveButton()!);
    await waitFor(() =>
      expect(onSave.mock.calls).toEqual([[{ ssid: "Field", passphrase: "long-enough", enabled: true }]]),
    );
  });

  it("says that a passphrase is set and never shows one", () => {
    show(ON);
    expect(screen.getByLabelText<HTMLInputElement>("Passphrase").value).toBe("");
    expect(screen.getByText("A passphrase is set.")).toBeTruthy();
    expect(saveButton()).toBeNull();
  });

  it("asks before it cuts off the drones that joined", async () => {
    const onSave = show(ON);
    type("Wi-Fi name", "Meadow");
    fireEvent.click(saveButton()!);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/cannot reach the router any more/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ssid: "Meadow" }));
  });

  it("counts the bytes of the name", () => {
    show(ON);
    type("Wi-Fi name", "é".repeat(17));
    expect(saveButton()?.disabled).toBe(true);
    type("Wi-Fi name", "é".repeat(16));
    expect(saveButton()?.disabled).toBe(false);
  });

  it("offers the wired port only when there are several", async () => {
    show(ON);
    expect(screen.queryByText("Wired port")).toBeNull();
    cleanup();

    const onSave = show({ ...ON, ports: [PORT, SECOND] });
    fireEvent.click(screen.getByRole("combobox", { name: "Wired port" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Automatic",
      "eno1 (192.168.50.10)",
      "enp3s0 (no address)",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "enp3s0 (no address)" }));
    fireEvent.click(saveButton()!);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ interface: SECOND.mac }));
  });

  it("lets go of a saved port this computer no longer has", () => {
    show({ ...ON, interface: SECOND.mac });
    fireEvent.click(screen.getByRole("combobox", { name: "Wired port" }));
    expect(screen.getByRole("option", { name: `${SECOND.mac} (not found)` })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Automatic" })).toBeTruthy();
  });

  it("shows the address to reserve, and what is wrong in the station's words", () => {
    show(ON);
    expect(screen.getByText("192.168.50.10")).toBeTruthy();
    expect(screen.getByText("Reserve this address in the router.")).toBeTruthy();
    cleanup();

    const notices = ["Several wired ports are connected.", "The address changed.", "Two drones cannot reach the router."];
    show({ ...ON, addr: null, problem: notices[0], warnings: notices.slice(1) });
    expect(screen.getAllByRole("status").map((n) => n.textContent)).toEqual(expect.arrayContaining(notices));
    expect(screen.queryByText("Reserve this address in the router.")).toBeNull();
  });
});
