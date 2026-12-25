/**
 * A formation is written to every selected drone the config path reaches,
 * after one confirm that names them. Handing drones back to the swarm is one
 * confirmed action that names each drone and says why one refused.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import { useSwarmBeaconStore } from "@/stores/swarm-beacon-store";
import type { SwarmSlotRow } from "../swarm-rows";

function slotRow(slot: number, name: string, liveness: "live" | "offline" = "live"): SwarmSlotRow {
  const deviceId = `ados-${slot}`;
  return {
    slot,
    beacon: null,
    node: { deviceId, name } as FleetNodeEntry,
    registeredDeviceId: deviceId,
    summary: { identity: { deviceId }, liveness } as unknown as CommandAgentSummary,
    severity: "armed",
  };
}

const h = vi.hoisted(() => ({
  slotRows: [] as unknown[],
  unreachable: [] as string[],
  writeValue: vi.fn(),
  toast: vi.fn(),
  simulate: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("../use-swarm-slot-rows", () => ({ useSwarmSlotRows: () => h.slotRows }));
vi.mock("@/hooks/use-fleet-config-write", () => {
  const writer = {
    pending: false,
    reachable: (ids: string[]) => ids.filter((id) => !h.unreachable.includes(id)),
    writeValue: h.writeValue,
  };
  return { useFleetConfigWrite: () => writer };
});

import { SwarmActionBar } from "../SwarmActionBar";

/** A fourth slot stays unselected, so no selection here is the whole fleet. */
function renderBar(selected: number[]) {
  renderWithIntl(
    <SwarmActionBar
      rows={[]}
      nodesBySlot={new Map()}
      selectedSlots={new Set(selected)}
      activeFilter={null}
      laneOptions={{ simulate: h.simulate, originIsHttps: false }}
      onClear={vi.fn()}
    />,
  );
}

const openFormations = () => fireEvent.click(screen.getByRole("button", { name: "Set formation" }));

beforeEach(() => {
  h.slotRows = [slotRow(1, "Alpha"), slotRow(2, "Bravo"), slotRow(3, "Charlie", "offline"), slotRow(4, "Delta")];
  h.unreachable = [];
  h.writeValue.mockReset().mockResolvedValue({ applied: 1, failed: 0, outcomes: [{}] });
  h.simulate.mockReset().mockResolvedValue(undefined);
  h.toast.mockReset();
});

afterEach(() => {
  cleanup();
  useSwarmBeaconStore.getState().clear();
});

describe("swarm formation", () => {
  it("writes a formation to every selected drone in reach, after one confirm", async () => {
    h.unreachable = ["ados-3"];
    renderBar([1, 2, 3]);
    openFormations();
    fireEvent.click(screen.getByRole("menuitem", { name: /Wedge — 2 of 3/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Alpha");
    expect(dialog).toHaveTextContent("Bravo");
    expect(dialog).not.toHaveTextContent("Charlie");
    expect(h.writeValue).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Set formation" }));
    await waitFor(() => expect(h.writeValue).toHaveBeenCalledWith("swarm.default_formation", "wedge", ["ados-1", "ados-2"]));
  });

  it("offers no formation when no selected drone is in reach", () => {
    h.unreachable = ["ados-1"];
    renderBar([1]);
    openFormations();
    const wedge = screen.getByRole("menuitem", { name: /Wedge/ });
    expect(wedge).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(wedge);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("swarm resume", () => {
  const resume = () => screen.getAllByRole("button", { name: "Resume swarm" });

  it("asks once, names the drones, and sends the resume to each that can take it", async () => {
    renderBar([1, 2, 3]);
    fireEvent.click(resume()[0]);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("2 of 3 selected slots");
    expect(dialog).toHaveTextContent("Alpha, Bravo");
    expect(dialog).not.toHaveTextContent("Charlie");
    expect(h.simulate).not.toHaveBeenCalled();
    fireEvent.click(resume().at(-1)!);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith("2 drones handed back to the swarm.", "success"));
    expect(h.simulate.mock.calls).toEqual([
      ["ados-1", "swarmResume", []],
      ["ados-2", "swarmResume", []],
    ]);
  });

  it("names the drone that refused and why", async () => {
    h.simulate.mockImplementation(async (id: string) => {
      if (id === "ados-2") throw new Error("Not armed");
    });
    renderBar([1, 2]);
    fireEvent.click(resume()[0]);
    fireEvent.click(resume().at(-1)!);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("Bravo: Not armed"), "warning"));
  });

  it("is disabled while the fleet-wide stop holds, and says to resume the whole swarm", () => {
    useSwarmBeaconStore.setState({ swarmStop: { latched: true, epoch: 3 } });
    renderBar([1, 2]);
    expect(resume()[0]).toBeDisabled();
    expect(resume()[0]).toHaveAttribute("title", expect.stringMatching(/Resume the whole swarm first/));
  });

  it("is disabled when no selected drone can be reached", () => {
    renderBar([3]);
    expect(resume()[0]).toBeDisabled();
  });
});
