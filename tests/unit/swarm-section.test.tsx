/**
 * Tests for the node Settings "Swarm" page after it grew from a four-field
 * stub into the drone's full coordination surface.
 *
 * Four properties matter more than the fields themselves: formation is a
 * closed set (a free-text name produced no formation at all, silently), the
 * flocking gains carry their float meaning, the two separation values are
 * gated and kept in order because they are the safety layer, and the
 * runtime notice stays honest about what the Enabled toggle and GUIDED mode
 * actually gate, now that the onboard swarm runtime consumes these keys.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { editAndSave, renderSettingsPage } from "../helpers/settings-form";

import { SwarmSection } from "@/components/command/settings/SwarmSection";
import { useNodeRegistryStore } from "@/stores/node-registry";

const BASE_CONFIG = {
  video: { wfb: { fleet_slot: 4 } },
  swarm: {
    enabled: true,
    mode: "hold",
    default_formation: "column",
    default_spacing: 5,
    flock: {
      cohesion: 40,
      alignment: 60,
      separation_gain: 150,
      radius_m: 30,
      neighbors: 7,
    },
    separation: { radius_m: 8, hard_m: 4 },
    tasks: {
      enabled: true,
      assigned_task_id: "survey-cell-12",
      bundle_position: 2,
    },
  },
};

afterEach(() => {
  useNodeRegistryStore.getState().clear();
  vi.restoreAllMocks();
});

/** Report the configured aircraft's arm state, with its FC attached. */
async function report(armState: "armed" | "disarmed" | "unknown", id = "node:swarm") {
  await act(async () => {
    const registry = useNodeRegistryStore.getState();
    registry.upsertPresence(id, { name: id }, "local");
    registry.attachFc(id, id);
    registry.updateFcTelemetry(id, { armState, lastHeartbeat: Date.now() });
    await new Promise((r) => setTimeout(r, 60));
  });
}

const OFF_CONFIG = { ...BASE_CONFIG, swarm: { ...BASE_CONFIG.swarm, enabled: false } };
const enableSwitch = () =>
  screen.getByRole("switch", { name: "Enable swarm participation" }) as HTMLButtonElement;

function renderSection(config: Record<string, unknown> | null = BASE_CONFIG) {
  const setValue = vi.fn(async () => {});
  const utils = renderSettingsPage(<SwarmSection droneId="node:swarm" />, { config, setValue });
  return { setValue, utils };
}

describe("SwarmSection honesty", () => {
  it("tells a drone without a slot from one that reports none", () => {
    const { utils } = renderSection({ ...BASE_CONFIG, video: { wfb: { fleet_slot: 0 } } });
    expect(screen.getByText("Not assigned")).toBeTruthy();
    utils.unmount();
    renderSection({ ...BASE_CONFIG, video: { wfb: {} } });
    expect(screen.queryByText("Not assigned")).toBeNull();
    expect(screen.getByText("not reported")).toBeTruthy();
  });

  it("keeps the runtime notice honest about what Enabled + GUIDED gate", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "About Participation" }));
    expect(
      screen.getByText(/commands the flight controller only while Enabled is on/),
    ).toBeTruthy();
  });
});

describe("SwarmSection enable gate", () => {
  it("asks before turning swarm on for a disarmed aircraft", async () => {
    await report("disarmed");
    const { setValue } = renderSection(OFF_CONFIG);
    fireEvent.click(enableSwitch());
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn on swarm" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.enabled", "true"));
  });

  it.each(["armed", "unknown"] as const)("cannot be turned on while the arm state is %s", async (armState) => {
    await report(armState);
    const { setValue } = renderSection(OFF_CONFIG);
    expect(enableSwitch().disabled).toBe(true);
    fireEvent.click(enableSwitch());
    expect(screen.queryByRole("button", { name: "Turn on swarm" })).toBeNull();
    expect(setValue).not.toHaveBeenCalled();
  });

  it("writes nothing when the aircraft arms while the question is open", async () => {
    await report("disarmed");
    const { setValue } = renderSection(OFF_CONFIG);
    fireEvent.click(enableSwitch());
    await report("armed");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on swarm" }));
    });
    expect(setValue).not.toHaveBeenCalled();
  });

  it("turns off at once while armed", async () => {
    await report("armed");
    const { setValue } = renderSection();
    fireEvent.click(enableSwitch());
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.enabled", "false"));
  });

  it("ignores another aircraft's arm state", async () => {
    await report("disarmed");
    await report("armed", "node:other");
    renderSection(OFF_CONFIG);
    expect(enableSwitch().disabled).toBe(false);
  });
});

describe("SwarmSection identity", () => {
  it("reports the fleet-assigned slot read-only", () => {
    renderSection();
    expect(screen.getByText("Slot 4")).toBeTruthy();
    expect(screen.queryByLabelText("Fleet slot")).toBeNull();
  });
});

describe("SwarmSection formation", () => {
  it("offers exactly the five built-ins and no free-text box", () => {
    renderSection();
    fireEvent.click(screen.getByLabelText("Default formation"));
    for (const label of ["Line", "Column", "Wedge", "Grid", "Circle"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Diamond")).toBeNull();
  });

  it("writes the picked formation through the shared config writer", async () => {
    const { setValue } = renderSection();
    fireEvent.click(screen.getByLabelText("Default formation"));
    fireEvent.click(screen.getByText("Wedge"));
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith(
        "swarm.default_formation",
        "wedge",
      ),
    );
  });
});

describe("SwarmSection flocking", () => {
  it("states the float weight each stored percent will apply as", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "About Separation gain (%)" }));
    expect(screen.getByText(/Applies as 1\.50\./)).toBeTruthy();
  });

  it("writes a gain as the integer percent, not the float", async () => {
    const { setValue } = renderSection();
    editAndSave("Cohesion gain (%)", "85");
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith("swarm.flock.cohesion", "85"),
    );
  });
});

describe("SwarmSection separation gate", () => {
  it("holds a safety-envelope write behind a confirm and applies it on accept", async () => {
    const { setValue } = renderSection();
    editAndSave("Repulsion radius (m)", "12");

    // Nothing written yet — the dialog is the gate, not a notification.
    expect(setValue).not.toHaveBeenCalled();
    expect(screen.getByText("Change the separation envelope?")).toBeTruthy();

    fireEvent.click(screen.getByText("Change it"));
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith("swarm.separation.radius_m", "12"),
    );
  });

  it("writes nothing when the operator cancels the confirm", () => {
    const { setValue } = renderSection();
    editAndSave("Hard floor (m)", "2");
    fireEvent.click(screen.getByText("Cancel"));
    expect(setValue).not.toHaveBeenCalled();
  });
});

describe("SwarmSection separation order", () => {
  it("refuses a repulsion radius at or below the hard floor", () => {
    const { setValue } = renderSection();
    editAndSave("Repulsion radius (m)", "4");
    expect(screen.getByText("The repulsion radius must be larger than the hard floor.")).toBeTruthy();
    expect(screen.queryByText("Change it")).toBeNull();
    expect(setValue).not.toHaveBeenCalled();
  });

  it("judges the pair as edited, not as stored", () => {
    renderSection();
    fireEvent.change(screen.getByLabelText("Hard floor (m)"), { target: { value: "9" } });
    expect(screen.getByRole("alert").textContent).toContain("larger than the hard floor");
    fireEvent.change(screen.getByLabelText("Repulsion radius (m)"), { target: { value: "15" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("SwarmSection unconsumed keys", () => {
  it("offers no role or task-allocation control, which nothing on the node reads", () => {
    renderSection();
    expect(screen.queryByText("Assigned task")).toBeNull();
    expect(screen.queryByText("Take part in task allocation")).toBeNull();
    expect(screen.queryByLabelText("Role")).toBeNull();
    expect(screen.queryByDisplayValue("member")).toBeNull();
  });
});

describe("SwarmSection mode precedence", () => {
  it("renders the ladder highest-authority first and offers no control", () => {
    const { utils } = renderSection();
    const items = [...utils.container.querySelectorAll("ol li")].map((li) =>
      li.textContent?.replace(/^\d/, "").trim(),
    );
    expect(items).toEqual([
      "Hard separation — a neighbor inside the hard floor",
      "Operator direct command",
      "Formation",
      "Flocking",
      "Hold",
    ]);
    expect(utils.container.querySelectorAll("ol input")).toHaveLength(0);
  });
});
