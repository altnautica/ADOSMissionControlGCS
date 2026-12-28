/**
 * @license GPL-3.0-only
 *
 * The access point card over the body the agent's `ApView` route really
 * serves: no passphrase, and nulls for whatever the node does not know.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import type { ApRadio, ApView } from "@/lib/api/ground-station/types";
import { AccessPointCard } from "../AccessPointCard";

const radio = (id: string, channel: number, over: Partial<ApRadio> = {}): ApRadio => ({
  id,
  match: "",
  iface: `wlan-${id}`,
  bssid: "02:00:5e:00:00:01",
  channel,
  width_mhz: 80,
  standard: "ac",
  max_stations: 13,
  up: true,
  error: null,
  clients: [],
  ...over,
});

const AP: ApView = {
  enabled: true,
  running: true,
  ssid: "ADOS-GS-1a2b",
  radios: [radio("a", 36), radio("b", 149, { match: "1-2" })],
  gateway: "192.168.4.1",
  connected_clients: [],
  client_uplink_active: false,
  standing_down: false,
  standdown_reason: "not_single_radio",
  pending: null,
  warnings: [],
  wifi_phy_count: 2,
};

afterEach(cleanup);

const saveButton = () => screen.queryByRole("button", { name: "Save" }) as HTMLButtonElement | null;

async function confirmSave() {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const dialog = await screen.findByRole("alertdialog");
  const buttons = within(dialog).getAllByRole("button");
  fireEvent.click(buttons[buttons.length - 1]);
}

describe("AccessPointCard", () => {
  it("renders a real node answer and does not block a change over the passphrase", async () => {
    const onSave = vi.fn(async () => {});
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={onSave} />);
    expect((screen.getByLabelText("Passphrase") as HTMLInputElement).value).toBe("");
    // Nothing typed, so nothing to save.
    expect(saveButton()).toBeNull();

    fireEvent.change(screen.getByLabelText("SSID"), { target: { value: "ADOS-GS-field" } });
    await confirmSave();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ssid: "ADOS-GS-field" }));
  });

  it("checks a passphrase once typed, and clears it after the save", async () => {
    const onSave = vi.fn(async () => {});
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={onSave} />);
    const field = screen.getByLabelText("Passphrase") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "short" } });
    expect(saveButton()?.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "long-enough" } });
    await confirmSave();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ passphrase: "long-enough" }));
    await waitFor(() => expect(field.value).toBe(""));
  });

  it("refuses a name the node would not broadcast, with that reason", () => {
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={async () => {}} />);
    fireEvent.change(screen.getByLabelText("SSID"), { target: { value: "MyHotspot" } });
    expect(screen.getByText("The name must start with ADOS-GS-.")).toBeTruthy();
    expect(saveButton()?.disabled).toBe(true);
  });

  it("keeps the edits when the node did not apply them", async () => {
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={async () => { throw new Error("refused"); }} />);
    const name = screen.getByLabelText("SSID") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "ADOS-GS-field" } });
    await confirmSave();
    await waitFor(() => expect(saveButton()?.disabled).toBe(false));
    expect(name.value).toBe("ADOS-GS-field");
  });

  it("says when it is switched on but down, and survives unknown readings", () => {
    const { unmount } = renderSettingsPage(
      <AccessPointCard ap={{ ...AP, running: false }} lastError={null} onSave={async () => {}} />,
    );
    expect(screen.getByText(/switched on but is not running/)).toBeTruthy();
    unmount();
    renderSettingsPage(
      <AccessPointCard
        ap={{ ...AP, enabled: null, running: null, ssid: null, radios: [] }}
        lastError={null}
        onSave={async () => {}}
      />,
    );
    expect(screen.queryByText(/switched on but is not running/)).toBeNull();
    expect(screen.getAllByText("not reported").length).toBeGreaterThan(0);
  });

  it("sends every radio when one of them is edited, and only its live state is left out", async () => {
    const onSave = vi.fn(async () => {});
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={onSave} />);
    const [, second] = screen.getAllByLabelText("Most clients");
    fireEvent.change(second, { target: { value: "200" } });
    expect(saveButton()?.disabled).toBe(true);
    fireEvent.change(second, { target: { value: "8" } });
    await confirmSave();
    const row = { match: "", width_mhz: 80, standard: "ac", max_stations: 13 };
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        radios: [
          { ...row, id: "a", channel: 36 },
          { ...row, id: "b", channel: 149, match: "1-2", max_stations: 8 },
        ],
      }),
    );
  });

  it("says before the write that joined drones need a new join file", () => {
    renderSettingsPage(<AccessPointCard ap={AP} lastError={null} onSave={async () => {}} />);
    fireEvent.change(screen.getByLabelText("SSID"), { target: { value: "ADOS-GS-NEW" } });
    fireEvent.click(saveButton()!);
    expect(screen.getByText(/drones that already joined lose the hotspot/)).toBeTruthy();
  });

  it("shows a channel change that waits and what overlaps", () => {
    const pending = "The hotspot will change channel once every drone is disarmed";
    const overlap = "Hotspot radio b overlaps the long-range radio on channel 153";
    const ap = { ...AP, pending, warnings: [overlap] };
    renderSettingsPage(<AccessPointCard ap={ap} lastError={null} onSave={async () => {}} />);
    expect(screen.getByText(pending)).toBeTruthy();
    expect(screen.getByText(overlap)).toBeTruthy();
  });

  it("says which radio is down and why, beside the one that works", () => {
    const error = "The Wi-Fi adapter 1-2 is not plugged in";
    const down = radio("b", 149, { up: false, iface: null, clients: null, error });
    const up = radio("a", 36, { clients: ["02:00:5e:10:20:30"] });
    renderSettingsPage(<AccessPointCard ap={{ ...AP, radios: [up, down] }} lastError={null} onSave={async () => {}} />);
    expect(screen.getByText("wlan-a · 1 client")).toBeTruthy();
    expect(screen.getByText("Not on the air")).toBeTruthy();
    expect(screen.getByText(error)).toBeTruthy();
  });
});
