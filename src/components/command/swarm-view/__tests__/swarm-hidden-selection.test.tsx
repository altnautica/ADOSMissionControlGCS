/**
 * A selected slot that the active severity chip hides receives no fleet
 * command, and the confirm names every drone that will.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import type { NodeRowModel } from "@/lib/nodes/node-rows";
import { useSwarmBeaconStore, type SwarmBeaconRow } from "@/stores/swarm-beacon-store";
import type { SwarmBoardTableProps } from "../SwarmBoardTable";
import type { SwarmSeverity, SwarmSeverityId, SwarmSlotRow } from "../swarm-rows";

function slotRow(slot: number, name: string, severity: SwarmSeverity): SwarmSlotRow {
  const deviceId = `ados-${slot}`;
  return {
    slot,
    beacon: null,
    node: { deviceId, name } as FleetNodeEntry,
    registeredDeviceId: deviceId,
    summary: { identity: { deviceId } } as CommandAgentSummary,
    severity,
  };
}

const h = vi.hoisted(() => ({
  slotRows: [] as unknown[],
  dispatch: vi.fn(async (_skill: { id: string }, _nodes: readonly { deviceId: string }[]) => {}),
  table: null as unknown,
  toggleFilter: null as unknown,
}));

vi.mock("../use-swarm-slot-rows", () => ({ useSwarmSlotRows: () => h.slotRows }));
vi.mock("@/hooks/use-fleet-config-write", () => {
  const writer = { pending: false, reachable: (ids: string[]) => ids, writeValue: vi.fn() };
  return { useFleetConfigWrite: () => writer };
});
vi.mock("@/components/command/nodes-view/use-node-command-lane", () => ({ useNodeCommandLane: () => ({}) }));
vi.mock("@/components/command/nodes-view/use-node-skills", () => ({
  resolveFleetSkillTargets: (_skill: unknown, rows: NodeRowModel[]) => rows,
}));
vi.mock("@/components/command/nodes-view/bulk-dispatch", () => ({ useBulkSkillDispatch: () => h.dispatch }));
vi.mock("@/lib/skills", () => {
  const skills = new Map(["pause", "rth", "land"].map((id) => [id, { id }]));
  return { useSkillRegistry: (select: (s: { skills: typeof skills }) => unknown) => select({ skills }) };
});
vi.mock("@/lib/skills/skill-label", () => ({ skillDisplayLabel: (s: { id: string }) => `skill-${s.id}` }));
vi.mock("@/lib/skills/batch-confirm", () => ({
  batchConfirmPolicy: () => ({ variant: "danger" }),
  batchConfirmPhrase: () => undefined,
}));
vi.mock("../use-swarm-focus", () => ({ useSwarmFocus: () => ({ held: new Set(), toggle: () => {} }) }));
vi.mock("../SwarmVideoRail", () => ({ SwarmVideoRail: () => null }));
vi.mock("../SwarmFleetMap", () => ({ SwarmFleetMap: () => null }));
vi.mock("../SwarmSeverityStrip", () => ({
  SwarmSeverityStrip: ({ onToggle }: { onToggle: (id: SwarmSeverityId) => void }) => {
    h.toggleFilter = onToggle;
    return null;
  },
}));
vi.mock("../SwarmBoardTable", () => ({
  SwarmBoardTable: (props: SwarmBoardTableProps) => {
    h.table = props;
    return null;
  },
}));

import { SwarmView } from "../SwarmView";

const toggleFilter = (id: SwarmSeverityId) =>
  act(() => (h.toggleFilter as (id: SwarmSeverityId) => void)(id));

beforeEach(() => {
  h.dispatch.mockClear();
  h.slotRows = [
    slotRow(1, "Alpha", "warning"),
    slotRow(2, "Bravo", "warning"),
    slotRow(3, "Charlie", "armed"),
    slotRow(4, "Delta", "nominal"),
  ];
  useSwarmBeaconStore.setState({ bySlot: { 1: { slot: 1, deviceId: "ados-1" } as SwarmBeaconRow } });
  renderWithIntl(<SwarmView fleetNodes={[]} onOpenAgent={vi.fn()} onOpenPairing={vi.fn()} />);
  act(() => (h.table as SwarmBoardTableProps).onToggleAll([1, 2, 3], true));
});

afterEach(cleanup);

describe("swarm selection under a severity filter", () => {
  it("sends a flight action only to the selected drones the filter shows, and names them", () => {
    toggleFilter("warning");
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Flight action" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /skill-rth/ }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("2 of 2 selected slots");
    expect(dialog).toHaveTextContent("Alpha, Bravo");
    expect(dialog).not.toHaveTextContent("Charlie");

    fireEvent.click(screen.getByRole("button", { name: "skill-rth" }));
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    expect(h.dispatch.mock.calls[0][1].map((n) => n.deviceId)).toEqual(["ados-1", "ados-2"]);
  });

  it("offers no action when the filter hides the whole selection, and restores it with the filter off", () => {
    toggleFilter("offline");
    expect(screen.queryByRole("button", { name: "Flight action" })).toBeNull();
    toggleFilter("offline");
    expect(screen.getByText("3 selected")).toBeInTheDocument();
  });
});
