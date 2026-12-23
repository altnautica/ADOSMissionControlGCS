/**
 * A board throws its whole port table away when one port breaks a rule, and a
 * port without MSP can be the one this link runs on.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { TEST_DRONE_ID, selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { ToastProvider } from "@/components/ui/toast";
import type { MspSerialPort } from "@/lib/protocol/types";
import { useDroneStore } from "@/stores/drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { SerialPortsPage } from "../SerialPortsPage";

const [MSP, RX] = [1 << 0, 1 << 6];
const port = (identifier: number, functions: number): MspSerialPort => ({
  identifier, functions, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0,
});

/** A Betaflight board with MSP on USB and UART1, and the receiver on UART2. */
function showPage() {
  const setSerialConfig = vi.fn(async (_ports: MspSerialPort[]) => ({ success: true, resultCode: 0, message: "OK" }));
  const vehicleInfo = { firmwareType: "betaflight", vehicleClass: "copter", mspApiVersion: { major: 1, minor: 46 } };
  selectTestProtocol({
    getVehicleInfo: () => vehicleInfo,
    commitParamsToFlash: async () => ({ success: true, resultCode: 0, message: "OK" }),
    facets: {
      msp: {
        getSerialConfig: async () => [port(20, MSP), port(0, MSP), port(1, RX)],
        serialFunctionBits: () => 0xffffffff,
        getRxConfig: async () => ({ serialrxProvider: 2 }),
        setSerialConfig,
      },
    },
  }, { vehicleInfo });
  renderWithIntl(<ToastProvider><SerialPortsPage /></ToastProvider>);
  const functionsOf = async (name: string) => within(await screen.findByRole("group", { name: `What runs on ${name}` }));
  return { setSerialConfig, functionsOf };
}

describe("serial ports page", () => {
  beforeEach(() => {
    useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
    useNodeRegistryStore.getState().attachFc(TEST_DRONE_ID, TEST_DRONE_ID);
    useNodeRegistryStore.getState().updateFcTelemetry(TEST_DRONE_ID, { armState: "disarmed" });
    useParamSafetyStore.getState().clear();
  });

  it("does not save a port whose functions cannot share it", async () => {
    const { setSerialConfig, functionsOf } = showPage();
    fireEvent.click((await functionsOf("UART2")).getByRole("button", { name: "GPS" }));
    expect((await screen.findAllByText("UART2: GPS, Serial RX cannot share a port.")).length).toBeGreaterThan(0);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
    expect(setSerialConfig).not.toHaveBeenCalled();
  });

  it("waits for a restart once a change is saved", async () => {
    const { setSerialConfig, functionsOf } = showPage();
    fireEvent.click((await functionsOf("UART1")).getByRole("button", { name: "Blackbox" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(setSerialConfig).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useParamSafetyStore.getState().records.get(TEST_DRONE_ID)?.rebootRequired).toEqual(new Set(["Ports"])));
  });

  it("asks before MSP leaves a port, and keeps it when the operator says no", async () => {
    const { functionsOf } = showPage();
    const uart1 = await functionsOf("UART1");
    const msp = uart1.getByRole("button", { name: "MSP" });
    fireEvent.click(msp);
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Remove MSP from UART1?" })).getByRole("button", { name: "Cancel" }));
    expect(msp.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(msp);
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Remove MSP from UART1?" })).getByRole("button", { name: "Remove MSP" }));
    await waitFor(() => expect(msp.getAttribute("aria-pressed")).toBe("false"));
  });
});
