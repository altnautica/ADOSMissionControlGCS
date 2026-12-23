/**
 * @license GPL-3.0-only
 *
 * Adding a starter script that sets a parameter asks before writing to an
 * armed vehicle, and a declined question sends nothing. Rebooting asks first,
 * is off while the vehicle may be armed, and reports a refusal.
 */

import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../../locales/en.json";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { useDroneStore } from "@/stores/drone-store";

import type * as ParamWrite from "@/lib/fc/param-write";
const confirmWrite = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fc/param-write", async (importOriginal) => ({
  ...(await importOriginal<typeof ParamWrite>()),
  confirmArmedParamWrite: confirmWrite,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { ScriptLibrary } from "../ScriptLibrary";

const text = messages.fcScripts;
const link = {
  isConnected: true,
  getParameter: vi.fn(async () => ({ value: 1 })),
  setParameter: vi.fn(async () => ({ success: true })),
  commitParamsToFlash: vi.fn(async () => ({ success: true })),
  reboot: vi.fn(async () => ({ success: true, resultCode: 0, message: "" })),
  facets: { ftp: { listDirectoryViaFtp: vi.fn(async () => []), uploadFileViaFtp: vi.fn(async () => undefined) } },
};

beforeEach(async () => {
  vi.clearAllMocks();
  selectTestProtocol(link, {}, "d1");
  useDroneStore.setState({ armState: "disarmed", connectionState: "connected" });
  await act(async () => renderWithIntl(<ScriptLibrary onParamsSet={() => {}} />));
});

afterEach(() => {
  selectTestProtocol(null);
  useDroneStore.setState({ armState: "unknown", connectionState: "disconnected" });
});

async function addBatteryStarter() {
  fireEvent.click(screen.getByRole("button", { name: text.starter.battery.name }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: text.add }));
  });
}

const rebootButton = () => screen.getByRole<HTMLButtonElement>("button", { name: messages.droneDetail.rebootFc });

describe("adding a starter that sets a parameter", () => {
  it("sends nothing when the question is declined", async () => {
    confirmWrite.mockResolvedValue(false);
    await addBatteryStarter();
    expect(confirmWrite).toHaveBeenCalledWith("d1", expect.any(String), ["SCR_USER1"]);
    expect(link.setParameter).not.toHaveBeenCalled();
    expect(link.facets.ftp.uploadFileViaFtp).not.toHaveBeenCalled();
  });

  it("sets the value and sends the file once confirmed", async () => {
    confirmWrite.mockResolvedValue(true);
    await addBatteryStarter();
    expect(link.setParameter).toHaveBeenCalledWith("SCR_USER1", 14);
    expect(link.facets.ftp.uploadFileViaFtp).toHaveBeenCalledTimes(1);
  });

  it("does not send a script whose value the vehicle refused", async () => {
    confirmWrite.mockResolvedValue(true);
    link.setParameter.mockResolvedValueOnce({ success: false });
    await addBatteryStarter();
    expect(link.facets.ftp.uploadFileViaFtp).not.toHaveBeenCalled();
  });
});

describe("rebooting from the scripts page", () => {
  it("asks first and reports a refusal", async () => {
    link.reboot.mockResolvedValueOnce({ success: false, resultCode: 4, message: "" });
    fireEvent.click(rebootButton());
    expect(link.reboot).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: messages.dronePanel.reboot }));
    });
    expect(link.reboot).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(text.rebootRefused, "error");
  });

  it("is off while the vehicle is armed", () => {
    act(() => useDroneStore.setState({ armState: "armed" }));
    expect(rebootButton().disabled).toBe(true);
  });
});
