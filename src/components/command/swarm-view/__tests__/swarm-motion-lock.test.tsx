/**
 * Formation flight stays locked on every node whose own config does not turn
 * experimental motion on: the bar shows the formations disabled with the
 * reason, and a mixed selection writes only to the unlocked drones. Handing
 * drones back to the swarm is one confirmed action that names each drone and
 * says why one refused.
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

const LOCKED = /Formation and flocking are locked/;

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
  flags: {} as Record<string, boolean | undefined | "fails">,
  writeValue: vi.fn(),
  toast: vi.fn(),
  simulate: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("../use-swarm-slot-rows", () => ({ useSwarmSlotRows: () => h.slotRows }));
vi.mock("@/hooks/use-fleet-config-write", () => {
  const writer = {
    pending: false,
    reachable: (ids: string[]) => ids,
    readConfig: async (id: string) => {
      if (h.flags[id] === "fails") throw new Error("no answer");
      return { swarm: { experimental_motion: h.flags[id] } };
    },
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
  h.flags = {};
  h.writeValue.mockReset().mockResolvedValue({ applied: 1, failed: 0, outcomes: [{}] });
  h.simulate.mockReset().mockResolvedValue(undefined);
  h.toast.mockReset();
});

afterEach(() => {
  cleanup();
  useSwarmBeaconStore.getState().clear();
});

describe("swarm motion lock", () => {
  it.each([
    ["is off", false],
    ["is not reported", undefined],
  ])("disables every formation with the reason while the flag %s", async (_why, flag) => {
    h.flags = { "ados-1": flag, "ados-2": flag };
    renderBar([1, 2]);
    expect(await screen.findByTestId("swarm-motion-locked")).toHaveTextContent(LOCKED);
    openFormations();
    const wedge = screen.getByRole("menuitem", { name: /Wedge/ });
    expect(wedge).toHaveAttribute("aria-disabled", "true");
    expect(wedge).toHaveAttribute("title", expect.stringMatching(LOCKED));
    fireEvent.click(wedge);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(h.writeValue).not.toHaveBeenCalled();
  });

  it("does not offer a node whose config was not read as unlocked, or as locked", async () => {
    h.flags = { "ados-1": "fails" };
    renderBar([1]);
    await waitFor(() => {});
    openFormations();
    const line = screen.getByRole("menuitem", { name: /Line/ });
    expect(line).toHaveAttribute("aria-disabled", "true");
    expect(line).toHaveAttribute("title", expect.stringMatching(/not been read yet/));
    expect(screen.queryByTestId("swarm-motion-locked")).toBeNull();
  });

  it("writes a formation only to the unlocked drones of a mixed selection", async () => {
    h.flags = { "ados-1": true, "ados-2": false };
    renderBar([1, 2]);
    expect(await screen.findByTestId("swarm-motion-locked")).toHaveTextContent("1 selected");
    openFormations();
    fireEvent.click(await screen.findByRole("menuitem", { name: /Wedge — 1 of 2/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Alpha");
    expect(dialog).not.toHaveTextContent("Bravo");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set formation" }));
    await waitFor(() => expect(h.writeValue).toHaveBeenCalledWith("swarm.default_formation", "wedge", ["ados-1"]));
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
