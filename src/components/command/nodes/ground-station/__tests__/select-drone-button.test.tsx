/**
 * @license GPL-3.0-only
 *
 * Putting the station's controls on a drone: a controller that flies an armed
 * drone is asked about before it is taken off, and the answer shows at once.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ request: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/api/ground-station/fleet-request", () => ({ fleetRequest: h.request }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../../../tests/helpers/fleet-member";
import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import { SelectDroneButton } from "../SelectDroneButton";

const refused = (status: number, code: string) =>
  new AgentHttpError(status, JSON.stringify({ detail: { error: { code, message: "no" } } }));
const bodies = () => h.request.mock.calls.map(([, call]) => call.body);

beforeEach(() => {
  h.request.mockReset();
  h.toast.mockReset();
  useLocalNodesStore.setState({
    nodes: [{ deviceId: "gs-1", name: "Ground", hostname: "http://192.168.1.50:8080", apiKey: "k", profile: "ground-station", pairedAt: 0 }],
  });
  useFleetMembersStore.getState().setGround("gs-1", fleetTable(fleetMember(1), fleetMember(2)));
  renderWithIntl(<SelectDroneButton groundDeviceId="gs-1" deviceId="drone-0002" name="Drone 2" />);
});
afterEach(() => {
  cleanup();
  useFleetMembersStore.setState({ byGround: {}, watchers: 0 });
});

const take = () => fireEvent.click(screen.getByRole("button", { name: "Put station controls here" }));

describe("SelectDroneButton", () => {
  it("selects the drone and shows it at once", async () => {
    h.request.mockResolvedValue({ device_id: "drone-0002" });
    take();
    await screen.findByText("Station controls");
    expect(bodies()).toEqual([{ device_id: "drone-0002", confirm: false }]);
  });

  it("asks before it takes the controller off an armed drone", async () => {
    h.request.mockRejectedValueOnce(refused(409, "E_STICKS_IN_USE")).mockResolvedValue({ device_id: "drone-0002" });
    take();
    fireEvent.click(await screen.findByRole("button", { name: "Move to Drone 2" }));
    await screen.findByText("Station controls");
    expect(bodies()).toEqual([
      { device_id: "drone-0002", confirm: false },
      { device_id: "drone-0002", confirm: true },
    ]);
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("reports any other refusal and keeps the old choice", async () => {
    h.request.mockRejectedValue(refused(404, "E_UNKNOWN_DEVICE"));
    take();
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.any(String), "error"));
    expect(screen.queryByText("Station controls")).toBeNull();
  });
});
