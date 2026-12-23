/**
 * A text setting is saved by itself. The page is drawn from the list kept for
 * the vehicle, so the new text has to be in that list when the page is left.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { ToastProvider } from "@/components/ui/toast";
import { useDroneStore } from "@/stores/drone-store";
import { INavSettingsPage } from "../INavSettingsPage";

it("shows a saved text again after leaving the page", async () => {
  const ok = { success: true, resultCode: 0, message: "OK" };
  const setSetting = vi.fn(async () => ok);
  selectTestProtocol({
    isConnected: true, commitParamsToFlash: async () => ok, facets: { inav: { settings: { setSetting } } }, getVehicleInfo: () => ({ firmwareType: "inav" }), getFirmwareHandler: () => null,
    getAllParameters: async () => [{ name: "name", value: 0, text: "OLD", type: 1, index: 0, count: 1 }],
  }, { vehicleInfo: { firmwareType: "inav" } });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  const page = <ToastProvider><INavSettingsPage /></ToastProvider>;
  const { unmount } = renderWithIntl(page);
  // The only setting there is, so it is the one picked.
  fireEvent.change(await screen.findByRole("textbox", { name: "name" }), { target: { value: "NEW" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(setSetting).toHaveBeenCalledWith("name", "NEW"));
  unmount();
  renderWithIntl(page);
  expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "name" })).value).toBe("NEW");
});
