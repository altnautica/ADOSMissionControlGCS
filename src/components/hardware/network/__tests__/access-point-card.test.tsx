/**
 * @license GPL-3.0-only
 *
 * The access point card over the body the agent's `ApView` route really
 * serves: no passphrase, and nulls for whatever the node does not know.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import type { ApView } from "@/lib/api/ground-station/types";
import { AccessPointCard } from "../AccessPointCard";

const AP: ApView = {
  enabled: true,
  running: true,
  ssid: "ADOS-GS-1a2b",
  channel: 6,
  interface: "wlan0",
  gateway: "192.168.4.1",
  connected_clients: [],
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
        ap={{ ...AP, enabled: null, running: null, ssid: null, channel: null }}
        lastError={null}
        onSave={async () => {}}
      />,
    );
    expect(screen.queryByText(/switched on but is not running/)).toBeNull();
    expect(screen.getAllByText("not reported").length).toBeGreaterThan(0);
  });
});
