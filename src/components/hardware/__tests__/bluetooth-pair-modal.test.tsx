/**
 * @license GPL-3.0-only
 *
 * The Bluetooth pairing dialog lists only devices the connected node found:
 * the store keeps the last scan of any node, and pairing sends the listed
 * address to the node on screen.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { BluetoothPairModal } from "@/components/hardware/BluetoothPairModal";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";

const initialBluetooth = useGroundStationStore.getState().bluetooth;
const initialScan = useGroundStationStore.getState().scanBluetooth;
const device = { mac: "00:11:22:33:44:55", name: "Gamepad" };

beforeEach(() => {
  useAgentConnectionStore.setState({ agentUrl: "http://node-b.local:8080", apiKey: "k" });
  useGroundStationStore.setState({
    bluetooth: { ...initialBluetooth, scanning: false, scan_results: [device] as never },
    scanBluetooth: vi.fn(async () => {}) as never,
  });
});

afterEach(() => {
  cleanup();
  useAgentConnectionStore.setState({ agentUrl: null, apiKey: null });
  useGroundStationStore.setState({ bluetooth: initialBluetooth, scanBluetooth: initialScan });
});

describe("BluetoothPairModal", () => {
  it("lists devices only after this node scanned, and drops them on a node change", async () => {
    renderWithIntl(<BluetoothPairModal open onClose={() => {}} />);
    expect(screen.queryByText("Gamepad")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    });
    expect(screen.getByText("Gamepad")).toBeTruthy();

    act(() => useAgentConnectionStore.setState({ agentUrl: "http://node-c.local:8080" }));
    expect(screen.queryByText("Gamepad")).toBeNull();
  });
});
