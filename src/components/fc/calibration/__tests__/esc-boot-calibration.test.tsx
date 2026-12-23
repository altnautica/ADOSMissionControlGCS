/**
 * @license GPL-3.0-only
 *
 * ArduCopter's ESC calibration drives the motors to full throttle at the next
 * start. The card never restarts the vehicle, and never claims a change the
 * vehicle did not read back.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { MockProtocol } from "@/mock/mock-protocol";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { EscBootCalibration } from "../EscBootCalibration";

let protocol: MockProtocol;
const held = async () => (await protocol.getParameter("ESC_CALIBRATION")).value;
async function show(blockedReason?: string) {
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  renderWithIntl(<EscBootCalibration blockedReason={blockedReason} />);
  await act(async () => {});
}
const press = async (name: string) => {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
};

beforeEach(() => {
  toast.mockClear();
  protocol = new MockProtocol("ardupilot-copter");
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
});

describe("EscBootCalibration", () => {
  it("sets up the next start, asks for the battery by hand and takes it back", async () => {
    const reboot = vi.spyOn(protocol, "reboot");
    const start = vi.spyOn(protocol, "startCalibration");
    await show();
    expect(screen.getByRole("button", { name: "Calibrate at the next start" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    await press("Calibrate at the next start");
    expect(await held()).toBe(3);
    expect(screen.getByRole("alert").textContent).toMatch(/full throttle at the next start/);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent).join(" ")).toMatch(/Disconnect the battery.*Connect the battery/);
    expect(screen.getAllByRole("button")).toHaveLength(1);

    await press("Cancel calibration");
    expect(await held()).toBe(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(reboot).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("offers the way back when the vehicle is already set to calibrate", async () => {
    await protocol.setParameter("ESC_CALIBRATION", 3);
    await show();
    expect(screen.getByRole("button", { name: "Cancel calibration" })).toBeEnabled();
  });

  it("says that the motors may still start when the cancel is not confirmed", async () => {
    await protocol.setParameter("ESC_CALIBRATION", 3);
    await show();
    // Accepted on the way, but the vehicle still holds the old value.
    vi.spyOn(protocol, "setParameter").mockResolvedValue({ success: true, resultCode: 0, message: "OK" });
    await press("Cancel calibration");
    expect(screen.getByRole("alert").textContent).toMatch(/did not confirm the cancel.*may still go to full throttle/);
    expect(screen.getByRole("button", { name: "Cancel calibration" })).toBeEnabled();
    expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/did not confirm the cancel/), "error");
  });

  it("does not claim a normal start when setting it up got no answer", async () => {
    await show();
    vi.spyOn(protocol, "setParameter").mockResolvedValue({ success: false, resultCode: -1, message: "timed out" });
    fireEvent.click(screen.getByRole("checkbox"));
    await press("Calibrate at the next start");
    expect(screen.getByRole("alert").textContent).toMatch(/may go to full throttle/);
    expect(screen.getByRole("button", { name: "Cancel calibration" })).toBeEnabled();
  });

  it("does not start while the vehicle may be armed", async () => {
    await show("Disarm first");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Calibrate at the next start" })).toBeDisabled();
  });
});
